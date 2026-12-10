'use strict';

/**
 * Telas da campanha de arrecadação de cestas. Admin: prévia dos anjos, começar, totais por setor
 * (com o kg por pessoa) e todas as doações, com remover.
 * Participante: registrar a doação (foto + kg) e apagar a própria.
 */
const arrecadacaoService = require('../services/arrecadacao.service');
const campanhaService = require('../services/campanha.service');
const temaService = require('../services/tema.service');
const render = require('../services/render.service');
const { registrarLog } = require('../services/log.service');
const { porChave: temaPorChave } = require('../config/temas');
const { ITENS, NATAL, REGRAS, formatarKg, prazoInfo, diaISO, situacaoDoAnjo } = require('../config/arrecadacao');
const { apagarUpload } = require('../config/upload');
const { responder } = require('../utils/responder');

const MSG = {
  NAO_ENCONTRADA: 'Campanha não encontrada.',
  TIPO: 'Esta campanha não é de arrecadação.',
  NAO_RASCUNHO: 'A campanha já começou.',
  JA_ATIVA: 'Já existe uma campanha em andamento.',
  POUCAS_EQUIPES: 'É preciso ter pelo menos 2 setores com gente para formar os anjos. Defina os setores primeiro.',
  SEM_CAMPANHA: 'Nenhuma arrecadação em andamento agora.',
  FOTO: 'Coloque a foto do que você doou.',
  KG: 'Informe o peso em kg (por exemplo: 2,5).',
  DOACAO: 'Essa doação não existe mais.',
  NAO_PERMITIDO: 'Só quem registrou pode apagar essa doação.',
  ENCERRADA: 'A campanha já terminou: as doações ficam como estão.',
  JA_SORTEADA: 'As equipes desta campanha já foram sorteadas.',
  POUCAS_PESSOAS: 'É preciso ter pelo menos 2 pessoas no sistema para sortear as equipes.',
  NAO_ANDAMENTO: 'A campanha mudou de situação. Abra de novo e tente outra vez.',
  ALVO_INVALIDO: 'Escolha quem entra e quem sai da equipe.',
  SEM_SORTEIO: 'Esta campanha não teve sorteio das equipes.',
  NAO_SORTEADO: 'Essa pessoa não está mais em nenhuma equipe. Abra de novo e tente outra vez.',
  JA_NA_EQUIPE: 'Essa pessoa já está numa equipe.',
  NAO_ELEGIVEL: 'Essa pessoa não pode entrar numa equipe: o cadastro não está ativo ou aprovado.',
};
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Quanto a pessoa já doou nesta campanha ("4,5 kg"), para o título "Suas doações" no painel
async function meuKg(idCampanha, idUsuario) {
  const minhas = await arrecadacaoService.doacoes(idCampanha, { idUsuario, limite: 1000 });
  return formatarKg(minhas.reduce((s, d) => s + d.kg, 0));
}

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
    prazo: campanha.status === 'ENCERRADA' ? null : prazoInfo(campanha.prazo, diaISO(campanha.criado_em)),
  };
  if (campanha.status === 'RASCUNHO') {
    ctx.previa = await arrecadacaoService.previa();
    ctx.podeIniciar = ctx.previa.equipes.length >= 2;
  } else {
    ctx.resumo = await arrecadacaoService.resumo(id);
    if (campanha.equipes_sorteadas_em && campanha.status === 'EM_ANDAMENTO') ctx.espera = await arrecadacaoService.listaDeEspera(id);
    ctx.doacoes = await arrecadacaoService.doacoes(id, { limite: 200 });
    ctx.aberta = campanha.status === 'EM_ANDAMENTO';
  }
  res.render('admin/arrecadacao', ctx);
}

async function postIniciar(req, res, next) {
  try {
    const id = Number(req.params.id_campanha);
    const destino = `/admin/campanhas/${id}`;
    const r = await arrecadacaoService.iniciar(id, req.session.usuario.id_usuario);
    if (!r.ok) {
      req.session.flash = { erro: MSG[r.motivo] || 'Não foi possível começar a campanha.' };
      return res.redirect(destino);
    }
    const c = await campanhaService.buscarCampanhaPorId(id);
    await registrarLog({
      idUsuario: req.session.usuario.id_usuario, acao: 'ARRECADACAO_INICIADA',
      descricao: `${c.nome}: ${plural(r.equipes.length, 'anjo', 'anjos')}`,
      entidade: 'campanha', idReferencia: id, ip: req.ip,
    });
    req.session.flash = { sucesso: `Arrecadação começou com ${plural(r.equipes.length, 'anjo', 'anjos')}. Cada uma ganhou um grupo no Direct e todo mundo foi avisado.` };
    res.redirect(destino);
  } catch (err) { next(err); }
}

// Admin sorteia a Equipe A x Equipe B com todo mundo do sistema e vai direto para a revelação
async function postSortear(req, res, next) {
  try {
    const id = Number(req.params.id_campanha);
    const r = await arrecadacaoService.sortearEquipes(id, req.session.usuario.id_usuario);
    if (!r.ok) {
      req.session.flash = { erro: MSG[r.motivo] || 'Não foi possível sortear as equipes.' };
      return res.redirect(`/admin/campanhas/${id}`);
    }
    await registrarLog({
      idUsuario: req.session.usuario.id_usuario, acao: 'EQUIPES_SORTEADAS',
      descricao: r.equipes.map((e) => `Equipe ${e.setor}: ${plural(e.membros, 'pessoa', 'pessoas')}`).join(', '),
      entidade: 'campanha', idReferencia: id, ip: req.ip,
    });
    res.redirect(arrecadacaoService.linkSorteio(id));
  } catch (err) { next(err); }
}

// Admin coloca alguém da lista de espera no lugar de quem está numa equipe (em geral, quem saiu do escritório)
async function postSubstituir(req, res, next) {
  try {
    const id = Number(req.params.id_campanha);
    const destino = `/admin/campanhas/${id}`;
    const r = await arrecadacaoService.substituir(id, req.body.sai, req.body.entra);
    if (!r.ok) {
      req.session.flash = { erro: MSG[r.motivo] || 'Não foi possível fazer a substituição.' };
      return res.redirect(destino);
    }
    await registrarLog({
      idUsuario: req.session.usuario.id_usuario, acao: 'EQUIPE_SUBSTITUICAO',
      descricao: `${r.entra.nome} entrou na ${r.info.titulo} no lugar de ${r.sai.nome}`,
      entidade: 'campanha', idReferencia: id, ip: req.ip,
    });
    const primeiro = (n) => String(n || '').trim().split(/\s+/)[0];
    req.session.flash = { sucesso: `${primeiro(r.entra.nome)} entrou na ${r.info.titulo} no lugar de ${primeiro(r.sai.nome)}. Já está no grupo da equipe e recebeu um aviso.` };
    res.redirect(destino);
  } catch (err) { next(err); }
}

// A revelação do sorteio das equipes, nome a nome (todo mundo vê a mesma ordem)
async function getSorteio(req, res, next) {
  try {
    const me = req.session.usuario.id_usuario;
    const r = await arrecadacaoService.revelacao(Number(req.params.id_campanha), me);
    if (!r) {
      req.session.flash = { erro: 'Esse sorteio não existe.' };
      return res.redirect('/participante');
    }
    const admin = req.session.usuario.tipo_usuario === 'ADMINISTRADOR';
    res.render('participante/sorteioEquipes', {
      titulo: 'Sorteio das equipes',
      pagina: 'sorteio-equipes',
      ...r,
      voltar: admin ? `/admin/campanhas/${r.campanha.id_campanha}` : '/participante#arrecadacao',
      // Só o que a animação precisa (sem e-mail nem nada além do nome e da foto)
      roteiro: r.pessoas.map((p) => ({ id: p.id, c: p.curto, f: p.foto, e: p.equipe, eu: p.eu || undefined, d: p.doouTxt || undefined })),
    });
  } catch (err) { next(err); }
}

// Admin tira uma doação (foto errada, registro repetido)
async function postRemoverDoacao(req, res, next) {
  try {
    const id = Number(req.params.id_campanha);
    const destino = `/admin/campanhas/${id}`;
    const r = await arrecadacaoService.apagarDoacao(req.params.id_doacao, { admin: true });
    if (!r.ok) return responder(req, res, { ok: false, erro: MSG[r.motivo] || 'Não foi possível remover.', destino });
    await registrarLog({
      idUsuario: req.session.usuario.id_usuario, acao: 'DOACAO_REMOVIDA',
      descricao: `${r.doacao.usuario || 'sem usuário'}: ${r.doacao.kgTxt}`,
      entidade: 'campanha', idReferencia: id, ip: req.ip,
    });
    responder(req, res, { msg: 'Doação removida', destino });
  } catch (err) { next(err); }
}

// Participante registra a doação: foto + kg (+ observação)
async function postDoar(req, res, next) {
  const foto = req.file ? '/uploads/' + req.file.filename : null;
  try {
    const r = await arrecadacaoService.doar(req.session.usuario.id_usuario, req.body, foto);
    if (!r.ok) {
      apagarUpload(foto);
      return responder(req, res, { ok: false, erro: MSG[r.motivo] || 'Não foi possível registrar.', destino: '/participante#arrecadacao' });
    }
    const html = await render.partial('arrecMinha', { ...r.doacao, aberta: true });
    responder(req, res, {
      msg: `Doação de ${r.doacao.kgTxt} registrada`,
      destino: '/participante#arrecadacao',
      dados: { html, id_doacao: r.doacao.id_doacao, meuKgTxt: await meuKg(r.doacao.id_campanha, req.session.usuario.id_usuario) },
    });
  } catch (err) {
    apagarUpload(foto);
    next(err);
  }
}

async function postApagarDoacao(req, res, next) {
  try {
    const r = await arrecadacaoService.apagarDoacao(req.params.id_doacao, { me: req.session.usuario.id_usuario });
    if (!r.ok) return responder(req, res, { ok: false, erro: MSG[r.motivo] || 'Não foi possível apagar.', destino: '/participante#arrecadacao' });
    responder(req, res, {
      msg: 'Doação apagada', destino: '/participante#arrecadacao',
      dados: { id_doacao: r.doacao.id_doacao, meuKgTxt: await meuKg(r.doacao.id_campanha, req.session.usuario.id_usuario) },
    });
  } catch (err) { next(err); }
}

// Ranking das equipes já montado (o painel troca ao vivo quando alguém registra ou apaga uma doação)
async function getRanking(req, res, next) {
  try {
    const c = await campanhaService.buscarCampanhaAtiva();
    if (!c || c.tipo !== 'ARRECADACAO') return res.json({ ok: false });
    const ranking = await arrecadacaoService.ranking(c.id_campanha, req.session.usuario.id_usuario);
    const faixa = situacaoDoAnjo(ranking.equipes);
    res.json({ ok: true, html: await render.partial('arrecRanking', { ranking }), faixa: faixa ? await render.partial('dmFaixaAnjo', faixa) : null });
  } catch (err) { next(err); }
}

module.exports = { renderDetalhe, postIniciar, postSortear, postSubstituir, getSorteio, postRemoverDoacao, postDoar, postApagarDoacao, getRanking };
