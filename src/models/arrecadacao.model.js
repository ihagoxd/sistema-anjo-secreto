'use strict';

/**
 * Banco da campanha de arrecadação: equipes (uma por setor, com o tamanho congelado no início e o grupo
 * do Direct) e as doações que cada pessoa registra (foto + kg).
 */
const db = require('../config/db');

// Quem conta para as equipes: participante aprovado e ativo
const ELEGIVEL = `status = 'APROVADO' AND ativo = TRUE AND tipo_usuario = 'PARTICIPANTE'`;

// Quem está em cada setor agora: Map setor → [ids] (só setores com gente)
async function membrosPorSetor() {
  const res = await db.query(`SELECT id_usuario, setor FROM usuarios WHERE ${ELEGIVEL} AND setor IS NOT NULL ORDER BY id_usuario`);
  const mapa = new Map();
  res.rows.forEach((r) => { if (!mapa.has(r.setor)) mapa.set(r.setor, []); mapa.get(r.setor).push(r.id_usuario); });
  return mapa;
}

// Grava quantas pessoas cada anjo tem agora (Map anjo → n); anjo que ficou vazio mantém o número antigo
async function definirMembros(idCampanha, contagem) {
  const chaves = [...contagem.keys()];
  await db.query(
    `UPDATE campanha_equipes e SET membros = v.n
       FROM unnest($2::text[], $3::int[]) AS v(setor, n)
      WHERE e.id_campanha = $1 AND e.setor = v.setor AND v.n > 0`,
    [idCampanha, chaves, chaves.map((k) => contagem.get(k))]
  );
}

/**
 * Junta o anjo "de" no anjo "para" numa campanha já em andamento (numa transação): quem estava no grupo
 * de "de" entra no grupo de "para", as doações e os posts passam a contar para "para" e o grupo antigo
 * some (ou, se teve conversa, vira um grupo comum). Sem o anjo "de" não faz nada (null).
 */
async function juntarEquipes(idCampanha, de, para, nomeGrupo) {
  const cli = await db.getClient();
  try {
    await cli.query('BEGIN');
    const eDe = (await cli.query('SELECT * FROM campanha_equipes WHERE id_campanha = $1 AND setor = $2 FOR UPDATE', [idCampanha, de])).rows[0];
    if (!eDe) { await cli.query('ROLLBACK'); return null; }
    const ePara = (await cli.query('SELECT * FROM campanha_equipes WHERE id_campanha = $1 AND setor = $2 FOR UPDATE', [idCampanha, para])).rows[0];
    await cli.query('UPDATE campanha_doacoes SET setor = $3 WHERE id_campanha = $1 AND setor = $2', [idCampanha, de, para]);
    await cli.query(
      'UPDATE posts SET doacao_setor = $3 WHERE doacao_setor = $2 AND id_post IN (SELECT id_post FROM campanha_doacoes WHERE id_campanha = $1)',
      [idCampanha, de, para]
    );
    let idGrupo = eDe.id_grupo; let movidos = []; let apagouAntigo = false;
    if (!ePara) {
      // Não tinha o anjo "para": o de "de" só muda de nome
      await cli.query('UPDATE campanha_equipes SET setor = $3 WHERE id_campanha = $1 AND setor = $2', [idCampanha, de, para]);
      if (idGrupo) await cli.query('UPDATE grupos SET setor = $2, nome = $3 WHERE id_grupo = $1', [idGrupo, para, nomeGrupo]);
    } else {
      idGrupo = ePara.id_grupo;
      if (eDe.id_grupo && idGrupo) {
        movidos = (await cli.query(
          `INSERT INTO grupo_membros (id_grupo, id_usuario)
             SELECT $1, id_usuario FROM grupo_membros WHERE id_grupo = $2
           ON CONFLICT DO NOTHING RETURNING id_usuario`,
          [idGrupo, eDe.id_grupo]
        )).rows.map((r) => r.id_usuario);
      }
      await cli.query('DELETE FROM campanha_equipes WHERE id_campanha = $1 AND setor = $2', [idCampanha, de]);
      if (eDe.id_grupo) {
        const conversa = (await cli.query('SELECT EXISTS (SELECT 1 FROM grupo_mensagens WHERE id_grupo = $1 AND NOT sistema) AS tem', [eDe.id_grupo])).rows[0].tem;
        if (conversa) await cli.query('UPDATE grupos SET id_campanha = NULL, setor = NULL WHERE id_grupo = $1', [eDe.id_grupo]);
        else { await cli.query('DELETE FROM grupos WHERE id_grupo = $1', [eDe.id_grupo]); apagouAntigo = true; }
      }
      if (idGrupo) await cli.query('UPDATE grupos SET nome = $2 WHERE id_grupo = $1', [idGrupo, nomeGrupo]);
    }
    await cli.query('COMMIT');
    return { de, para, idGrupo, idGrupoAntigo: eDe.id_grupo, apagouAntigo, movidos };
  } catch (e) {
    await cli.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    cli.release();
  }
}

async function contarSemSetor() {
  const res = await db.query(`SELECT COUNT(*)::int AS n FROM usuarios WHERE ${ELEGIVEL} AND setor IS NULL`);
  return res.rows[0].n;
}

// Todo mundo que entra no sorteio das equipes (com ou sem setor)
async function participantes() {
  const res = await db.query(`SELECT id_usuario FROM usuarios WHERE ${ELEGIVEL} ORDER BY id_usuario`);
  return res.rows.map((r) => r.id_usuario);
}

/**
 * Grava as equipes da campanha e cria o grupo de cada uma (com os membros, sem admin dentro) com a mensagem
 * de boas-vindas. Roda dentro da transação de quem chama (cli).
 * equipes: [{ setor, membros, nomeGrupo, ids, boasVindas }]
 */
async function criarEquipes(cli, idCampanha, equipes, idAdmin) {
  await cli.query('DELETE FROM campanha_equipes WHERE id_campanha = $1', [idCampanha]);
  for (const e of equipes) {
    const g = await cli.query(
      'INSERT INTO grupos (nome, criado_por, id_campanha, setor) VALUES ($1, $2, $3, $4) RETURNING id_grupo',
      [e.nomeGrupo, idAdmin, idCampanha, e.setor]
    );
    const idGrupo = g.rows[0].id_grupo;
    for (const id of e.ids) {
      await cli.query('INSERT INTO grupo_membros (id_grupo, id_usuario) VALUES ($1, $2) ON CONFLICT DO NOTHING', [idGrupo, id]);
    }
    await cli.query(
      'INSERT INTO grupo_mensagens (id_grupo, id_remetente, texto, sistema) VALUES ($1, NULL, $2, TRUE)',
      [idGrupo, e.boasVindas]
    );
    await cli.query(
      'INSERT INTO campanha_equipes (id_campanha, setor, membros, id_grupo) VALUES ($1, $2, $3, $4)',
      [idCampanha, e.setor, e.membros, idGrupo]
    );
  }
}

/**
 * Começa a campanha numa transação só: grava as equipes, cria os grupos (criarEquipes) e muda o status
 * para EM_ANDAMENTO. equipes: [{ setor, membros, nomeGrupo, ids, boasVindas }]
 */
async function iniciar(idCampanha, equipes, idAdmin) {
  const cli = await db.getClient();
  try {
    await cli.query('BEGIN');
    await criarEquipes(cli, idCampanha, equipes, idAdmin);
    const c = await cli.query(
      `UPDATE campanhas SET status = 'EM_ANDAMENTO' WHERE id_campanha = $1 AND status = 'RASCUNHO' RETURNING id_campanha`,
      [idCampanha]
    );
    if (!c.rowCount) throw Object.assign(new Error('campanha não está em rascunho'), { motivo: 'NAO_RASCUNHO' });
    await cli.query('COMMIT');
  } catch (e) {
    await cli.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    cli.release();
  }
}

const erro = (motivo) => Object.assign(new Error(motivo), { motivo });

/**
 * Grava o sorteio das equipes numa transação. Com a campanha em andamento (equipes != null), os anjos viram
 * as equipes na hora: os grupos dos anjos saem (o que teve conversa fica como grupo comum, com um aviso),
 * as doações e os posts passam a contar para a equipe de quem doou e cada equipe ganha o seu grupo.
 * No rascunho só guarda quem caiu onde; as equipes nascem quando a campanha começar.
 * sorteados: [{ id, equipe, ordem }] → { gruposAntigos: [{ id_grupo, apagado, membros }] }
 */
async function sortearEquipes(idCampanha, sorteados, equipes, idAdmin, avisoGrupoAntigo) {
  const cli = await db.getClient();
  try {
    await cli.query('BEGIN');
    const c = (await cli.query('SELECT status, equipes_sorteadas_em FROM campanhas WHERE id_campanha = $1 FOR UPDATE', [idCampanha])).rows[0];
    if (!c) throw erro('NAO_ENCONTRADA');
    if (c.equipes_sorteadas_em) throw erro('JA_SORTEADA');
    if (c.status === 'ENCERRADA') throw erro('ENCERRADA');
    if (equipes && c.status !== 'EM_ANDAMENTO') throw erro('NAO_ANDAMENTO');
    await cli.query(
      `INSERT INTO campanha_sorteados (id_campanha, id_usuario, equipe, ordem)
       SELECT $1, v.id, v.equipe, v.ordem FROM unnest($2::int[], $3::text[], $4::int[]) AS v(id, equipe, ordem)`,
      [idCampanha, sorteados.map((s) => s.id), sorteados.map((s) => s.equipe), sorteados.map((s) => s.ordem)]
    );
    const gruposAntigos = [];
    if (equipes) {
      const antigos = (await cli.query(
        `SELECT g.id_grupo,
                EXISTS (SELECT 1 FROM grupo_mensagens m WHERE m.id_grupo = g.id_grupo AND NOT m.sistema) AS conversa,
                ARRAY(SELECT gm.id_usuario FROM grupo_membros gm WHERE gm.id_grupo = g.id_grupo) AS membros
           FROM grupos g WHERE g.id_campanha = $1`,
        [idCampanha]
      )).rows;
      for (const g of antigos) {
        if (g.conversa) {
          await cli.query('UPDATE grupos SET id_campanha = NULL, setor = NULL WHERE id_grupo = $1', [g.id_grupo]);
          await cli.query('INSERT INTO grupo_mensagens (id_grupo, id_remetente, texto, sistema) VALUES ($1, NULL, $2, TRUE)', [g.id_grupo, avisoGrupoAntigo]);
        } else {
          await cli.query('DELETE FROM grupos WHERE id_grupo = $1', [g.id_grupo]);
        }
        gruposAntigos.push({ id_grupo: g.id_grupo, apagado: !g.conversa, membros: g.membros });
      }
      // A doação conta para a equipe sorteada de quem doou (quem ficou fora do sorteio doa sem equipe)
      await cli.query(
        `UPDATE campanha_doacoes d SET setor = (SELECT s.equipe FROM campanha_sorteados s WHERE s.id_campanha = d.id_campanha AND s.id_usuario = d.id_usuario)
          WHERE d.id_campanha = $1`,
        [idCampanha]
      );
      await cli.query('UPDATE posts p SET doacao_setor = d.setor FROM campanha_doacoes d WHERE d.id_campanha = $1 AND d.id_post = p.id_post', [idCampanha]);
      await criarEquipes(cli, idCampanha, equipes, idAdmin);
    }
    await cli.query('UPDATE campanhas SET equipes_sorteadas_em = now() WHERE id_campanha = $1', [idCampanha]);
    await cli.query('COMMIT');
    return { gruposAntigos };
  } catch (e) {
    await cli.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    cli.release();
  }
}

// Equipe sorteada da pessoa na campanha ('A' / 'B') ou null se ela ficou fora do sorteio
async function equipeSorteada(idCampanha, idUsuario) {
  const res = await db.query('SELECT equipe FROM campanha_sorteados WHERE id_campanha = $1 AND id_usuario = $2', [idCampanha, idUsuario]);
  return res.rows[0] ? res.rows[0].equipe : null;
}

// Todo mundo do sorteio na ordem da revelação, com nome e foto
async function sorteados(idCampanha) {
  const res = await db.query(
    `SELECT s.id_usuario, s.equipe, s.ordem, u.nome, u.usuario, u.foto_perfil, (${ELEGIVEL}) AS no_sistema
       FROM campanha_sorteados s JOIN usuarios u ON u.id_usuario = s.id_usuario
      WHERE s.id_campanha = $1 ORDER BY s.ordem`,
    [idCampanha]
  );
  return res.rows;
}

// Quanto cada pessoa já doou na campanha: Map id_usuario → kg
async function kgPorPessoa(idCampanha) {
  const res = await db.query('SELECT id_usuario, SUM(kg)::float AS kg FROM campanha_doacoes WHERE id_campanha = $1 AND id_usuario IS NOT NULL GROUP BY id_usuario', [idCampanha]);
  return new Map(res.rows.map((r) => [r.id_usuario, r.kg]));
}

// Equipes com o total de kg, quantas doações e quantas pessoas diferentes já doaram
async function resumoEquipes(idCampanha) {
  const res = await db.query(
    `SELECT e.setor, e.membros, e.id_grupo,
            COALESCE(SUM(d.kg), 0)::float AS kg, COUNT(d.id_doacao)::int AS doacoes,
            COUNT(DISTINCT d.id_usuario)::int AS doadores
       FROM campanha_equipes e
       LEFT JOIN campanha_doacoes d ON d.id_campanha = e.id_campanha AND d.setor = e.setor
      WHERE e.id_campanha = $1
      GROUP BY e.setor, e.membros, e.id_grupo`,
    [idCampanha]
  );
  return res.rows;
}

// Totais da campanha inteira (inclui quem doou sem setor)
async function totais(idCampanha) {
  const res = await db.query(
    `SELECT COALESCE(SUM(kg), 0)::float AS kg, COUNT(*)::int AS doacoes, COUNT(DISTINCT id_usuario)::int AS doadores,
            COALESCE(SUM(kg) FILTER (WHERE setor IS NULL), 0)::float AS kg_sem_setor
       FROM campanha_doacoes WHERE id_campanha = $1`,
    [idCampanha]
  );
  return res.rows[0];
}

async function buscarEquipe(idCampanha, setor) {
  const res = await db.query('SELECT * FROM campanha_equipes WHERE id_campanha = $1 AND setor = $2', [idCampanha, setor]);
  return res.rows[0] || null;
}

async function inserirDoacao({ idCampanha, idUsuario, setor, kg, foto, observacao, itens = null }) {
  const res = await db.query(
    `INSERT INTO campanha_doacoes (id_campanha, id_usuario, setor, kg, foto, observacao, itens)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id_doacao, criado_em`,
    [idCampanha, idUsuario, setor, kg, foto, observacao, itens && itens.length ? JSON.stringify(itens) : null]
  );
  return res.rows[0];
}

async function definirMensagem(idDoacao, idMensagem) {
  await db.query('UPDATE campanha_doacoes SET id_mensagem = $2 WHERE id_doacao = $1', [idDoacao, idMensagem]);
}

async function definirPost(idDoacao, idPost) {
  await db.query('UPDATE campanha_doacoes SET id_post = $2 WHERE id_doacao = $1', [idDoacao, idPost]);
}

const SEL_DOACAO = `d.id_doacao, d.id_campanha, d.id_usuario, d.setor, d.kg::float AS kg, d.foto, d.observacao,
            d.id_mensagem, d.id_post, d.itens, d.criado_em, u.nome, u.usuario, u.foto_perfil`;

async function doacaoDoPost(idPost) {
  const res = await db.query('SELECT id_doacao FROM campanha_doacoes WHERE id_post = $1', [idPost]);
  return res.rows[0] || null;
}

async function buscarDoacao(idDoacao) {
  const res = await db.query(
    `SELECT ${SEL_DOACAO} FROM campanha_doacoes d LEFT JOIN usuarios u ON u.id_usuario = d.id_usuario WHERE d.id_doacao = $1`,
    [idDoacao]
  );
  return res.rows[0] || null;
}

async function removerDoacao(idDoacao) {
  const res = await db.query('DELETE FROM campanha_doacoes WHERE id_doacao = $1 RETURNING id_doacao', [idDoacao]);
  return res.rowCount > 0;
}

// Doações da campanha, mais recentes primeiro (todas, ou só as de uma pessoa)
async function listarDoacoes(idCampanha, { limite = 60, idUsuario = null } = {}) {
  const res = await db.query(
    `SELECT ${SEL_DOACAO} FROM campanha_doacoes d LEFT JOIN usuarios u ON u.id_usuario = d.id_usuario
      WHERE d.id_campanha = $1 AND ($2::int IS NULL OR d.id_usuario = $2)
      ORDER BY d.id_doacao DESC LIMIT $3`,
    [idCampanha, idUsuario, limite]
  );
  return res.rows;
}

// Grupo da equipe na campanha (para mover quem troca de setor e postar a foto da doação)
// Lista de espera do sorteio: quem pode estar numa equipe (participante aprovado e ativo) e ficou de fora,
// porque entrou no sistema depois do sorteio ou porque saiu de uma equipe numa substituição
async function listaDeEspera(idCampanha) {
  const res = await db.query(
    `SELECT u.id_usuario, u.nome, u.usuario, u.foto_perfil
       FROM usuarios u
      WHERE ${ELEGIVEL}
        AND NOT EXISTS (SELECT 1 FROM campanha_sorteados s WHERE s.id_campanha = $1 AND s.id_usuario = u.id_usuario)
      ORDER BY u.nome`,
    [idCampanha]
  );
  return res.rows;
}

/**
 * Substituição numa equipe sorteada: quem entra fica com a equipe e o lugar (ordem na revelação) de quem sai,
 * troca com ele no grupo da equipe, e as doações que fez sem equipe passam a contar para ela. As doações de
 * quem sai continuam valendo para a equipe (foram feitas por ela). Tudo numa transação.
 * Erros (motivo): NAO_ENCONTRADA, SEM_SORTEIO, ENCERRADA, NAO_SORTEADO, JA_NA_EQUIPE, NAO_ELEGIVEL
 */
async function substituir(idCampanha, idSai, idEntra) {
  const cli = await db.getClient();
  try {
    await cli.query('BEGIN');
    const c = (await cli.query('SELECT status, equipes_sorteadas_em FROM campanhas WHERE id_campanha = $1 FOR UPDATE', [idCampanha])).rows[0];
    if (!c) throw erro('NAO_ENCONTRADA');
    if (!c.equipes_sorteadas_em) throw erro('SEM_SORTEIO');
    if (c.status === 'ENCERRADA') throw erro('ENCERRADA');
    const lugar = (await cli.query('SELECT equipe FROM campanha_sorteados WHERE id_campanha = $1 AND id_usuario = $2', [idCampanha, idSai])).rows[0];
    if (!lugar) throw erro('NAO_SORTEADO');
    if ((await cli.query('SELECT 1 FROM campanha_sorteados WHERE id_campanha = $1 AND id_usuario = $2', [idCampanha, idEntra])).rows[0]) throw erro('JA_NA_EQUIPE');
    if (!(await cli.query(`SELECT 1 FROM usuarios WHERE id_usuario = $1 AND ${ELEGIVEL}`, [idEntra])).rows[0]) throw erro('NAO_ELEGIVEL');

    await cli.query('UPDATE campanha_sorteados SET id_usuario = $3 WHERE id_campanha = $1 AND id_usuario = $2', [idCampanha, idSai, idEntra]);
    const g = (await cli.query('SELECT id_grupo FROM grupos WHERE id_campanha = $1 AND setor = $2', [idCampanha, lugar.equipe])).rows[0];
    const idGrupo = g ? g.id_grupo : null;
    if (idGrupo) {
      await cli.query('DELETE FROM grupo_membros WHERE id_grupo = $1 AND id_usuario = $2', [idGrupo, idSai]);
      await cli.query('INSERT INTO grupo_membros (id_grupo, id_usuario) VALUES ($1, $2) ON CONFLICT DO NOTHING', [idGrupo, idEntra]);
    }
    const doacoes = (await cli.query(
      `UPDATE campanha_doacoes SET setor = $3 WHERE id_campanha = $1 AND id_usuario = $2 AND setor IS NULL
       RETURNING id_doacao, kg::float AS kg, foto`,
      [idCampanha, idEntra, lugar.equipe]
    )).rows.sort((a, b) => a.id_doacao - b.id_doacao);
    if (doacoes.length) {
      await cli.query('UPDATE posts p SET doacao_setor = d.setor FROM campanha_doacoes d WHERE d.id_doacao = ANY($1::int[]) AND d.id_post = p.id_post', [doacoes.map((d) => d.id_doacao)]);
    }
    await cli.query('COMMIT');
    return { equipe: lugar.equipe, idGrupo, doacoes };
  } catch (e) {
    await cli.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    cli.release();
  }
}

async function grupoDaEquipe(idCampanha, setor) {
  const res = await db.query('SELECT id_grupo FROM grupos WHERE id_campanha = $1 AND setor = $2', [idCampanha, setor]);
  return res.rows[0] ? res.rows[0].id_grupo : null;
}

// Grupo de campanha (se for um): { id_campanha, setor, status } — usado para travar sair/renomear/remover
async function campanhaDoGrupo(idGrupo) {
  const res = await db.query(
    `SELECT g.id_campanha, g.setor, c.status FROM grupos g JOIN campanhas c ON c.id_campanha = g.id_campanha
      WHERE g.id_grupo = $1`,
    [idGrupo]
  );
  return res.rows[0] || null;
}

module.exports = {
  doacaoDoPost,
  definirMembros,
  juntarEquipes,
  membrosPorSetor,
  contarSemSetor,
  participantes,
  sortearEquipes,
  equipeSorteada,
  sorteados,
  listaDeEspera,
  substituir,
  kgPorPessoa,
  iniciar,
  resumoEquipes,
  totais,
  buscarEquipe,
  inserirDoacao,
  definirMensagem, definirPost,
  buscarDoacao,
  removerDoacao,
  listarDoacoes,
  grupoDaEquipe,
  campanhaDoGrupo,
};
