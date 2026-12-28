'use strict';

/**
 * Validação/sanitização das entradas de autenticação (express-validator).
 * É a primeira linha; o service ainda revalida (defesa em profundidade) e
 * trata o caso de usuário duplicado.
 */
const { body, validationResult } = require('express-validator');

const regrasRegistro = [
  body('nome').trim().isLength({ min: 2, max: 150 }).withMessage('Informe seu nome completo.'),
  body('usuario')
    .trim()
    .toLowerCase()
    .matches(/^[a-z0-9._-]{3,80}$/)
    .withMessage('Usuário inválido: 3 a 80 caracteres (letras, números, ponto, hífen ou _).'),
  body('senha').isLength({ min: 6, max: 200 }).withMessage('A senha deve ter ao menos 6 caracteres.'),
  body('filial').custom((v) => !!require('../config/filiais').chaveValida(v)).withMessage('Escolha a sua filial.'),
  body('setor').custom((v) => !!require('../config/setores').chaveValida(v)).withMessage('Escolha o seu setor.'),
  body('confirmarSenha').custom((v, { req }) => v === req.body.senha).withMessage('As senhas não conferem.'),
];

// Se houver erro, re-renderiza o cadastro com a 1ª mensagem (mantém o que foi digitado).
function validarRegistro(req, res, next) {
  const erros = validationResult(req);
  if (erros.isEmpty()) return next();
  if ((req.get('x-requested-with') || '') === 'fetch') {
    const e = erros.array()[0];
    return res.status(400).json({ ok: false, erro: e.msg, campo: e.path || e.param || null });
  }
  return res.status(400).render('auth/registrar', {
    layout: 'auth',
    titulo: 'Criar conta',
    nome: req.body.nome,
    usuario: req.body.usuario,
    filial: req.body.filial,
    setor: req.body.setor,
    erro: erros.array()[0].msg,
  });
}

module.exports = { regrasRegistro, validarRegistro };
