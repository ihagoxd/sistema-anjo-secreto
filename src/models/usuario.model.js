'use strict';

/**
 * Acesso ao banco para a entidade "usuarios".
 * Todas as queries são parametrizadas (evita SQL Injection).
 */
const db = require('../config/db');

const COLUNAS = `id_usuario, nome, usuario, email, tipo_usuario, status, ativo, senha_provisoria, foto_perfil, perfil_completo, bio, data_nascimento, tutorial_visto_em, setor, filial, filial_confirmada, criado_em`;

// Busca pelo login (case-insensitive). Inclui o hash da senha (uso interno do login).
async function buscarPorUsuario(usuario) {
  const res = await db.query(
    `SELECT ${COLUNAS}, senha_hash FROM usuarios WHERE lower(usuario) = lower($1)`,
    [usuario]
  );
  return res.rows[0] || null;
}

async function buscarPorId(idUsuario) {
  const res = await db.query(`SELECT ${COLUNAS} FROM usuarios WHERE id_usuario = $1`, [idUsuario]);
  return res.rows[0] || null;
}

// Lista usuários para o admin, com busca por nome/usuário e filtro de situação:
//   filtro: 'todos' | 'pendentes' | 'aprovados' | 'recusados' | 'inativos' | 'admins'
// Pendentes vêm primeiro (precisam de ação), depois em ordem alfabética.
async function listarTodos({ busca, filtro } = {}) {
  const termo = busca && busca.trim() ? `%${busca.trim()}%` : null;
  const cond = {
    pendentes: `status = 'PENDENTE'`,
    aprovados: `status = 'APROVADO' AND ativo = TRUE`,
    recusados: `status = 'RECUSADO'`,
    inativos: `ativo = FALSE`,
    admins: `tipo_usuario = 'ADMINISTRADOR'`,
  }[filtro] || 'TRUE';
  const res = await db.query(
    `SELECT ${COLUNAS} FROM usuarios
      WHERE ($1::text IS NULL OR nome ILIKE $1 OR usuario ILIKE $1)
        AND ${cond}
      ORDER BY (status = 'PENDENTE') DESC, lower(nome) ASC`,
    [termo]
  );
  return res.rows;
}

// Contagens para os filtros da tela de usuários (chips com número).
async function contarResumo() {
  const res = await db.query(
    `SELECT COUNT(*)::int AS todos,
            COUNT(*) FILTER (WHERE status = 'PENDENTE')::int AS pendentes,
            COUNT(*) FILTER (WHERE status = 'APROVADO' AND ativo = TRUE)::int AS aprovados,
            COUNT(*) FILTER (WHERE status = 'RECUSADO')::int AS recusados,
            COUNT(*) FILTER (WHERE ativo = FALSE)::int AS inativos,
            COUNT(*) FILTER (WHERE tipo_usuario = 'ADMINISTRADOR')::int AS admins
       FROM usuarios`
  );
  return res.rows[0];
}

// Cria um cadastro vindo do auto-registro: PARTICIPANTE, status PENDENTE.
async function criarCadastroPendente({ nome, usuario, senhaHash, filial = 'ARAGUAINA', setor = null }) {
  const res = await db.query(
    `INSERT INTO usuarios (nome, usuario, senha_hash, tipo_usuario, status, ativo, senha_provisoria, filial, filial_confirmada, setor)
     VALUES ($1, $2, $3, 'PARTICIPANTE', 'PENDENTE', TRUE, FALSE, $4, TRUE, $5)
     RETURNING ${COLUNAS}`,
    [nome, usuario, senhaHash, filial, setor]
  );
  return res.rows[0];
}

// Cria um usuário pelo admin: já APROVADO e ativo, com senha provisória.
async function criar({ nome, usuario, senhaHash, tipoUsuario, filial = 'ARAGUAINA' }) {
  const res = await db.query(
    `INSERT INTO usuarios (nome, usuario, senha_hash, tipo_usuario, status, ativo, senha_provisoria, filial)
     VALUES ($1, $2, $3, $4, 'APROVADO', TRUE, TRUE, $5)
     RETURNING ${COLUNAS}`,
    [nome, usuario, senhaHash, tipoUsuario, filial]
  );
  return res.rows[0];
}

// filial null = mantém a que a pessoa já tem
async function atualizar(idUsuario, { nome, usuario, tipoUsuario, setor = null, filial = null }) {
  const res = await db.query(
    `UPDATE usuarios SET nome = $2, usuario = $3, tipo_usuario = $4, setor = $5, filial = COALESCE($6, filial),
            filial_confirmada = filial_confirmada OR ($6::text IS NOT NULL AND $6 <> filial)
      WHERE id_usuario = $1 RETURNING ${COLUNAS}`,
    [idUsuario, nome, usuario, tipoUsuario, setor, filial]
  );
  return res.rows[0];
}

// Tela Setores do admin: participantes aprovados e ativos, com o setor de cada um
async function listarParaSetores() {
  const res = await db.query(
    `SELECT id_usuario, nome, usuario, foto_perfil, setor, filial, filial_confirmada FROM usuarios
      WHERE status = 'APROVADO' AND ativo = TRUE AND tipo_usuario = 'PARTICIPANTE'
      ORDER BY lower(nome)`
  );
  return res.rows;
}

// Muda só o setor (participante). Devolve a pessoa com o setor anterior, ou null se não achou.
async function definirSetor(idUsuario, setor) {
  const res = await db.query(
    `UPDATE usuarios u SET setor = $2 FROM (SELECT id_usuario, setor AS anterior FROM usuarios WHERE id_usuario = $1) a
      WHERE u.id_usuario = a.id_usuario AND u.tipo_usuario = 'PARTICIPANTE'
      RETURNING u.id_usuario, u.nome, u.usuario, u.setor, a.anterior`,
    [idUsuario, setor]
  );
  return res.rows[0] || null;
}

// Muda a filial (admin na tela Filiais, ou a própria pessoa no "De qual filial você é?") e marca como
// confirmada. Se ainda não estava confirmada, os posts antigos (que ficaram em Araguaína só porque era o
// padrão) vão junto para a filial certa. Devolve a pessoa com a filial anterior, ou null se não achou.
async function definirFilial(idUsuario, filial) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `UPDATE usuarios u SET filial = $2, filial_confirmada = TRUE
         FROM (SELECT id_usuario, filial AS anterior, filial_confirmada AS ja FROM usuarios WHERE id_usuario = $1 FOR UPDATE) a
        WHERE u.id_usuario = a.id_usuario
        RETURNING u.id_usuario, u.nome, u.usuario, u.filial, a.anterior, a.ja`,
      [idUsuario, filial]
    );
    const r = res.rows[0] || null;
    if (r && !r.ja && r.anterior !== r.filial) {
      await client.query(`UPDATE posts SET filial = $2 WHERE id_usuario = $1`, [idUsuario, filial]);
    }
    await client.query('COMMIT');
    return r;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Quantos participantes aptos (aprovados e ativos) cada filial tem: { ARAGUAINA: 40, BALSAS: 2, ... }
async function contarAptosPorFilial() {
  const res = await db.query(
    `SELECT filial, COUNT(*)::int AS n FROM usuarios
      WHERE status = 'APROVADO' AND ativo = TRUE AND tipo_usuario = 'PARTICIPANTE'
      GROUP BY filial`
  );
  return Object.fromEntries(res.rows.map((r) => [r.filial, r.n]));
}

// Ativa/inativa o usuário E espelha nas campanhas abertas (rascunho/em andamento):
// o participante inativo fica fora do próximo sorteio/refazer e das contagens.
async function definirAtivo(idUsuario, ativo) {
  await db.query(`UPDATE usuarios SET ativo = $2 WHERE id_usuario = $1`, [idUsuario, ativo]);
  await db.query(
    `UPDATE participantes p SET ativo = $2
       FROM campanhas c
      WHERE c.id_campanha = p.id_campanha AND p.id_usuario = $1 AND c.status <> 'ENCERRADA'`,
    [idUsuario, ativo]
  );
}

// Derruba TODAS as sessões abertas do usuário (inativado, excluído, senha redefinida,
// tipo alterado): a mudança vale na hora, sem esperar a sessão expirar.
// Nunca lança — se a tabela de sessão ainda não existir, só avisa no console.
async function derrubarSessoes(idUsuario) {
  try {
    const res = await db.query(
      `DELETE FROM session WHERE (sess #>> '{usuario,id_usuario}')::int = $1`,
      [idUsuario]
    );
    return res.rowCount;
  } catch (err) {
    console.error('[usuario] não derrubou sessões:', err.message);
    return 0;
  }
}

async function atualizarFoto(idUsuario, caminho) {
  await db.query(`UPDATE usuarios SET foto_perfil = $2 WHERE id_usuario = $1`, [idUsuario, caminho]);
}

async function marcarPerfilCompleto(idUsuario) {
  await db.query(`UPDATE usuarios SET perfil_completo = TRUE WHERE id_usuario = $1`, [idUsuario]);
}

// Tutorial do app concluído/pulado (não volta sozinho; dá para rever em Meu perfil).
async function marcarTutorialVisto(idUsuario) {
  await db.query(`UPDATE usuarios SET tutorial_visto_em = now() WHERE id_usuario = $1`, [idUsuario]);
}
async function tutorialVisto(idUsuario) {
  const res = await db.query(`SELECT tutorial_visto_em IS NOT NULL AS visto FROM usuarios WHERE id_usuario = $1`, [idUsuario]);
  return !!(res.rows[0] && res.rows[0].visto);
}
// Campanha começou: o tutorial volta a aparecer para TODOS os participantes (uma vez).
async function reabrirTutorialParaTodos() {
  await db.query(`UPDATE usuarios SET tutorial_visto_em = NULL WHERE tipo_usuario = 'PARTICIPANTE'`);
}

async function atualizarBio(idUsuario, bio) {
  await db.query(`UPDATE usuarios SET bio = $2 WHERE id_usuario = $1`, [idUsuario, bio]);
}

async function atualizarNome(idUsuario, nome) {
  await db.query(`UPDATE usuarios SET nome = $2 WHERE id_usuario = $1`, [idUsuario, nome]);
}

// data: 'YYYY-MM-DD' ou null.
async function atualizarNascimento(idUsuario, data) {
  await db.query(`UPDATE usuarios SET data_nascimento = $2 WHERE id_usuario = $1`, [idUsuario, data || null]);
}

// Aniversariantes de HOJE (aprovados e ativos), comparando dia/mês.
async function aniversariantesHoje() {
  const res = await db.query(
    `SELECT id_usuario, nome, usuario, foto_perfil, data_nascimento
       FROM usuarios
      WHERE status = 'APROVADO' AND ativo = TRUE AND data_nascimento IS NOT NULL
        AND EXTRACT(MONTH FROM data_nascimento) = EXTRACT(MONTH FROM CURRENT_DATE)
        AND EXTRACT(DAY   FROM data_nascimento) = EXTRACT(DAY   FROM CURRENT_DATE)
      ORDER BY lower(nome) ASC`
  );
  return res.rows;
}

// Equipe: usuários aprovados e ativos (para a fila de "stories" e sugestões).
// `nota` (texto livre, como no Instagram) só volta enquanto vale: 24 h depois de escrita.
async function listarAprovados(excluindoId, limite = 30) {
  const res = await db.query(
    `SELECT id_usuario, nome, usuario, foto_perfil,
            CASE WHEN nota_em > now() - interval '24 hours' THEN nota END AS nota
       FROM usuarios
      WHERE status = 'APROVADO' AND ativo = TRUE
        AND tipo_usuario = 'PARTICIPANTE'
        AND ($1::int IS NULL OR id_usuario <> $1)
      ORDER BY (foto_perfil IS NOT NULL) DESC, lower(nome) ASC
      LIMIT $2`,
    [excluindoId || null, limite]
  );
  return res.rows;
}

// Nota do próprio usuário — null se não escreveu nada nas últimas 24 h.
async function buscarNota(idUsuario) {
  const res = await db.query(
    `SELECT CASE WHEN nota_em > now() - interval '24 hours' THEN nota END AS nota
       FROM usuarios WHERE id_usuario = $1`,
    [idUsuario]
  );
  return res.rows[0] ? res.rows[0].nota : null;
}

// Escreve (ou apaga, com nota=null) a nota.
async function atualizarNota(idUsuario, nota) {
  await db.query(
    `UPDATE usuarios
        SET nota = $2, nota_em = CASE WHEN $2::varchar IS NULL THEN NULL ELSE now() END
      WHERE id_usuario = $1`,
    [idUsuario, nota]
  );
}

// Autocomplete de @menção: aprovados/ativos por username ou nome.
async function buscarParaMencao(termo, limite = 6) {
  const t = `${String(termo || '').trim()}%`;
  const res = await db.query(
    `SELECT id_usuario, usuario, nome, foto_perfil FROM usuarios
      WHERE status = 'APROVADO' AND ativo = TRUE AND usuario IS NOT NULL
        AND tipo_usuario = 'PARTICIPANTE'
        AND (usuario ILIKE $1 OR nome ILIKE ('%' || $1))
      ORDER BY (usuario ILIKE $1) DESC, lower(nome) ASC
      LIMIT $2`,
    [t, limite]
  );
  return res.rows;
}

// Pesquisa de usuários (tela de busca): casa em QUALQUER parte do nome ou do @usuario;
// quem começa com o termo vem primeiro.
async function buscarUsuarios(termo, limite = 20) {
  const t = String(termo || '').trim();
  const res = await db.query(
    `SELECT id_usuario, usuario, nome, foto_perfil, tipo_usuario FROM usuarios
      WHERE status = 'APROVADO' AND ativo = TRUE AND usuario IS NOT NULL
        AND (${db.semAcentoSql('usuario')} LIKE $1 OR ${db.semAcentoSql('nome')} LIKE $1)
      ORDER BY (${db.semAcentoSql('usuario')} LIKE $2 OR ${db.semAcentoSql('nome')} LIKE $2) DESC, lower(nome) ASC
      LIMIT $3`,
    [`%${db.semAcentoJs(t)}%`, `${db.semAcentoJs(t)}%`, limite]
  );
  return res.rows;
}

// Resolve uma lista de usernames em ids (só aprovados/ativos).
async function resolverMencoes(usernames) {
  if (!usernames || !usernames.length) return [];
  const res = await db.query(
    `SELECT id_usuario, usuario FROM usuarios
      WHERE status = 'APROVADO' AND ativo = TRUE AND lower(usuario) = ANY($1)`,
    [usernames.map((u) => u.toLowerCase())]
  );
  return res.rows;
}

// Troca a senha mantendo-a definitiva (usado no fluxo de troca pelo próprio usuário).
async function atualizarSenha(idUsuario, senhaHash) {
  await db.query(
    `UPDATE usuarios SET senha_hash = $2, senha_provisoria = FALSE WHERE id_usuario = $1`,
    [idUsuario, senhaHash]
  );
}

// Reset pelo admin: define senha provisória (força troca no próximo acesso).
async function resetarSenha(idUsuario, senhaHash) {
  await db.query(
    `UPDATE usuarios SET senha_hash = $2, senha_provisoria = TRUE WHERE id_usuario = $1`,
    [idUsuario, senhaHash]
  );
}

async function atualizarStatus(idUsuario, status) {
  await db.query(`UPDATE usuarios SET status = $2 WHERE id_usuario = $1`, [idUsuario, status]);
}

async function listarPorStatus(status) {
  const res = await db.query(
    `SELECT ${COLUNAS} FROM usuarios WHERE status = $1 ORDER BY criado_em ASC`,
    [status]
  );
  return res.rows;
}

async function contarPorStatus(status) {
  const res = await db.query(`SELECT COUNT(*)::int AS n FROM usuarios WHERE status = $1`, [status]);
  return res.rows[0].n;
}

async function contarTotal() {
  const res = await db.query(`SELECT COUNT(*)::int AS n FROM usuarios`);
  return res.rows[0].n;
}

// Quantos participantes aprovados/ativos existem (entram automaticamente no sorteio).
async function contarParticipantesAptos() {
  const res = await db.query(
    `SELECT COUNT(*)::int AS n FROM usuarios
      WHERE status = 'APROVADO' AND ativo = TRUE AND tipo_usuario = 'PARTICIPANTE'`
  );
  return res.rows[0].n;
}

// Ids dos administradores ativos (para avisar o painel deles em tempo real).
async function idsAdminsAtivos() {
  const res = await db.query(
    `SELECT id_usuario FROM usuarios WHERE tipo_usuario = 'ADMINISTRADOR' AND ativo = TRUE AND status = 'APROVADO'`
  );
  return res.rows.map((r) => r.id_usuario);
}

// Quantos administradores ativos e aprovados existem (guarda anti-lockout).
async function contarAdminsAtivos() {
  const res = await db.query(
    `SELECT COUNT(*)::int AS n FROM usuarios
      WHERE tipo_usuario = 'ADMINISTRADOR' AND ativo = TRUE AND status = 'APROVADO'`
  );
  return res.rows[0].n;
}

// O usuário participa de alguma campanha EM ANDAMENTO? (excluir quebraria o sorteio dela)
async function participaDeCampanhaAtiva(idUsuario) {
  return !!(await campanhaAtivaDoUsuario(idUsuario));
}

// A campanha EM ANDAMENTO da qual o usuário participa (ou null).
async function campanhaAtivaDoUsuario(idUsuario) {
  const res = await db.query(
    `SELECT c.id_campanha, c.nome FROM participantes p
       JOIN campanhas c ON c.id_campanha = p.id_campanha
      WHERE p.id_usuario = $1 AND c.status = 'EM_ANDAMENTO' LIMIT 1`,
    [idUsuario]
  );
  return res.rows[0] || null;
}

// Participantes da campanha em andamento que estão INATIVOS (saíram, foram inativados):
// o anjo deles segue sem ninguém para presentear até o sorteio ser refeito.
async function inativosNaCampanhaAtiva() {
  const res = await db.query(
    `SELECT u.id_usuario, u.nome, u.usuario, u.foto_perfil, c.id_campanha, c.nome AS campanha_nome
       FROM participantes p
       JOIN campanhas c ON c.id_campanha = p.id_campanha AND c.status = 'EM_ANDAMENTO'
       JOIN usuarios u ON u.id_usuario = p.id_usuario
      WHERE u.ativo = FALSE OR u.status <> 'APROVADO'
      ORDER BY lower(u.nome) ASC`
  );
  return res.rows;
}

// Todos os arquivos enviados pelo usuário (foto de perfil, galeria, posts, stories,
// comentários, mídias de chat) — para tirar do disco quando ele for excluído.
async function listarArquivosDoUsuario(idUsuario) {
  const res = await db.query(
    `SELECT foto_perfil AS c FROM usuarios WHERE id_usuario = $1
     UNION ALL SELECT caminho FROM preferencias_fotos WHERE id_usuario = $1
     UNION ALL SELECT imagem FROM posts WHERE id_usuario = $1
     UNION ALL SELECT video FROM posts WHERE id_usuario = $1
     UNION ALL SELECT imagem FROM post_comentarios WHERE id_usuario = $1
     UNION ALL SELECT imagem FROM stories WHERE id_usuario = $1
     UNION ALL SELECT video FROM stories WHERE id_usuario = $1
     UNION ALL SELECT imagem FROM mensagens_diretas WHERE id_remetente = $1
     UNION ALL SELECT audio FROM mensagens_diretas WHERE id_remetente = $1
     UNION ALL SELECT video FROM mensagens_diretas WHERE id_remetente = $1
     UNION ALL SELECT imagem FROM mensagens_anonimas WHERE id_usuario_origem = $1
     UNION ALL SELECT audio FROM mensagens_anonimas WHERE id_usuario_origem = $1
     UNION ALL SELECT video FROM mensagens_anonimas WHERE id_usuario_origem = $1`,
    [idUsuario]
  );
  return res.rows.map((r) => r.c).filter(Boolean);
}

// Exclui o usuário DEFINITIVAMENTE, numa transação.
// A maioria dos vínculos tem ON DELETE CASCADE (posts, DMs, curtidas, comentários,
// preferências, fotos, notificações; logs viram NULL). Só participantes e
// mensagens_anonimas não cascateiam — limpamos à mão antes.
async function excluir(idUsuario) {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    await client.query(
      `DELETE FROM mensagens_anonimas WHERE id_usuario_origem = $1 OR id_usuario_destino = $1`,
      [idUsuario]
    );
    // Apagar as participações cascateia para os pares de sorteio dessas campanhas.
    await client.query(`DELETE FROM participantes WHERE id_usuario = $1`, [idUsuario]);
    await client.query(`DELETE FROM usuarios WHERE id_usuario = $1`, [idUsuario]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  listarParaSetores,
  definirSetor,
  definirFilial,
  contarAptosPorFilial,
  buscarPorUsuario,
  buscarPorId,
  listarTodos,
  contarResumo,
  criarCadastroPendente,
  criar,
  atualizar,
  definirAtivo,
  derrubarSessoes,
  atualizarFoto,
  marcarPerfilCompleto,
  marcarTutorialVisto,
  tutorialVisto,
  reabrirTutorialParaTodos,
  atualizarBio,
  atualizarNome,
  atualizarNascimento,
  aniversariantesHoje,
  listarAprovados,
  buscarParaMencao,
  buscarUsuarios,
  resolverMencoes,
  buscarNota,
  atualizarNota,
  atualizarSenha,
  resetarSenha,
  atualizarStatus,
  listarPorStatus,
  contarPorStatus,
  idsAdminsAtivos,
  contarTotal,
  contarParticipantesAptos,
  contarAdminsAtivos,
  participaDeCampanhaAtiva,
  campanhaAtivaDoUsuario,
  inativosNaCampanhaAtiva,
  listarArquivosDoUsuario,
  excluir,
};
