'use strict';

/**
 * Telas da campanha de arrecadação de cestas: o detalhe no admin (prévia das equipes, começar, lançar
 * cestas, desfazer) e o placar que o painel e o feed recarregam ao vivo.
 */
const arrecadacaoService = require('../services/arrecadacao.service');
const campanhaService = require('../services/campanha.service');
const temaService = require('../services/tema.service');
const usuarioModel = require('../models/usuario.model');
const render = require('../services/render.service');
const { registrarLog } = require('../services/log.service');
const { porChave: temaPorChave } = require('../config/temas');
const { ITENS, NATAL, REGRAS } = require('../config/arrecadacao');
const { responder } = require('../utils/responder');

const MSG = {
  NAO_ENCONTRADA: 'Campanha não encontrada.',
  TIPO: 'Esta campanha não é de arrecadação.',
  NAO_RASCUNHO: 'A campanha já começou.',
  NAO_ANDAMENTO: 'A campanha não está em andamento.',
  JA_ATIVA: 'Já existe uma campanha em andamento.',
  META: `A meta precisa ser de 1 a ${arrecadacaoService.META_MAX} cestas.`,
  POUCAS_EQUIPES: 'É preciso ter pelo menos 2 setores com gente para ter disputa. Defina os setores primeiro.',
  SETOR: 'Escolha a equipe.',
  CESTAS: `Informe de 1 a ${arrecadacaoService.CESTAS_MAX} cestas.`,
  DOACAO: 'Esse lançamento não existe mais.',
};
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Detalhe da campanha de arrecadação no admin (chamado pelo campanha.controller quando tipo = ARRECADACAO)
async function renderDetalhe(req, res, campanha) {
  const id = campanha.id_campanha;
  campanha.temaInfo = temaPorChave(campanha.tema) || null;
  campanha.temaSel = campanha.tema || (await temaService.ativo()).chave;
  const ctx = {
    titulo: campanha.nome,
    pagina: 'adm-cp',
    campanha,
    temas: await temaService.listarParaAdmin(),
    itens: ITENS,
    natal: NATAL,
    regras: REGRAS,
    metaMax: arrecadacaoService.META_MAX,
  };
  if (campanha.status === 'RASCUNHO') {
    ctx.previa = await arrecadacaoService.previa(campanha.meta_cestas);
    ctx.podeIniciar = ctx.previa.equipes.length >= 2;
  } else {
    ctx.placar = await arrecadacaoService.placar(id);
    ctx.doacoes = await arrecadacaoService.doacoes(id, 30);
    ctx.aberta = campanha.status === 'EM_ANDAMENTO';
    ctx.campea = ctx.placar.equipes.find((e) => e.posicao === 1) || null;
  }
  res.render('admin/arrecadacao', ctx);
}

// Prévia ao mexer na meta (antes de começar): as metas de cada equipe recalculadas
async function getPrevia(req, res, next) {
  try {
    const p = await arrecadacaoService.previa(req.query.meta);
    const html = await render.partial('arrecPrevia', { previa: p });
    res.json({ ok: true, html, meta: p.meta, equipes: p.equipes.length });
  } catch (err) { next(err); }
}

async function postIniciar(req, res, next) {
  try {
    const id = Number(req.params.id_campanha);
    const destino = `/admin/campanhas/${id}`;
    const r = await arrecadacaoService.iniciar(id, req.body.meta, req.session.usuario.id_usuario);
    if (!r.ok) {
      req.session.flash = { erro: MSG[r.motivo] || 'Não foi possível começar a campanha.' };
      return res.redirect(destino);
    }
    const c = await campanhaService.buscarCampanhaPorId(id);
    await registrarLog({
      idUsuario: req.session.usuario.id_usuario, acao: 'ARRECADACAO_INICIADA',
      descricao: `${c.nome}: ${plural(r.meta, 'cesta', 'cestas')} em ${plural(r.equipes.length, 'equipe', 'equipes')}`,
      entidade: 'campanha', idReferencia: id, ip: req.ip,
    });
    req.session.flash = { sucesso: `Arrecadação começou: ${plural(r.equipes.length, 'equipe', 'equipes')} e meta de ${plural(r.meta, 'cesta', 'cestas')}. Todo mundo foi avisado.` };
    res.redirect(destino);
  } catch (err) { next(err); }
}

// HTML pronto do placar, das estatísticas e de uma linha de lançamento (o JS troca na tela)
async function blocos(placar, doacao) {
  const out = {
    placar: await render.partial('arrecPlacar', { equipes: placar.equipes }),
    stats: await render.partial('arrecStats', { placar }),
  };
  if (doacao) out.doacao = await render.partial('arrecDoacao', { ...doacao, aberta: true, csrfToken: null });
  return out;
}

async function postLancar(req, res, next) {
  try {
    const id = Number(req.params.id_campanha);
    const destino = `/admin/campanhas/${id}`;
    const me = req.session.usuario;
    const r = await arrecadacaoService.lancar(id, req.body, me.id_usuario);
    if (!r.ok) return responder(req, res, { ok: false, erro: MSG[r.motivo] || 'Não foi possível lançar.', destino });
    const eq = r.equipe;
    await registrarLog({
      idUsuario: me.id_usuario, acao: 'CESTAS_LANCADAS',
      descricao: `+${plural(r.doacao.cestas, 'cesta', 'cestas')} para ${eq.info.sigla} (${eq.cestas}/${eq.meta})`,
      entidade: 'campanha', idReferencia: id, ip: req.ip,
    });
    const doacao = { ...r.doacao, info: eq.info, registrado_nome: me.nome };
    const msg = `${plural(r.doacao.cestas, 'cesta', 'cestas')} para ${eq.info.sigla}${eq.bateu ? ': meta batida' : ''}`;
    responder(req, res, { msg, flash: msg + '.', destino, dados: { html: await blocos(r.placar, doacao) } });
  } catch (err) { next(err); }
}

async function postDesfazer(req, res, next) {
  try {
    const id = Number(req.params.id_campanha);
    const destino = `/admin/campanhas/${id}`;
    const r = await arrecadacaoService.desfazer(id, req.params.id_doacao);
    if (!r.ok) return responder(req, res, { ok: false, erro: MSG[r.motivo] || 'Não foi possível desfazer.', destino });
    await registrarLog({
      idUsuario: req.session.usuario.id_usuario, acao: 'CESTAS_DESFEITAS',
      descricao: `-${plural(r.doacao.cestas, 'cesta', 'cestas')} de ${r.doacao.setor}`,
      entidade: 'campanha', idReferencia: id, ip: req.ip,
    });
    responder(req, res, { msg: 'Lançamento desfeito', flash: 'Lançamento desfeito.', destino, dados: { id_doacao: r.doacao.id_doacao, html: await blocos(r.placar) } });
  } catch (err) { next(err); }
}

// Placar da campanha em andamento, com a equipe de quem pede marcada (painel, feed e admin ao vivo)
async function getPlacar(req, res, next) {
  try {
    const c = await campanhaService.buscarCampanhaAtiva();
    if (!c || c.tipo !== 'ARRECADACAO') return res.json({ ok: false });
    const p = await arrecadacaoService.placar(c.id_campanha);
    const u = await usuarioModel.buscarPorId(req.session.usuario.id_usuario);
    const minhaSetor = u && u.setor;
    const minha = minhaSetor ? p.equipes.find((e) => e.setor === minhaSetor) || null : null;
    res.json({
      ok: true,
      html: await render.partial('arrecPlacar', { equipes: p.equipes, minhaSetor, compacto: req.query.compacto === '1' }),
      stats: await render.partial('arrecStats', { placar: p }),
      cestas: p.cestas, meta: p.meta, pct: p.pct,
      minha: minha ? { cestas: minha.cestas, meta: minha.meta, pct: minha.pct, barra: minha.barra, posicao: minha.posicao, total: p.equipes.length } : null,
    });
  } catch (err) { next(err); }
}

module.exports = { renderDetalhe, getPrevia, postIniciar, postLancar, postDesfazer, getPlacar };
