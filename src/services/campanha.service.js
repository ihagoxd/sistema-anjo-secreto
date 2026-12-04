'use strict';

/**
 * Regras de negócio das campanhas (rodada mensal do Anjo Secreto).
 * Status: RASCUNHO -> EM_ANDAMENTO (após o sorteio) -> ENCERRADA.
 */
const campanhaModel = require('../models/campanha.model');

function nomeValido(nome) {
  return String(nome || '').trim().length >= 2;
}

const { porChave: temaPorChave } = require('../config/temas');
function temaValido(chave) { return temaPorChave(String(chave || '')) ? String(chave) : null; }

const TIPOS = ['ANJO', 'ARRECADACAO'];
function metaValida(meta) {
  const n = Math.floor(Number(meta));
  return n >= 1 && n <= 5000 ? n : null;
}

async function criarCampanha({ nome, descricao, tema, tipo, meta }) {
  if (!nomeValido(nome)) return { ok: false, motivo: 'NOME' };
  // Uma rodada por vez: se já existe campanha em aberto (rascunho ou em andamento),
  // não cria outra — devolve a aberta para o admin continuar de onde parou.
  const todas = await campanhaModel.listarTodas();
  const aberta = todas.find((c) => c.status !== 'ENCERRADA');
  if (aberta) return { ok: false, motivo: 'JA_EXISTE', campanha: aberta };
  const nova = await campanhaModel.criar({
    nome: String(nome).trim(),
    descricao: descricao ? String(descricao).trim() : null,
    tema: temaValido(tema) || 'padrao',
    tipo: TIPOS.includes(tipo) ? tipo : 'ANJO',
    metaCestas: tipo === 'ARRECADACAO' ? metaValida(meta) : null,
  });
  return { ok: true, campanha: nova };
}

async function editarCampanha(idCampanha, { nome, descricao, tema, meta }) {
  const c = await campanhaModel.buscarPorId(idCampanha);
  if (!c) return { ok: false, motivo: 'NAO_ENCONTRADA' };
  if (c.status === 'ENCERRADA') return { ok: false, motivo: 'ENCERRADA' };
  if (!nomeValido(nome)) return { ok: false, motivo: 'NOME' };
  const atualizada = await campanhaModel.atualizar(idCampanha, {
    nome: String(nome).trim(),
    descricao: descricao ? String(descricao).trim() : null,
    tema: temaValido(tema),
    // a meta só muda antes de começar (depois as equipes já têm a meta congelada)
    metaCestas: c.tipo === 'ARRECADACAO' && c.status === 'RASCUNHO' ? metaValida(meta) : null,
  });
  return { ok: true, campanha: atualizada };
}

async function encerrarCampanha(idCampanha) {
  const c = await campanhaModel.buscarPorId(idCampanha);
  if (!c) return { ok: false, motivo: 'NAO_ENCONTRADA' };
  if (c.status === 'ENCERRADA') return { ok: false, motivo: 'JA_ENCERRADA' };
  const encerrada = await campanhaModel.atualizarStatus(idCampanha, 'ENCERRADA', true);
  return { ok: true, campanha: encerrada };
}

async function apagarCampanha(idCampanha) {
  const c = await campanhaModel.buscarPorId(idCampanha);
  if (!c) return { ok: false, motivo: 'NAO_ENCONTRADA' };
  // Proteção: a rodada em andamento não pode ser apagada por engano — encerre antes.
  if (c.status === 'EM_ANDAMENTO') return { ok: false, motivo: 'EM_ANDAMENTO' };
  const removida = await campanhaModel.remover(idCampanha);
  return { ok: true, campanha: removida };
}

function listarCampanhas() {
  return campanhaModel.listarTodas();
}

function buscarCampanhaPorId(idCampanha) {
  return campanhaModel.buscarPorId(idCampanha);
}

function buscarCampanhaAtiva() {
  return campanhaModel.buscarAtiva();
}

function contarTotal() {
  return campanhaModel.contarTotal();
}

function contarParticipantes(idCampanha) {
  return campanhaModel.contarParticipantes(idCampanha);
}

module.exports = {
  criarCampanha,
  editarCampanha,
  encerrarCampanha,
  apagarCampanha,
  listarCampanhas,
  buscarCampanhaPorId,
  buscarCampanhaAtiva,
  contarTotal,
  contarParticipantes,
};
