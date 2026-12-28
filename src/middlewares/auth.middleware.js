'use strict';

/**
 * Middlewares de autenticação, autorização e contexto de view.
 */

// Disponibiliza o usuário logado e as mensagens flash para TODAS as views.
function contexto(req, res, next) {
  res.locals.usuario = req.session.usuario || null;
  res.locals.caminhoAtual = req.path;
  // Aba ativa na barra de baixo/menu: o MEU perfil (e as abas dele) acende o perfil; o perfil de
  // outra pessoa continua dentro do Início, como no Instagram
  const eu = req.session.usuario && req.session.usuario.usuario ? '/u/' + req.session.usuario.usuario.toLowerCase() : null;
  const p = String(req.path || '').toLowerCase();
  res.locals.noMeuPerfil = !!eu && (p === eu || p.indexOf(eu + '/') === 0);
  res.locals.abaInicio = p.indexOf('/feed') === 0 || (p.indexOf('/u/') === 0 && !res.locals.noMeuPerfil);
  if (req.session.flash) {
    res.locals.sucesso = req.session.flash.sucesso;
    res.locals.erro = req.session.flash.erro;
    delete req.session.flash;
  }
  next();
}

// Exige usuário autenticado; senão manda para o login.
function exigeAutenticacao(req, res, next) {
  if (req.session.usuario) return next();
  req.session.flash = { erro: 'Faça login para continuar.' };
  return res.redirect('/login');
}

// Exige perfil ADMINISTRADOR.
function exigeAdmin(req, res, next) {
  if (req.session.usuario && req.session.usuario.tipo_usuario === 'ADMINISTRADOR') return next();
  return res.status(403).render('erros/403', { titulo: 'Acesso negado' });
}

// Se a senha for provisória, força a troca antes de usar o sistema.
function exigeSenhaDefinitiva(req, res, next) {
  if (req.session.usuario && req.session.usuario.senha_provisoria) {
    return res.redirect('/trocar-senha');
  }
  return next();
}

// Participante que ainda não confirmou a filial: toda página leva para "De qual filial você é?" até responder.
// Sessão aberta antes disso (sem a marca): confere no banco uma vez e guarda na sessão.
async function exigeFilial(req, res, next) {
  try {
    const u = req.session.usuario;
    if (!u || u.tipo_usuario !== 'PARTICIPANTE' || u.senha_provisoria || req.method !== 'GET') return next();
    if (u.filial_pendente === undefined) {
      const eu = await require('../models/usuario.model').buscarPorId(u.id_usuario);
      u.filial_pendente = !!eu && !eu.filial_confirmada;
    }
    if (!u.filial_pendente) return next();
    // Só páginas: dados (JSON, SSE, fetch) e a própria tela passam
    if (/^\/(filial|logout|trocar-senha|notificacoes\/)/.test(req.path)) return next();
    if ((req.get('x-requested-with') || '') === 'fetch' || !req.accepts('html')) return next();
    return res.redirect('/filial');
  } catch (err) {
    return next(err);
  }
}

// Bloqueia o ADMIN de áreas de jogo/social (Mural, chat, perfil).
// O admin é um acesso só para criar campanhas e sortear.
function bloquearAdmin(req, res, next) {
  if (req.session.usuario && req.session.usuario.tipo_usuario === 'ADMINISTRADOR') {
    return res.redirect('/admin');
  }
  return next();
}

// Para páginas de visitante (login/registro): se já está logado, vai para o painel.
function somenteVisitante(req, res, next) {
  if (req.session.usuario) {
    const destino = req.session.usuario.tipo_usuario === 'ADMINISTRADOR' ? '/admin' : '/feed';
    return res.redirect(destino);
  }
  return next();
}

module.exports = { contexto, exigeAutenticacao, exigeAdmin, exigeSenhaDefinitiva, exigeFilial, bloquearAdmin, somenteVisitante };
