'use strict';

const campanhaService = require('../services/campanha.service');
const participanteService = require('../services/participante.service');
const usuarioModel = require('../models/usuario.model');
const { registrarLog } = require('../services/log.service');
const temaService = require('../services/tema.service');
const notificacaoService = require('../services/notificacao.service');
const avisoModel = require('../models/aviso.model');
const { porChave: temaPorChave } = require('../config/temas');
const { responder } = require('../utils/responder');
const arrecadacaoCtrl = require('./arrecadacao.controller');
const { DESCRICAO_PADRAO, prazoPadrao, prazoInfo } = require('../config/arrecadacao');

// O tema escolhido para a campanha passa a valer para todo mundo (igual a Admin → Tema da rede).
async function ativarTemaDaCampanha(req, chave, avisar) {
  const me = req.session.usuario;
  const r = await temaService.definir(String(chave || 'padrao'), me.nome);
  if (!r.ok || !r.mudou) return { mudou: false, tema: r.ok ? r.tema : null };
  await registrarLog({
    idUsuario: me.id_usuario, acao: 'TEMA_ALTERADO',
    descricao: `${r.anterior.nome} → ${r.tema.nome} (pela campanha)`,
    entidade: 'tema', ip: req.ip,
  });
  if (avisar) {
    const ids = await avisoModel.idsDestinatarios(me.id_usuario);
    await notificacaoService.notificarTema(ids, r.tema);
  }
  return { mudou: true, tema: r.tema };
}

const MSG = {
  NOME: 'Dê um nome à campanha (mínimo 2 caracteres).',
  NAO_ENCONTRADA: 'Campanha não encontrada.',
  EM_ANDAMENTO: 'A campanha está em andamento — encerre antes de apagar.',
  ENCERRADA: 'Campanha encerrada não pode ser editada.',
  JA_ENCERRADA: 'Esta campanha já está encerrada.',
};

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

// Sugestão do nome da campanha do mês (a brincadeira é mensal).
function sugestaoNome(tipo) {
  const d = new Date();
  const mes = MESES[d.getMonth()];
  const quando = `${mes.charAt(0).toUpperCase() + mes.slice(1)} de ${d.getFullYear()}`;
  return tipo === 'ARRECADACAO' ? `Arrecadação de Cestas Básicas · ${quando}` : `Anjo Secreto · ${quando}`;
}

function flash(req, tipo, msg) {
  req.session.flash = { [tipo]: msg };
}

async function getLista(req, res, next) {
  try {
    const campanhas = await campanhaService.listarCampanhas();
    // Campanha "em aberto" (rascunho ou em andamento): o botão de criar dá lugar ao atalho dela.
    const aberta = campanhas.find((c) => c.status !== 'ENCERRADA') || null;
    const temas = await temaService.listarParaAdmin();
    // Arrecadação: antes de criar, o admin confere quantas pessoas tem em cada setor (e quem fica sem) e
    // vai editar os setores; volta com ?tipo=ARRECADACAO e a escolha continua marcada
    const arrSel = req.query.tipo === 'ARRECADACAO';
    const previaArr = aberta ? null : await require('../services/arrecadacao.service').previa();
    const prazoArr = prazoPadrao();
    res.render('admin/campanhas', {
      arrSel, previaArr, prazoArr, prazoArrInfo: prazoInfo(prazoArr),
      titulo: 'Campanhas', campanhas, aberta, temas,
      sugestao: sugestaoNome('ANJO'), sugestaoArrec: sugestaoNome('ARRECADACAO'),
    });
  } catch (err) {
    next(err);
  }
}

async function postCriar(req, res, next) {
  try {
    // Um clique: sem nome no corpo, a campanha nasce configurada com o nome do mês.
    // Arrecadação: nasce com o texto da campanha (o admin muda nos dados da campanha)
    const tipo = req.body.tipo === 'ARRECADACAO' ? 'ARRECADACAO' : 'ANJO';
    const arrec = tipo === 'ARRECADACAO';
    const r = await campanhaService.criarCampanha({
      nome: req.body.nome || sugestaoNome(tipo),
      descricao: req.body.descricao || (arrec ? DESCRICAO_PADRAO : null),
      tema: req.body.tema,
      tipo,
      prazo: req.body.prazo,
    });
    if (!r.ok) {
      if (r.motivo === 'JA_EXISTE') {
        flash(req, 'erro', `A campanha "${r.campanha.nome}" ainda está em aberto — encerre-a antes de criar a próxima.`);
        return res.redirect(`/admin/campanhas/${r.campanha.id_campanha}`);
      }
      flash(req, 'erro', MSG[r.motivo] || 'Não foi possível criar a campanha.');
      return res.redirect('/admin/campanhas');
    }
    await registrarLog({ idUsuario: req.session.usuario.id_usuario, acao: 'CAMPANHA_CRIADA', descricao: r.campanha.nome, entidade: 'campanha', idReferencia: r.campanha.id_campanha, ip: req.ip });
    // Tema escolhido para a rodada entra em vigor agora (se for diferente do atual)
    const t = await ativarTemaDaCampanha(req, r.campanha.tema, req.body.avisar === '1');
    flash(req, 'sucesso', `Campanha "${r.campanha.nome}" criada${t.mudou ? ` com o tema ${t.tema.nome} ativado para todo mundo` : ''}.`);
    res.redirect(`/admin/campanhas/${r.campanha.id_campanha}`);
  } catch (err) {
    next(err);
  }
}

async function getDetalhe(req, res, next) {
  try {
    const campanha = await campanhaService.buscarCampanhaPorId(req.params.id_campanha);
    if (!campanha) {
      flash(req, 'erro', MSG.NAO_ENCONTRADA);
      return res.redirect('/admin/campanhas');
    }
    if (campanha.tipo === 'ARRECADACAO') return arrecadacaoCtrl.renderDetalhe(req, res, campanha);
    const [participantes, totalAptos, mensagens, aptosPorFilial] = await Promise.all([
      participanteService.listarPorCampanha(campanha.id_campanha),
      usuarioModel.contarParticipantesAptos(),
      participanteService.resumoMensagens(campanha.id_campanha),
      usuarioModel.contarAptosPorFilial(),
    ]);
    const ativos = participantes.filter((p) => p.ativo && p.usuario_ativo);
    // Rodada em andamento: quem ainda não mandou nenhuma mensagem para o protegido vem primeiro, marcado,
    // para o admin saber quem lembrar (o sort é estável: o resto mantém a ordem de antes)
    if (campanha.status === 'EM_ANDAMENTO') {
      participantes.forEach((p) => { p.naoEscreveu = !!(p.tem_par && p.ativo && p.usuario_ativo && Number(p.msgs_enviadas) === 0); });
      participantes.sort((a, b) => (b.naoEscreveu ? 1 : 0) - (a.naoEscreveu ? 1 : 0));
    }
    // Quem saiu/foi inativado DEPOIS do sorteio: o anjo dessa pessoa ficou sem protegido
    // até o sorteio ser refeito. Em rascunho não importa (o sorteio ainda vai acontecer).
    const inativosComPar = campanha.status === 'EM_ANDAMENTO'
      ? participantes.filter((p) => (!p.ativo || !p.usuario_ativo) && p.tem_par) : [];
    // Sorteio por filial: cada uma com 3+ pessoas sorteia entre si; as menores acompanham pelo feed.
    // Antes de sortear conta os aptos de hoje; depois, os participantes ativos da rodada (filial do sorteio).
    const filiaisCfg = require('../config/filiais');
    const porFilial = {};
    if (campanha.status === 'RASCUNHO') Object.assign(porFilial, aptosPorFilial);
    else ativos.forEach((p) => { porFilial[p.filial] = (porFilial[p.filial] || 0) + 1; });
    const filiaisSorteio = filiaisCfg.FILIAIS
      .map((f) => ({ ...f, n: porFilial[f.chave] || 0, sorteia: (porFilial[f.chave] || 0) >= filiaisCfg.MIN_SORTEIO }))
      .filter((f) => f.n > 0);
    // Quantos vão entrar no sorteio (só quem é de filial com gente suficiente)
    const totalNoSorteio = filiaisSorteio.filter((f) => f.sorteia).reduce((s, f) => s + f.n, 0);
    const soFeed = filiaisSorteio.filter((f) => !f.sorteia);
    // Card "revelado" do fluxo sem JS (guardado na sessão pelo POST de revelar pessoa).
    let revelacao = null;
    if (req.session.revelacao && Number(req.session.revelacao.id_campanha) === Number(campanha.id_campanha)) {
      revelacao = req.session.revelacao;
    }
    delete req.session.revelacao;
    campanha.temaInfo = temaPorChave(campanha.tema) || null;
    // Campanha antiga sem tema gravado: o select vem com o tema em uso hoje
    campanha.temaSel = campanha.tema || (await temaService.ativo()).chave;
    const temas = await temaService.listarParaAdmin();
    res.render('admin/campanha', {
      titulo: campanha.nome,
      pagina: 'adm-cp',
      campanha,
      temas,
      participantes,
      totalParticipantes: participantes.length,
      totalAtivos: ativos.length,
      totalNoSorteio,
      filiaisSorteio,
      soFeed,
      minSorteio: filiaisCfg.MIN_SORTEIO,
      inativosComPar,
      mensagens,
      revelacao,
      sorteada: campanha.status !== 'RASCUNHO',
      podeSortear: campanha.status === 'RASCUNHO' && totalNoSorteio > 0,
      faltam: Math.max(0, 3 - totalAptos),
    });
  } catch (err) {
    next(err);
  }
}

async function postEditar(req, res, next) {
  try {
    const r = await campanhaService.editarCampanha(req.params.id_campanha, { nome: req.body.nome, descricao: req.body.descricao, tema: req.body.tema, prazo: req.body.prazo });
    const destino = `/admin/campanhas/${req.params.id_campanha}`;
    if (!r.ok) return responder(req, res, { ok: false, erro: MSG[r.motivo] || 'Não foi possível salvar.', destino });
    await registrarLog({ idUsuario: req.session.usuario.id_usuario, acao: 'CAMPANHA_EDITADA', descricao: r.campanha.nome, entidade: 'campanha', idReferencia: r.campanha.id_campanha, ip: req.ip });
    const t = req.body.tema ? await ativarTemaDaCampanha(req, r.campanha.tema, true) : { mudou: false };
    // Tema novo muda o visual da rede inteira: a tela recarrega para já aparecer com ele.
    if (t.mudou) req.session.flash = { sucesso: `Campanha salva. Tema ${t.tema.nome} ativado para todo mundo.` };
    else if (r.prazoMudou) req.session.flash = { sucesso: 'Campanha salva. O novo prazo já aparece para todo mundo.' };
    responder(req, res, {
      msg: 'Campanha salva',
      flash: `Campanha atualizada${t.mudou ? `. Tema ${t.tema.nome} ativado para todo mundo` : ''}.`,
      destino,
      dados: { nome: r.campanha.nome, descricao: r.campanha.descricao || '', redirect: t.mudou || r.prazoMudou ? destino : undefined },
    });
  } catch (err) {
    next(err);
  }
}

async function postEncerrar(req, res, next) {
  try {
    const r = await campanhaService.encerrarCampanha(req.params.id_campanha);
    if (r.ok) {
      await registrarLog({ idUsuario: req.session.usuario.id_usuario, acao: 'CAMPANHA_ENCERRADA', descricao: r.campanha.nome, entidade: 'campanha', idReferencia: r.campanha.id_campanha, ip: req.ip });
      // O tema era "durante a campanha": ao encerrar, a rede volta ao padrão (sem notificar ninguém)
      let voltou = false;
      const ativo = await temaService.ativo();
      if (r.campanha.tema && r.campanha.tema !== 'padrao' && ativo.chave === r.campanha.tema) {
        const v = await temaService.definir('padrao', req.session.usuario.nome);
        if (v.ok && v.mudou) {
          voltou = true;
          await registrarLog({ idUsuario: req.session.usuario.id_usuario, acao: 'TEMA_ALTERADO', descricao: `${v.anterior.nome} → ${v.tema.nome} (campanha encerrada)`, entidade: 'tema', ip: req.ip });
        }
      }
      flash(req, 'sucesso', `Campanha "${r.campanha.nome}" encerrada.${voltou ? ' O tema da rede voltou ao padrão.' : ''}`);
    } else {
      flash(req, 'erro', MSG[r.motivo] || 'Não foi possível encerrar.');
    }
    res.redirect(`/admin/campanhas/${req.params.id_campanha}`);
  } catch (err) {
    next(err);
  }
}

async function postApagar(req, res, next) {
  try {
    const r = await campanhaService.apagarCampanha(req.params.id_campanha);
    if (!r.ok) return responder(req, res, { ok: false, erro: MSG[r.motivo] || 'Não foi possível apagar.', destino: '/admin/campanhas' });
    await registrarLog({ idUsuario: req.session.usuario.id_usuario, acao: 'CAMPANHA_APAGADA', descricao: r.campanha.nome, entidade: 'campanha', idReferencia: r.campanha.id_campanha, ip: req.ip });
    responder(req, res, { msg: 'Campanha apagada', flash: `Campanha "${r.campanha.nome}" apagada.`, destino: '/admin/campanhas' });
  } catch (err) {
    next(err);
  }
}

module.exports = { getLista, postCriar, getDetalhe, postEditar, postEncerrar, postApagar };
