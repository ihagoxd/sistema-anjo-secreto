'use strict';

const campanhaService = require('../services/campanha.service');
const sorteioService = require('../services/sorteio.service');
const preferenciaService = require('../services/preferencia.service');
const mensagemService = require('../services/mensagem.service');
const temaService = require('../services/tema.service');
const usuarioModel = require('../models/usuario.model');
const { montarGostos } = require('../config/gostos');
const { apagarUpload } = require('../config/upload');
const arrecadacaoService = require('../services/arrecadacao.service');
const { ITENS: ITENS_CESTA, NATAL: NATAL_CESTA, REGRAS: REGRAS_ARRECADACAO } = require('../config/arrecadacao');

function ehParticipante(req) {
  return req.session.usuario.tipo_usuario === 'PARTICIPANTE';
}

// Painel: campanha + protegido + não lidas + (modal de 1º acesso).
const ehFetch = (req) => (req.get('x-requested-with') || '') === 'fetch';

async function getDashboard(req, res, next) {
  try {
    const idUsuario = req.session.usuario.id_usuario;
    const campanhaAtiva = await campanhaService.buscarCampanhaAtiva();
    // Arrecadação de cestas em andamento: o painel mostra a equipe, as doações e o botão de registrar
    const arr = campanhaAtiva && campanhaAtiva.tipo === 'ARRECADACAO'
      ? Object.assign(await arrecadacaoService.painelDe(campanhaAtiva, idUsuario), { itens: ITENS_CESTA, natal: NATAL_CESTA, regras: REGRAS_ARRECADACAO })
      : null;
    // Quem eu tirou + o que a pessoa gosta, já no painel (sem abrir outra página)
    const dadosProt = campanhaAtiva
      ? await preferenciaService.buscarPreferenciasDoProtegido(campanhaAtiva.id_campanha, idUsuario)
      : null;
    const protegido = dadosProt && dadosProt.protegido ? dadosProt.protegido : null;
    // Rodada do Anjo sem protegido porque a filial da pessoa ainda não tem gente para sortear (cada filial
    // sorteia entre si, a partir de 3): o painel explica e chama para acompanhar o Anjo pelo feed
    let filialSemSorteio = null;
    if (campanhaAtiva && !arr && !protegido && ehParticipante(req)) {
      const filiais = require('../config/filiais');
      const eu = await usuarioModel.buscarPorId(idUsuario);
      const info = filiais.porChave(eu && eu.filial);
      const n = info ? ((await usuarioModel.contarAptosPorFilial())[info.chave] || 0) : 0;
      if (info && n < filiais.MIN_SORTEIO) filialSemSorteio = { ...info, n, falta: filiais.MIN_SORTEIO - n, min: filiais.MIN_SORTEIO };
    }
    const gostosTema = protegido ? await temaService.gostosDe(protegido.id_usuario, res.locals.tema) : [];
    const minhas = await preferenciaService.buscarPreferenciasPorUsuario(idUsuario);
    const camposGostos = require('../config/gostos').CAMPOS;
    const prefsPreenchidas = minhas ? camposGostos.filter((k) => minhas[k.campo] && String(minhas[k.campo]).trim()).length : 0;
    const hoje = new Date();
    const fimDoMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
    const diasRestantes = Math.max(0, fimDoMes.getDate() - hoje.getDate());
    const primeiro = (n) => String(n || '').trim().split(/\s+/)[0] || '';
    const naoLidas = (campanhaAtiva && protegido)
      ? await mensagemService.contarNaoLidas(campanhaAtiva.id_campanha, idUsuario)
      : 0;

    // Modal de perfil: participante que ainda não completou o perfil.
    const mostrarModalPerfil = ehParticipante(req) && !req.session.usuario.perfil_completo;
    let bio = null;
    let dataNascimento = null;
    if (mostrarModalPerfil) {
      const u = await usuarioModel.buscarPorId(idUsuario);
      bio = u ? u.bio : null;
      dataNascimento = u ? u.data_nascimento : null;
    }

    res.render('participante/dashboard', {
      titulo: 'Meu painel',
      pagina: 'painel',
      campanhaAtiva,
      arr,
      protegido,
      filialSemSorteio,
      gostos: protegido ? montarGostos(dadosProt.preferencias) : [],
      fotos: protegido ? dadosProt.fotos : [],
      gostosTema,
      diasRestantes,
      primeiroNome: primeiro(req.session.usuario.nome),
      primeiroNomeProtegido: protegido ? primeiro(protegido.nome) : '',
      prefsPreenchidas,
      prefsTotal: camposGostos.length,
      prefsPct: Math.round(prefsPreenchidas / camposGostos.length * 100),
      temPreferencias: !!minhas,
      naoLidas,
      mostrarModalPerfil,
      prefs: minhas || {},
      bio,
      dataNascimento,
      maxData: new Date().toISOString().slice(0, 10),
      maxFotos: preferenciaService.MAX_FOTOS,
    });
  } catch (err) {
    next(err);
  }
}

async function getProtegido(req, res, next) {
  try {
    // Tudo sobre quem você tirou fica no painel agora (uma tela só)
    if (!req.query.pagina) return res.redirect('/participante#gostos');
    const campanhaAtiva = await campanhaService.buscarCampanhaAtiva();
    if (!campanhaAtiva) {
      req.session.flash = { erro: 'Nenhuma campanha em andamento no momento.' };
      return res.redirect('/participante');
    }
    const dados = await preferenciaService.buscarPreferenciasDoProtegido(
      campanhaAtiva.id_campanha,
      req.session.usuario.id_usuario
    );
    if (!dados) {
      req.session.flash = { erro: 'Você não está participando desta campanha.' };
      return res.redirect('/participante');
    }
    // Tema com aba extra (Mês das Crianças): o que o protegido quer ganhar
    const gostosTema = await temaService.gostosDe(dados.protegido.id_usuario, res.locals.tema);
    res.render('participante/protegido', {
      titulo: 'Meu protegido',
      campanhaAtiva,
      protegido: dados.protegido,
      gostos: montarGostos(dados.preferencias),
      fotos: dados.fotos,
      gostosTema,
    });
  } catch (err) {
    next(err);
  }
}

// Aba extra de preferências do tema ativo (ex.: Mês das Crianças → presentes).
async function getPreferenciasTema(req, res, next) {
  try {
    const tema = res.locals.tema;
    if (!tema || !tema.temPrefs) {
      req.session.flash = { erro: 'O tema atual não tem preferências extras.' };
      return res.redirect('/participante/preferencias');
    }
    const dados = await temaService.buscarDados(req.session.usuario.id_usuario, tema);
    res.render('participante/preferenciasTema', {
      titulo: tema.prefs.titulo,
      pagina: 'prefs prefs-tema',
      dados,
    });
  } catch (err) {
    next(err);
  }
}

async function postPreferenciasTema(req, res, next) {
  try {
    const tema = await temaService.ativo();
    if (!tema.temPrefs) {
      req.session.flash = { erro: 'O tema atual não tem preferências extras.' };
      return res.redirect('/participante/preferencias');
    }
    const r = await temaService.salvarDados(req.session.usuario.id_usuario, tema, req.body);
    if (ehFetch(req)) return res.json({ ok: true, msg: r.vazio ? 'Lista limpa' : 'Lista salva', festejar: !r.vazio });
    req.session.flash = {
      sucesso: r.vazio
        ? 'Lista limpa. Quando quiser, conte o que gostaria de ganhar.'
        : 'Salvo! Seu anjo vai adorar saber o que te faz feliz.',
    };
    res.redirect('/participante/preferencias/tema');
  } catch (err) {
    next(err);
  }
}

// Editor de perfil (página completa).
async function getPreferencias(req, res, next) {
  try {
    const idUsuario = req.session.usuario.id_usuario;
    const [prefs, fotos, u] = await Promise.all([
      preferenciaService.buscarPreferenciasPorUsuario(idUsuario),
      preferenciaService.listarFotos(idUsuario),
      usuarioModel.buscarPorId(idUsuario),
    ]);
    res.render('participante/preferencias', {
      titulo: 'Preferências do Anjo',
      pagina: 'prefs',
      prefs: prefs || {},
      fotos,
      fotoPerfil: req.session.usuario.foto_perfil,
      bio: u ? u.bio : null,
      dataNascimento: u ? u.data_nascimento : null,
      maxData: new Date().toISOString().slice(0, 10),
      maxFotos: preferenciaService.MAX_FOTOS,
    });
  } catch (err) {
    next(err);
  }
}

// Salva o perfil (multipart): foto de perfil + preferências + galeria.
async function postPerfil(req, res, next) {
  try {
    const idUsuario = req.session.usuario.id_usuario;
    const tem = (k) => Object.prototype.hasOwnProperty.call(req.body, k);

    // Só fotos de ideias (a tela de preferências sobe cada foto na hora)
    if (req.body.so_fotos === '1') {
      const caminhos = (req.files && req.files.fotos) ? req.files.fotos.map((f) => '/uploads/' + f.filename) : [];
      const r = await preferenciaService.adicionarFotos(idUsuario, caminhos);
      return res.json({ ok: true, fotos: r.fotos || [], ignoradas: r.ignoradas, max: preferenciaService.MAX_FOTOS });
    }

    await preferenciaService.salvarPreferencias(idUsuario, req.body);

    // Bio e aniversário só quando vierem no formulário (a tela de preferências não tem mais esses
    // campos; o modal de primeiro acesso do painel tem)
    if (tem('bio')) {
      const bio = String(req.body.bio || '').trim().slice(0, 200) || null;
      await usuarioModel.atualizarBio(idUsuario, bio);
    }
    if (tem('data_nascimento')) {
      // Data de nascimento (YYYY-MM-DD válido e não futuro) ou limpar.
      const dn = String(req.body.data_nascimento || '').trim();
      let nascimento = null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(dn)) {
        const d = new Date(dn);
        if (!Number.isNaN(d.getTime()) && d <= new Date()) nascimento = dn;
      }
      await usuarioModel.atualizarNascimento(idUsuario, nascimento);
    }

    const fp = req.files && req.files.foto_perfil && req.files.foto_perfil[0];
    if (fp) {
      const caminho = '/uploads/' + fp.filename;
      const atual = await usuarioModel.buscarPorId(idUsuario);
      if (atual && atual.foto_perfil) apagarUpload(atual.foto_perfil);
      await usuarioModel.atualizarFoto(idUsuario, caminho);
      req.session.usuario.foto_perfil = caminho;
    }

    const galeria = (req.files && req.files.fotos) ? req.files.fotos.map((f) => '/uploads/' + f.filename) : [];
    const r = await preferenciaService.adicionarFotos(idUsuario, galeria);

    const primeiraVez = !req.session.usuario.perfil_completo;
    await usuarioModel.marcarPerfilCompleto(idUsuario);
    req.session.usuario.perfil_completo = true;

    let msg = 'Perfil atualizado! Seu anjo vai adorar.';
    if (r.ignoradas > 0) msg += ` (${r.ignoradas} foto(s) não couberam no limite de ${preferenciaService.MAX_FOTOS}.)`;
    // Primeira vez que completa o perfil: vai para o feed, onde o tutorial passo a passo
    // começa sozinho (só para quem ainda não viu).
    if (primeiraVez && !req.session.usuario.tutorial_visto) {
      req.session.flash = { sucesso: 'Perfil salvo! Agora um tour rapidinho pelo app.' };
      if (ehFetch(req)) return res.json({ ok: true, redirect: '/feed' });
      return res.redirect('/feed');
    }
    if (ehFetch(req)) return res.json({ ok: true, msg: 'Preferências salvas' });
    req.session.flash = { sucesso: msg };
    res.redirect('/participante/preferencias');
  } catch (err) {
    next(err);
  }
}

async function postRemoverFotoPerfil(req, res, next) {
  try {
    const idUsuario = req.session.usuario.id_usuario;
    const atual = await usuarioModel.buscarPorId(idUsuario);
    if (atual && atual.foto_perfil) apagarUpload(atual.foto_perfil);
    await usuarioModel.atualizarFoto(idUsuario, null);
    req.session.usuario.foto_perfil = null;
    req.session.flash = { sucesso: 'Foto de perfil removida.' };
    res.redirect('/participante/preferencias');
  } catch (err) {
    next(err);
  }
}

async function postRemoverFoto(req, res, next) {
  try {
    const r = await preferenciaService.removerFoto(req.params.id_foto, req.session.usuario.id_usuario);
    if (ehFetch(req)) return res.status(r.ok ? 200 : 404).json({ ok: !!r.ok });
    req.session.flash = { sucesso: 'Foto removida.' };
    res.redirect('/participante/preferencias');
  } catch (err) {
    next(err);
  }
}

async function postLegendaFoto(req, res, next) {
  try {
    await preferenciaService.salvarLegenda(req.params.id_foto, req.session.usuario.id_usuario, req.body.legenda);
    if (ehFetch(req)) return res.json({ ok: true });
    req.session.flash = { sucesso: 'Legenda salva.' };
    res.redirect('/participante/preferencias');
  } catch (err) {
    next(err);
  }
}

// Roleta do sorteio vista (fechou, X, Esc, clicou fora ou foi ver os gostos): não aparece mais. AJAX → JSON.
async function postRoletaVista(req, res, next) {
  try {
    const campanha = await campanhaService.buscarCampanhaAtiva();
    if (campanha) await sorteioService.marcarRoletaVista(campanha.id_campanha, req.session.usuario.id_usuario);
    if (ehFetch(req)) return res.json({ ok: true });
    res.redirect('/feed');
  } catch (err) {
    next(err);
  }
}

// Tutorial concluído (ou pulado): não aparece mais sozinho. AJAX → JSON.
async function postTutorialVisto(req, res, next) {
  try {
    await usuarioModel.marcarTutorialVisto(req.session.usuario.id_usuario);
    req.session.usuario.tutorial_visto = true;
    if ((req.get('x-requested-with') || '') === 'fetch') return res.json({ ok: true });
    res.redirect('/feed');
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDashboard, getProtegido, getPreferencias, getPreferenciasTema, postPreferenciasTema,
  postPerfil, postRemoverFotoPerfil, postRemoverFoto, postLegendaFoto, postTutorialVisto, postRoletaVista,
};
