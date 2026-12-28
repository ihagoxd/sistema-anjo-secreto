'use strict';

const express = require('express');
const ctrl = require('../controllers/auth.controller');
const { somenteVisitante, exigeAutenticacao } = require('../middlewares/auth.middleware');
const { limiteLogin, limiteRegistro } = require('../config/security');
const { regrasRegistro, validarRegistro } = require('../validators/auth.validator');

const router = express.Router();

router.get('/login', somenteVisitante, ctrl.getLogin);
router.post('/login', somenteVisitante, limiteLogin(), ctrl.postLogin);

router.get('/registrar', somenteVisitante, ctrl.getRegistrar);
router.get('/registrar/usuario-livre', somenteVisitante, ctrl.getUsuarioLivre);
router.post('/registrar', somenteVisitante, limiteRegistro(), regrasRegistro, validarRegistro, ctrl.postRegistrar);

router.get('/trocar-senha', exigeAutenticacao, ctrl.getTrocarSenha);
router.post('/trocar-senha', exigeAutenticacao, ctrl.postTrocarSenha);

// De qual filial você é? (participante que ainda não confirmou: aparece uma vez, logo depois de entrar)
router.get('/filial', exigeAutenticacao, ctrl.getFilial);
router.post('/filial', exigeAutenticacao, ctrl.postFilial);

router.post('/logout', exigeAutenticacao, ctrl.postLogout);

module.exports = router;
