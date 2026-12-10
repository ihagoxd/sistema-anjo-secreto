'use strict';

const express = require('express');
const ctrl = require('../controllers/participante.controller');
const { exigeAutenticacao, exigeSenhaDefinitiva } = require('../middlewares/auth.middleware');
const { verifyCsrfAposUpload } = require('../middlewares/csrf.middleware');
const { upload, conferirAssinaturas } = require('../config/upload');

const router = express.Router();

router.use(exigeAutenticacao, exigeSenhaDefinitiva);

// Recebe a foto de perfil (1) + a galeria de fotos das preferências (até 6 por envio).
const camposImagem = upload.fields([{ name: 'foto_perfil', maxCount: 1 }, { name: 'fotos', maxCount: 6 }]);
function receberImagens(req, res, next) {
  camposImagem(req, res, function (err) {
    if (err) {
      const erro = err.message || 'Falha no envio da imagem.';
      if ((req.get('x-requested-with') || '') === 'fetch') return res.status(400).json({ ok: false, erro });
      req.session.flash = { erro };
      return res.redirect(req.get('Referer') || '/participante/preferencias');
    }
    next();
  });
}

router.get('/', ctrl.getDashboard);
// Arrecadação de cestas: registrar a doação (foto + kg) e apagar a própria
const arrecadacaoCtrl = require('../controllers/arrecadacao.controller');
function receberFotoDoacao(req, res, next) {
  upload.single('foto')(req, res, function (err) {
    if (err) {
      const erro = err.message || 'Falha no envio da foto.';
      if ((req.get('x-requested-with') || '') === 'fetch') return res.status(400).json({ ok: false, erro });
      req.session.flash = { erro };
      return res.redirect('/participante#arrecadacao');
    }
    next();
  });
}
router.post('/doacoes', receberFotoDoacao, conferirAssinaturas, verifyCsrfAposUpload, arrecadacaoCtrl.postDoar);
router.post('/doacoes/:id_doacao([0-9]+)/apagar', arrecadacaoCtrl.postApagarDoacao);
router.get('/arrecadacao/ranking', arrecadacaoCtrl.getRanking);
router.get('/arrecadacao/sorteio/:id_campanha([0-9]+)', arrecadacaoCtrl.getSorteio);
router.get('/protegido', ctrl.getProtegido);
router.get('/preferencias', ctrl.getPreferencias);
// Aba extra do tema ativo (ex.: Mês das Crianças → presentes que a pessoa quer ganhar)
router.get('/preferencias/tema', ctrl.getPreferenciasTema);
router.post('/preferencias/tema', ctrl.postPreferenciasTema);

// Perfil (multipart: CSRF validado após o multer)
router.post('/perfil', receberImagens, conferirAssinaturas, verifyCsrfAposUpload, ctrl.postPerfil);
router.post('/perfil/foto/remover', ctrl.postRemoverFotoPerfil);
router.post('/perfil/fotos/:id_foto/remover', ctrl.postRemoverFoto);
router.post('/perfil/fotos/:id_foto/legenda', ctrl.postLegendaFoto);

// Tutorial passo a passo do app (feed): marca como visto ao terminar/pular
router.post('/tutorial/visto', ctrl.postTutorialVisto);
// Roleta que revela o protegido: marca como vista (vale em todos os aparelhos)
router.post('/roleta/vista', ctrl.postRoletaVista);

// Mensagens migraram para o "Direct" compartilhado em /mensagens.
router.get('/mensagens', (req, res) => res.redirect('/mensagens'));

module.exports = router;
