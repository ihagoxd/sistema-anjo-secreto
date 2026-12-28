'use strict';

const express = require('express');
const adminCtrl = require('../controllers/admin.controller');
const usuarioCtrl = require('../controllers/usuario.controller');
const campanhaCtrl = require('../controllers/campanha.controller');
const arrecadacaoCtrl = require('../controllers/arrecadacao.controller');
const participanteCtrl = require('../controllers/participanteAdmin.controller');
const sorteioCtrl = require('../controllers/sorteio.controller');
const avisoCtrl = require('../controllers/aviso.controller');
const { exigeAutenticacao, exigeAdmin, exigeSenhaDefinitiva } = require('../middlewares/auth.middleware');

const router = express.Router();

// Todas as rotas /admin exigem login + senha definitiva + perfil admin.
router.use(exigeAutenticacao, exigeSenhaDefinitiva, exigeAdmin);

router.get('/', adminCtrl.getDashboard);

// Logs (auditoria)
router.get('/logs', adminCtrl.getLogs);

// Tema da rede social (padrão / Dia das Crianças…) — vale para todo mundo
router.get('/tema', adminCtrl.getTema);
router.post('/tema', adminCtrl.postTema);

// Aprovação de cadastros
router.get('/aprovacoes', adminCtrl.getAprovacoes);
router.post('/aprovacoes/:id_usuario/aprovar', adminCtrl.postAprovar);
router.post('/aprovacoes/:id_usuario/recusar', adminCtrl.postRecusar);

// Gestão de usuários
router.get('/usuarios', usuarioCtrl.getLista);
router.post('/usuarios', usuarioCtrl.postCriar);
router.get('/usuarios/:id_usuario/editar', usuarioCtrl.getEditar);
router.post('/usuarios/:id_usuario/editar', usuarioCtrl.postEditar);
router.post('/usuarios/:id_usuario/inativar', usuarioCtrl.postInativar);
router.post('/usuarios/:id_usuario/ativar', usuarioCtrl.postAtivar);
router.post('/usuarios/:id_usuario/excluir', usuarioCtrl.postExcluir);
router.post('/usuarios/:id_usuario/resetar-senha', usuarioCtrl.postResetarSenha);
// Setores (cada setor vira uma equipe na campanha de arrecadação)
router.get('/setores', usuarioCtrl.getSetores);
router.post('/usuarios/:id_usuario/setor', usuarioCtrl.postSetor);
// Filiais (aba da cidade no feed; no sorteio do Anjo cada filial com 3+ pessoas sorteia entre si)
router.get('/filiais', usuarioCtrl.getFiliais);
router.post('/usuarios/:id_usuario/filial', usuarioCtrl.postFilial);

// Avisos (cards da administração na tela de todo mundo)
router.get('/avisos', avisoCtrl.getAdmin);
router.post('/avisos', avisoCtrl.postSalvar);
router.post('/avisos/:id(\\d+)/alternar', avisoCtrl.postAlternar);
router.post('/avisos/:id(\\d+)/excluir', avisoCtrl.postExcluir);

// Campanhas
router.get('/campanhas', campanhaCtrl.getLista);
router.post('/campanhas', campanhaCtrl.postCriar);
router.get('/campanhas/:id_campanha', campanhaCtrl.getDetalhe);
router.post('/campanhas/:id_campanha/editar', campanhaCtrl.postEditar);
router.post('/campanhas/:id_campanha/encerrar', campanhaCtrl.postEncerrar);
router.post('/campanhas/:id_campanha/apagar', campanhaCtrl.postApagar);

// Campanha de arrecadação de cestas (equipes por setor)
router.post('/campanhas/:id_campanha/arrecadacao/iniciar', arrecadacaoCtrl.postIniciar);
router.post('/campanhas/:id_campanha([0-9]+)/arrecadacao/sortear', arrecadacaoCtrl.postSortear);
router.post('/campanhas/:id_campanha([0-9]+)/arrecadacao/substituir', arrecadacaoCtrl.postSubstituir);
router.post('/campanhas/:id_campanha/arrecadacao/doacoes/:id_doacao([0-9]+)/remover', arrecadacaoCtrl.postRemoverDoacao);

// Participantes da campanha
router.post('/campanhas/:id_campanha/participantes', participanteCtrl.postAdicionar);
router.post('/campanhas/:id_campanha/participantes/:id_participante/remover', participanteCtrl.postRemover);

// Sorteio
router.post('/campanhas/:id_campanha/sorteio/iniciar', sorteioCtrl.postIniciar);
router.post('/campanhas/:id_campanha/sorteio/refazer', sorteioCtrl.postRefazer);

// Tela emergencial: revelar o sorteio (gera log obrigatório no POST)
router.get('/campanhas/:id_campanha/revelar', adminCtrl.getRevelar);
router.post('/campanhas/:id_campanha/revelar', adminCtrl.postRevelar);
// Revelar só UMA pessoa (quem é o anjo dela e de quem ela é anjo) — também com log
router.post('/campanhas/:id_campanha/revelar/:id_usuario([0-9]+)', adminCtrl.postRevelarPessoa);

module.exports = router;
