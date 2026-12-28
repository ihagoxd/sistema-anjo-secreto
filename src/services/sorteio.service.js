'use strict';

/**
 * O sorteio do Anjo Secreto.
 *
 * Algoritmo: embaralha os participantes e os arruma num CICLO COMPLETO
 *   p0 → p1 → p2 → ... → p(n-1) → p0
 * onde "a → b" significa "a é anjo de b". Isso garante, por construção:
 *   - ninguém é anjo de si mesmo;
 *   - cada um é anjo de exatamente uma pessoa e tem exatamente um anjo;
 *   - é um único ciclo (não há subgrupos fechados).
 *
 * FILIAIS: cada filial sorteia entre si (um ciclo por filial), e só a que tem pelo menos MIN_PARTICIPANTES
 * pessoas. Quem está numa filial menor entra na campanha mas fica sem par: acompanha o Anjo pelo feed.
 *
 * A gravação roda em TRANSAÇÃO com trava na campanha (SELECT ... FOR UPDATE),
 * impedindo que dois cliques simultâneos sorteiem a mesma campanha.
 */
const crypto = require('crypto');
const db = require('../config/db');
const sorteioModel = require('../models/sorteio.model');
const usuarioModel = require('../models/usuario.model');
const notificacaoService = require('./notificacao.service');

const { MIN_SORTEIO: MIN_PARTICIPANTES, PADRAO: FILIAL_PADRAO } = require('../config/filiais');

// Embaralhamento Fisher-Yates com aleatoriedade criptográfica.
function embaralhar(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Função PURA (testável): recebe ids de participantes, devolve os pares em ciclo.
function sortearCiclo(ids) {
  if (!Array.isArray(ids) || ids.length < MIN_PARTICIPANTES) {
    throw new Error(`Mínimo de ${MIN_PARTICIPANTES} participantes para sortear.`);
  }
  const ordem = embaralhar(ids);
  const pares = [];
  for (let i = 0; i < ordem.length; i++) {
    pares.push({ anjo: ordem[i], protegido: ordem[(i + 1) % ordem.length] });
  }
  return pares;
}

// Função PURA (testável): recebe [{ id, filial }] e sorteia um ciclo em cada filial com gente suficiente.
// Devolve os pares e o resumo por filial ({ chave, n, sorteada }), na ordem em que as filiais aparecem.
function sortearPorFilial(pessoas) {
  const grupos = new Map();
  (pessoas || []).forEach((p) => {
    const k = p.filial || FILIAL_PADRAO;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(p.id);
  });
  const pares = [];
  const filiais = [];
  grupos.forEach((ids, chave) => {
    const sorteada = ids.length >= MIN_PARTICIPANTES;
    if (sorteada) pares.push(...sortearCiclo(ids));
    filiais.push({ chave, n: ids.length, sorteada });
  });
  return { pares, filiais };
}

// Insere os pares e atualiza o status — dentro de uma transação já aberta (client).
// pessoas = [{ id, filial }]: cada filial com gente suficiente sorteia entre si.
async function gravarPares(client, idCampanha, pessoas) {
  const { pares } = sortearPorFilial(pessoas);
  for (const p of pares) {
    await client.query(
      `INSERT INTO sorteios (id_campanha, id_anjo, id_protegido) VALUES ($1, $2, $3)`,
      [idCampanha, p.anjo, p.protegido]
    );
  }
  return pares.length;
}

// Participantes ativos com a filial de cada um (guardada no participante: é a filial do sorteio)
async function participantesAtivos(client, idCampanha) {
  await client.query(
    `UPDATE participantes p SET filial = u.filial FROM usuarios u
      WHERE u.id_usuario = p.id_usuario AND p.id_campanha = $1 AND p.ativo = TRUE`,
    [idCampanha]
  );
  const res = await client.query(
    `SELECT id_participante, filial FROM participantes WHERE id_campanha = $1 AND ativo = TRUE`,
    [idCampanha]
  );
  return res.rows.map((r) => ({ id: r.id_participante, filial: r.filial }));
}

// Alguma filial tem gente suficiente para sortear?
function temFilialSorteavel(pessoas) {
  return sortearPorFilial(pessoas.map((p) => ({ ...p }))).filiais.some((f) => f.sorteada);
}

// Adiciona TODOS os usuários aprovados/ativos (PARTICIPANTE, nunca admin) à campanha.
// Assim todo mundo cadastrado entra automaticamente no sorteio. Quem já estava na
// campanha mas foi inativado/recusado/virou admin fica marcado como inativo: sai do
// próximo sorteio (refazer) e das contagens, sem perder o histórico da rodada.
async function sincronizarParticipantes(client, idCampanha) {
  await client.query(
    `INSERT INTO participantes (id_campanha, id_usuario)
       SELECT $1, id_usuario FROM usuarios
        WHERE status = 'APROVADO' AND ativo = TRUE AND tipo_usuario = 'PARTICIPANTE'
     ON CONFLICT (id_campanha, id_usuario) DO NOTHING`,
    [idCampanha]
  );
  await client.query(
    `UPDATE participantes p
        SET ativo = (u.status = 'APROVADO' AND u.ativo AND u.tipo_usuario = 'PARTICIPANTE')
       FROM usuarios u
      WHERE u.id_usuario = p.id_usuario AND p.id_campanha = $1`,
    [idCampanha]
  );
}

// Depois do sorteio (feito/refeito), avisa cada participante — fora da transação
// e à prova de falha: um problema no aviso nunca desfaz o sorteio.
async function avisarParticipantes(idCampanha, refeito) {
  try {
    const res = await db.query(
      `SELECT p.id_usuario FROM participantes p
        WHERE p.id_campanha = $1 AND p.ativo = TRUE
          AND EXISTS (SELECT 1 FROM sorteios s WHERE s.id_campanha = p.id_campanha AND s.id_anjo = p.id_participante)`,
      [idCampanha]
    );
    await notificacaoService.notificarSorteio(res.rows.map((r) => r.id_usuario), refeito);
  } catch (err) {
    console.error('[sorteio] aviso aos participantes falhou:', err.message);
  }
}

/**
 * Inicia o sorteio (RASCUNHO → EM_ANDAMENTO). Uma vez por campanha.
 */
async function iniciarSorteio(idCampanha) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const c = await client.query(
      `SELECT id_campanha, status FROM campanhas WHERE id_campanha = $1 FOR UPDATE`,
      [idCampanha]
    );
    if (!c.rows[0]) { await client.query('ROLLBACK'); return { ok: false, motivo: 'NAO_ENCONTRADA' }; }
    if (c.rows[0].status !== 'RASCUNHO') { await client.query('ROLLBACK'); return { ok: false, motivo: 'JA_SORTEADA' }; }

    // Só pode haver uma campanha EM_ANDAMENTO por vez.
    const ativa = await client.query(`SELECT 1 FROM campanhas WHERE status = 'EM_ANDAMENTO' LIMIT 1`);
    if (ativa.rowCount > 0) { await client.query('ROLLBACK'); return { ok: false, motivo: 'OUTRA_ATIVA' }; }

    // Todos os aprovados entram automaticamente.
    await sincronizarParticipantes(client, idCampanha);
    const pessoas = await participantesAtivos(client, idCampanha);
    if (!temFilialSorteavel(pessoas)) { await client.query('ROLLBACK'); return { ok: false, motivo: 'POUCOS' }; }

    const total = await gravarPares(client, idCampanha, pessoas);
    await client.query(`UPDATE campanhas SET status = 'EM_ANDAMENTO' WHERE id_campanha = $1`, [idCampanha]);

    await client.query('COMMIT');
    await avisarParticipantes(idCampanha, false);
    // A campanha começou: todo participante vê o tutorial passo a passo na próxima vez
    // que abrir o feed (termina na roleta que revela o protegido).
    try { await usuarioModel.reabrirTutorialParaTodos(); } catch (err) { console.error('[sorteio] tutorial:', err.message); }
    return { ok: true, total };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Refaz o sorteio (ação administrativa específica). Arquiva as mensagens
 * da campanha (vínculos antigos deixam de valer) e gera novos pares.
 */
async function refazerSorteio(idCampanha) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const c = await client.query(
      `SELECT id_campanha, status FROM campanhas WHERE id_campanha = $1 FOR UPDATE`,
      [idCampanha]
    );
    if (!c.rows[0]) { await client.query('ROLLBACK'); return { ok: false, motivo: 'NAO_ENCONTRADA' }; }
    if (c.rows[0].status !== 'EM_ANDAMENTO') { await client.query('ROLLBACK'); return { ok: false, motivo: 'NAO_SORTEADA' }; }

    // Inclui quem entrou depois (novos aprovados).
    await sincronizarParticipantes(client, idCampanha);
    const pessoas = await participantesAtivos(client, idCampanha);
    if (!temFilialSorteavel(pessoas)) { await client.query('ROLLBACK'); return { ok: false, motivo: 'POUCOS' }; }

    // Mensagens antigas referenciavam os pares antigos → arquiva.
    await client.query(`UPDATE mensagens_anonimas SET arquivada = TRUE WHERE id_campanha = $1`, [idCampanha]);
    await client.query(`DELETE FROM sorteios WHERE id_campanha = $1`, [idCampanha]);

    const total = await gravarPares(client, idCampanha, pessoas);

    await client.query('COMMIT');
    await avisarParticipantes(idCampanha, true);
    return { ok: true, total };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

function verificarSorteioRealizado(idCampanha) {
  return sorteioModel.existeSorteio(idCampanha);
}
function buscarProtegidoDoAnjo(idCampanha, idUsuario) {
  return sorteioModel.buscarProtegidoDoAnjo(idCampanha, idUsuario);
}
function buscarAnjoDoProtegido(idCampanha, idUsuario) {
  return sorteioModel.buscarAnjoDoProtegido(idCampanha, idUsuario);
}
function listarPares(idCampanha) {
  return sorteioModel.listarPares(idCampanha);
}
function marcarRoletaVista(idCampanha, idUsuario) {
  return sorteioModel.marcarRoletaVista(idCampanha, idUsuario);
}

module.exports = {
  MIN_PARTICIPANTES,
  sortearCiclo, // exportado para testes
  sortearPorFilial,
  iniciarSorteio,
  refazerSorteio,
  verificarSorteioRealizado,
  buscarProtegidoDoAnjo,
  buscarAnjoDoProtegido,
  listarPares,
  marcarRoletaVista,
};
