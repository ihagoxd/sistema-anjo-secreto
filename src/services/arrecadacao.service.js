'use strict';

/**
 * Campanha de arrecadação de cestas básicas (tipo ARRECADACAO): ninguém tira ninguém, cada setor é uma
 * equipe e todo mundo arrecada junto. No início a meta do escritório é dividida pelo tamanho de cada
 * equipe (config/arrecadacao.js) e cada equipe ganha um grupo no Direct. O admin lança as cestas que
 * chegam; o placar é pela % da meta de cada equipe.
 */
const arrecadacaoModel = require('../models/arrecadacao.model');
const campanhaModel = require('../models/campanha.model');
const grupoModel = require('../models/grupo.model');
const usuarioModel = require('../models/usuario.model');
const conversaService = require('./conversa.service');
const notificacaoService = require('./notificacao.service');
const tempoReal = require('./tempoReal.service');
const { SETORES, porChave, chaveValida } = require('../config/setores');
const conta = require('../config/arrecadacao');

const META_MAX = 5000;
const CESTAS_MAX = 500;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Equipes como estão agora (antes de começar): pessoas por setor e a meta de cada um para a meta dada
async function previa(metaTotal) {
  const mapa = await arrecadacaoModel.membrosPorSetor();
  const base = SETORES.map((s) => ({ setor: s.chave, membros: (mapa.get(s.chave) || []).length }));
  const pessoas = base.reduce((s, e) => s + e.membros, 0);
  const comGente = base.filter((e) => e.membros > 0).length;
  const sugerida = conta.metaSugerida(pessoas, comGente);
  const pedida = Math.floor(Number(metaTotal)) || sugerida;
  const equipes = conta.dividirMeta(pedida, base).map((e) => ({ ...e, info: porChave(e.setor) }));
  return {
    pessoas,
    semSetor: await arrecadacaoModel.contarSemSetor(),
    sugerida,
    meta: equipes.reduce((s, e) => s + e.meta, 0),
    equipes,
    vazias: base.filter((e) => !e.membros).map((e) => porChave(e.setor)),
    ids: mapa,
  };
}

function boasVindas(info, meta, membros) {
  return `Esta é a equipe ${info.nome} na arrecadação de cestas básicas. `
    + `Vocês são ${plural(membros, 'pessoa', 'pessoas')} e a meta é de ${plural(meta, 'cesta', 'cestas')}. `
    + 'Combinem aqui quem traz o quê e entreguem na administração: cada entrega entra no placar.';
}

/**
 * Começa a campanha: congela equipes e metas, cria os grupos e avisa todo mundo.
 * motivos: NAO_ENCONTRADA, TIPO, NAO_RASCUNHO, JA_ATIVA, META, POUCAS_EQUIPES
 */
async function iniciar(idCampanha, metaTotal, idAdmin) {
  const c = await campanhaModel.buscarPorId(idCampanha);
  if (!c) return { ok: false, motivo: 'NAO_ENCONTRADA' };
  if (c.tipo !== 'ARRECADACAO') return { ok: false, motivo: 'TIPO' };
  if (c.status !== 'RASCUNHO') return { ok: false, motivo: 'NAO_RASCUNHO' };
  if (await campanhaModel.buscarAtiva()) return { ok: false, motivo: 'JA_ATIVA' };
  const meta = Math.floor(Number(metaTotal));
  if (!(meta >= 1 && meta <= META_MAX)) return { ok: false, motivo: 'META' };

  const p = await previa(meta);
  if (p.equipes.length < 2) return { ok: false, motivo: 'POUCAS_EQUIPES' };
  const equipes = p.equipes.map((e) => ({
    setor: e.setor,
    membros: e.membros,
    meta: e.meta,
    ids: p.ids.get(e.setor) || [],
    nomeGrupo: `Equipe ${e.info.sigla} · Cestas básicas`,
    boasVindas: boasVindas(e.info, e.meta, e.membros),
  }));
  try {
    await arrecadacaoModel.iniciar(idCampanha, p.meta, equipes, idAdmin);
  } catch (err) {
    if (err.motivo) return { ok: false, motivo: err.motivo };
    if (err.code === '23505') return { ok: false, motivo: 'JA_ATIVA' }; // índice único de EM_ANDAMENTO
    throw err;
  }

  // Avisos: notificação para cada participante de equipe e o grupo novo aparece ao vivo no Direct
  for (const e of equipes) {
    const idGrupo = await arrecadacaoModel.grupoDaEquipe(idCampanha, e.setor);
    for (const id of e.ids) {
      await notificacaoService.notificarCampanha(id, { link: '/participante', detalhe: 'inicio' });
      if (idGrupo) tempoReal.publicar(id, 'grupo', { acao: 'novo', id_grupo: idGrupo, nome: e.nomeGrupo });
    }
  }
  return { ok: true, meta: p.meta, equipes, semSetor: p.semSetor };
}

// Placar da campanha (equipes ordenadas pela % da meta) e o total geral
async function placar(idCampanha) {
  const linhas = await arrecadacaoModel.listarEquipes(idCampanha);
  const equipes = conta.montarPlacar(linhas).map((e) => ({ ...e, info: porChave(e.setor), barra: Math.min(e.pct, 100) }));
  const cestas = equipes.reduce((s, e) => s + e.cestas, 0);
  const meta = equipes.reduce((s, e) => s + e.meta, 0);
  return { equipes, cestas, meta, pct: meta ? Math.round((cestas / meta) * 100) : 0 };
}

// Mensagem "de sistema" no grupo da equipe, ao vivo para quem está com a conversa aberta
async function avisarEquipe(idGrupo, texto) {
  if (!idGrupo) return;
  const grupo = await grupoModel.buscar(idGrupo);
  if (!grupo) return;
  const m = await grupoModel.inserirMensagem({ idGrupo, idRemetente: null, texto, sistema: true });
  const html = await conversaService.bolhaGrupo(m.id_mensagem, 0, { tipo: 'g', escopo: 'g', titulo: grupo.nome, rotuloResposta: grupo.nome, grupo: true });
  const membros = await grupoModel.idsMembros(idGrupo);
  membros.forEach((id) => tempoReal.publicar(id, 'dm', { canal: 'g', grupo: idGrupo, id_mensagem: m.id_mensagem, html, previa: texto, sistema: true }));
}

// Placar ao vivo para todas as abas abertas (painel, feed e admin)
async function publicarPlacar(idCampanha) {
  const p = await placar(idCampanha);
  tempoReal.publicarTodos('placar', {
    campanha: idCampanha,
    cestas: p.cestas, meta: p.meta, pct: p.pct,
    equipes: p.equipes.map((e) => ({ setor: e.setor, cestas: e.cestas, meta: e.meta, pct: e.pct, posicao: e.posicao })),
  });
  return p;
}

async function campanhaAberta(idCampanha) {
  const c = await campanhaModel.buscarPorId(idCampanha);
  if (!c) return { erro: 'NAO_ENCONTRADA' };
  if (c.tipo !== 'ARRECADACAO') return { erro: 'TIPO' };
  if (c.status !== 'EM_ANDAMENTO') return { erro: 'NAO_ANDAMENTO' };
  return { campanha: c };
}

/**
 * Admin lança cestas entregues por uma equipe.
 * motivos: NAO_ENCONTRADA, TIPO, NAO_ANDAMENTO, SETOR, CESTAS
 */
async function lancar(idCampanha, { setor, cestas, observacao }, idAdmin) {
  const { erro } = await campanhaAberta(idCampanha);
  if (erro) return { ok: false, motivo: erro };
  const chave = chaveValida(setor);
  const equipe = chave ? await arrecadacaoModel.buscarEquipe(idCampanha, chave) : null;
  if (!equipe) return { ok: false, motivo: 'SETOR' };
  const n = Number(cestas);
  if (!Number.isInteger(n) || n < 1 || n > CESTAS_MAX) return { ok: false, motivo: 'CESTAS' };
  const obs = String(observacao || '').trim().replace(/\s+/g, ' ').slice(0, 160) || null;

  const doacao = await arrecadacaoModel.inserirDoacao({ idCampanha, setor: chave, cestas: n, observacao: obs, registradoPor: idAdmin });
  const p = await publicarPlacar(idCampanha);
  const eq = p.equipes.find((e) => e.setor === chave);
  const bateuAgora = eq.bateu && eq.cestas - n < eq.meta;
  const texto = bateuAgora
    ? `Meta batida! Mais ${plural(n, 'cesta entregue', 'cestas entregues')}: a equipe chegou a ${eq.cestas} de ${eq.meta} (${eq.pct}%).`
    : `Mais ${plural(n, 'cesta entregue', 'cestas entregues')}: a equipe está com ${eq.cestas} de ${eq.meta} (${eq.pct}% da meta).`;
  await avisarEquipe(equipe.id_grupo, texto);
  const ids = equipe.id_grupo ? await grupoModel.idsMembros(equipe.id_grupo) : [];
  for (const id of ids) {
    await notificacaoService.notificarCampanha(id, { link: '/participante', detalhe: `+${n}|${eq.pct}` });
  }
  return { ok: true, doacao, placar: p, equipe: eq };
}

// Desfaz um lançamento (engano do admin): some do placar e a equipe fica sabendo
async function desfazer(idCampanha, idDoacao) {
  const { erro } = await campanhaAberta(idCampanha);
  if (erro) return { ok: false, motivo: erro };
  const d = await arrecadacaoModel.removerDoacao(idCampanha, Number(idDoacao));
  if (!d) return { ok: false, motivo: 'DOACAO' };
  const p = await publicarPlacar(idCampanha);
  const eq = p.equipes.find((e) => e.setor === d.setor);
  const equipe = await arrecadacaoModel.buscarEquipe(idCampanha, d.setor);
  if (equipe && eq) {
    await avisarEquipe(equipe.id_grupo, `Um lançamento de ${plural(d.cestas, 'cesta', 'cestas')} foi corrigido: a equipe está com ${eq.cestas} de ${eq.meta} (${eq.pct}% da meta).`);
  }
  return { ok: true, doacao: d, placar: p };
}

async function doacoes(idCampanha, limite) {
  const rows = await arrecadacaoModel.listarDoacoes(idCampanha, limite);
  return rows.map((d) => ({ ...d, info: porChave(d.setor) }));
}

/**
 * Pessoa trocou de setor no meio da campanha: sai do grupo da equipe antiga e entra no da nova (as metas
 * ficam como foram calculadas no início). Não faz nada sem campanha de arrecadação em andamento.
 */
async function sincronizarSetor(idUsuario, anterior, novo) {
  if ((anterior || null) === (novo || null)) return;
  const c = await campanhaModel.buscarAtiva();
  if (!c || c.tipo !== 'ARRECADACAO') return;
  const u = await usuarioModel.buscarPorId(idUsuario);
  const primeiro = u ? String(u.nome).trim().split(/\s+/)[0] : 'Alguém';
  if (anterior) {
    const g = await arrecadacaoModel.grupoDaEquipe(c.id_campanha, anterior);
    if (g && await grupoModel.remover(g, idUsuario)) {
      tempoReal.publicar(idUsuario, 'grupo', { acao: 'saiu', id_grupo: g });
      await avisarEquipe(g, `${primeiro} mudou de setor e saiu da equipe`);
    }
  }
  if (novo) {
    const g = await arrecadacaoModel.grupoDaEquipe(c.id_campanha, novo);
    if (g) {
      const entrou = await grupoModel.adicionar(g, [idUsuario]);
      if (entrou.length) {
        const grupo = await grupoModel.buscar(g);
        tempoReal.publicar(idUsuario, 'grupo', { acao: 'novo', id_grupo: g, nome: grupo.nome });
        await avisarEquipe(g, `${primeiro} entrou na equipe`);
      }
    }
  }
}

// O que o participante vê no painel: a equipe dele (se tem), o placar e a cesta
async function painelDe(idCampanha, idUsuario) {
  const p = await placar(idCampanha);
  const u = await usuarioModel.buscarPorId(idUsuario);
  const minha = u && u.setor ? p.equipes.find((e) => e.setor === u.setor) || null : null;
  return { ...p, minha, total: p.equipes.length };
}

// Trava as mudanças nos grupos de equipe enquanto a campanha está aberta (sair, renomear, remover, adicionar)
async function grupoTravado(idGrupo) {
  const g = await arrecadacaoModel.campanhaDoGrupo(Number(idGrupo));
  return !!(g && g.status !== 'ENCERRADA');
}

module.exports = {
  META_MAX, CESTAS_MAX,
  previa, iniciar, placar, lancar, desfazer, doacoes, sincronizarSetor, painelDe, grupoTravado,
};
