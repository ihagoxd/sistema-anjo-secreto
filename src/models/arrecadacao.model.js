'use strict';

/**
 * Banco da campanha de arrecadação: equipes (uma por setor, com o tamanho e a meta congelados no início),
 * doações (cestas entregues, lançadas pelo admin) e o grupo do Direct de cada equipe.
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

async function contarSemSetor() {
  const res = await db.query(`SELECT COUNT(*)::int AS n FROM usuarios WHERE ${ELEGIVEL} AND setor IS NULL`);
  return res.rows[0].n;
}

/**
 * Começa a campanha numa transação só: grava as equipes, cria o grupo de cada uma (com os membros do
 * setor, sem admin dentro), a mensagem de boas-vindas e muda o status para EM_ANDAMENTO.
 * equipes: [{ setor, membros, meta, nomeGrupo, ids, boasVindas }]
 */
async function iniciar(idCampanha, metaTotal, equipes, idAdmin) {
  const cli = await db.getClient();
  try {
    await cli.query('BEGIN');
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
        'INSERT INTO campanha_equipes (id_campanha, setor, membros, meta, id_grupo) VALUES ($1, $2, $3, $4, $5)',
        [idCampanha, e.setor, e.membros, e.meta, idGrupo]
      );
    }
    const c = await cli.query(
      `UPDATE campanhas SET status = 'EM_ANDAMENTO', meta_cestas = $2 WHERE id_campanha = $1 AND status = 'RASCUNHO' RETURNING id_campanha`,
      [idCampanha, metaTotal]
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

// Equipes da campanha com o total de cestas de cada uma
async function listarEquipes(idCampanha) {
  const res = await db.query(
    `SELECT e.setor, e.membros, e.meta, e.id_grupo, COALESCE(SUM(d.cestas), 0)::int AS cestas
       FROM campanha_equipes e
       LEFT JOIN campanha_doacoes d ON d.id_campanha = e.id_campanha AND d.setor = e.setor
      WHERE e.id_campanha = $1
      GROUP BY e.setor, e.membros, e.meta, e.id_grupo`,
    [idCampanha]
  );
  return res.rows;
}

async function buscarEquipe(idCampanha, setor) {
  const res = await db.query('SELECT * FROM campanha_equipes WHERE id_campanha = $1 AND setor = $2', [idCampanha, setor]);
  return res.rows[0] || null;
}

async function inserirDoacao({ idCampanha, setor, cestas, observacao, registradoPor }) {
  const res = await db.query(
    `INSERT INTO campanha_doacoes (id_campanha, setor, cestas, observacao, registrado_por)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [idCampanha, setor, cestas, observacao, registradoPor]
  );
  return res.rows[0];
}

async function removerDoacao(idCampanha, idDoacao) {
  const res = await db.query(
    'DELETE FROM campanha_doacoes WHERE id_campanha = $1 AND id_doacao = $2 RETURNING *',
    [idCampanha, idDoacao]
  );
  return res.rows[0] || null;
}

async function listarDoacoes(idCampanha, limite = 30) {
  const res = await db.query(
    `SELECT d.id_doacao, d.setor, d.cestas, d.observacao, d.criado_em, u.nome AS registrado_nome
       FROM campanha_doacoes d LEFT JOIN usuarios u ON u.id_usuario = d.registrado_por
      WHERE d.id_campanha = $1 ORDER BY d.id_doacao DESC LIMIT $2`,
    [idCampanha, limite]
  );
  return res.rows;
}

// Grupo da equipe na campanha (para mover quem troca de setor no meio da campanha)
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
  membrosPorSetor,
  contarSemSetor,
  iniciar,
  listarEquipes,
  buscarEquipe,
  inserirDoacao,
  removerDoacao,
  listarDoacoes,
  grupoDaEquipe,
  campanhaDoGrupo,
};
