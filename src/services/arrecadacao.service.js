'use strict';

/**
 * Campanha de arrecadação de cestas básicas (tipo ARRECADACAO): ninguém tira ninguém, cada setor é uma
 * equipe e todo mundo arrecada junto. Ao começar, cada equipe ganha um grupo no Direct. Cada pessoa
 * registra o que doou: a foto e o peso em kg (a foto também vai para o grupo da equipe). A conta final,
 * kg por pessoa de cada setor, é feita pessoalmente pela administração: aqui só ficam os registros e
 * os totais que ajudam nessa conta (sem meta nem placar).
 */
const fs = require('fs');
const path = require('path');
const arrecadacaoModel = require('../models/arrecadacao.model');
const campanhaModel = require('../models/campanha.model');
const grupoModel = require('../models/grupo.model');
const usuarioModel = require('../models/usuario.model');
const grupoService = require('./grupo.service');
const conversaService = require('./conversa.service');
const notificacaoService = require('./notificacao.service');
const tempoReal = require('./tempoReal.service');
const { SETORES, porChave } = require('../config/setores');
const { lerKg, formatarKg, prazoInfo, diaISO, lerItens, somaKg, itensTexto, ITENS_DOACAO, KG_MAX } = require('../config/arrecadacao');
const { UPLOAD_DIR, apagarUpload } = require('../config/upload');

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || 'Alguém';
const ctxGrupo = (nome) => ({ tipo: 'g', escopo: 'g', titulo: nome, rotuloResposta: nome, grupo: true });

// Equipes como estão agora (antes de começar): pessoas por setor e quem está sem setor
async function previa() {
  const mapa = await arrecadacaoModel.membrosPorSetor();
  const base = SETORES.map((s) => ({ setor: s.chave, membros: (mapa.get(s.chave) || []).length, info: s }));
  return {
    pessoas: base.reduce((s, e) => s + e.membros, 0),
    semSetor: await arrecadacaoModel.contarSemSetor(),
    equipes: base.filter((e) => e.membros > 0),
    vazias: base.filter((e) => !e.membros).map((e) => e.info),
    ids: mapa,
  };
}

function boasVindas(info, membros) {
  return `Este é o Anjo ${info.nome} na arrecadação de cestas básicas (${plural(membros, 'pessoa', 'pessoas')}). `
    + 'Combinem aqui quem traz o quê. Quem doar registra a foto e os kg no painel, e a foto aparece aqui também.';
}

/**
 * Começa a campanha: congela as equipes, cria os grupos e avisa todo mundo.
 * motivos: NAO_ENCONTRADA, TIPO, NAO_RASCUNHO, JA_ATIVA, POUCAS_EQUIPES
 */
async function iniciar(idCampanha, idAdmin) {
  const c = await campanhaModel.buscarPorId(idCampanha);
  if (!c) return { ok: false, motivo: 'NAO_ENCONTRADA' };
  if (c.tipo !== 'ARRECADACAO') return { ok: false, motivo: 'TIPO' };
  if (c.status !== 'RASCUNHO') return { ok: false, motivo: 'NAO_RASCUNHO' };
  if (await campanhaModel.buscarAtiva()) return { ok: false, motivo: 'JA_ATIVA' };

  const p = await previa();
  if (p.equipes.length < 2) return { ok: false, motivo: 'POUCAS_EQUIPES' };
  const equipes = p.equipes.map((e) => ({
    setor: e.setor,
    membros: e.membros,
    ids: p.ids.get(e.setor) || [],
    nomeGrupo: `Anjo ${e.info.sigla} · Cestas básicas`,
    boasVindas: boasVindas(e.info, e.membros),
  }));
  try {
    await arrecadacaoModel.iniciar(idCampanha, equipes, idAdmin);
  } catch (err) {
    if (err.motivo) return { ok: false, motivo: err.motivo };
    if (err.code === '23505') return { ok: false, motivo: 'JA_ATIVA' }; // índice único de EM_ANDAMENTO
    throw err;
  }

  // Avisos: notificação para cada pessoa das equipes e o grupo novo aparece ao vivo no Direct
  for (const e of equipes) {
    const idGrupo = await arrecadacaoModel.grupoDaEquipe(idCampanha, e.setor);
    for (const id of e.ids) {
      await notificacaoService.notificarCampanha(id, { link: '/participante#arrecadacao', detalhe: 'inicio' });
      if (idGrupo) tempoReal.publicar(id, 'grupo', { acao: 'novo', id_grupo: idGrupo, nome: e.nomeGrupo });
    }
  }
  return { ok: true, equipes, semSetor: p.semSetor };
}

// Totais por setor (kg, doações, quem doou, kg por pessoa) e da campanha: base para a conta pessoal
async function resumo(idCampanha) {
  const [linhas, t] = await Promise.all([arrecadacaoModel.resumoEquipes(idCampanha), arrecadacaoModel.totais(idCampanha)]);
  const ordem = SETORES.map((s) => s.chave);
  const equipes = linhas
    .map((e) => ({
      ...e,
      info: porChave(e.setor),
      kgTxt: formatarKg(e.kg),
      porPessoaTxt: formatarKg(e.membros ? e.kg / e.membros : 0),
    }))
    .sort((a, b) => ordem.indexOf(a.setor) - ordem.indexOf(b.setor));
  return { equipes, ...t, kgTxt: formatarKg(t.kg), kgSemSetorTxt: formatarKg(t.kg_sem_setor) };
}

// Medalha do 1º ao 3º no ranking
const MEDALHAS = ['🥇', '🥈', '🥉'];

/**
 * Ranking das equipes por kg (parcial, pelo que foi registrado aqui). Todo mundo vê, inclusive quem não
 * está em nenhuma equipe. Empate divide a posição; equipe sem doação fica sem posição.
 * A conta oficial, kg por pessoa de cada setor, continua sendo feita pessoalmente.
 */
async function ranking(idCampanha, idUsuario = null) {
  const [r, u] = await Promise.all([resumo(idCampanha), idUsuario ? usuarioModel.buscarPorId(idUsuario) : null]);
  const max = r.equipes.reduce((m, e) => Math.max(m, e.kg), 0);
  const equipes = [...r.equipes].sort((a, b) => b.kg - a.kg); // sort estável: empate fica na ordem dos setores
  let pos = 0; let kgAnterior = null;
  equipes.forEach((e, i) => {
    if (e.kg > 0) {
      if (e.kg !== kgAnterior) { pos = i + 1; kgAnterior = e.kg; }
      e.posicao = pos;
    } else e.posicao = null;
    e.pct = max && e.kg > 0 ? Math.max(4, Math.round((e.kg / max) * 100)) : 0;
    e.minha = !!(u && u.setor === e.setor);
    e.medalha = MEDALHAS[e.posicao - 1] || null; // até o 3º (empate divide a medalha)
  });
  return { equipes, kgTxt: r.kgTxt, kg_sem_setor: r.kg_sem_setor, kgSemSetorTxt: r.kgSemSetorTxt };
}

function enfeitar(d) {
  return { ...d, info: porChave(d.setor), kgTxt: formatarKg(d.kg), itensTxt: itensTexto(d.itens) };
}

async function doacoes(idCampanha, opcoes) {
  return (await arrecadacaoModel.listarDoacoes(idCampanha, opcoes)).map(enfeitar);
}

// Copia a foto da doação para a mensagem do grupo (cada uma com o seu arquivo: apagar uma não quebra a outra)
function copiarFoto(caminhoPublico) {
  const origem = path.join(UPLOAD_DIR, path.basename(caminhoPublico));
  const nome = `img-${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(origem)}`;
  fs.copyFileSync(origem, path.join(UPLOAD_DIR, nome));
  return '/uploads/' + nome;
}

// Posta a foto da doação no grupo da equipe, como mensagem da própria pessoa (ao vivo para quem está lá)
async function postarNoGrupo(me, idGrupo, foto, texto, idDoacao) {
  const imagem = copiarFoto(foto);
  const r = await grupoService.enviar(me, idGrupo, texto, imagem);
  if (!r.ok) { apagarUpload(imagem); return null; }
  await arrecadacaoModel.definirMensagem(idDoacao, r.id_mensagem);
  const ctx = ctxGrupo(r.grupo.nome);
  const [htmlMeu, htmlDeles, eu] = await Promise.all([
    conversaService.bolhaGrupo(r.id_mensagem, me, ctx),
    conversaService.bolhaGrupo(r.id_mensagem, 0, ctx),
    usuarioModel.buscarPorId(me),
  ]);
  const previa = `${primeiroNome(eu && eu.nome)}: ${texto}`;
  r.membros.forEach((m) => tempoReal.publicar(m, 'dm', { canal: 'g', grupo: idGrupo, de: me, id_mensagem: r.id_mensagem, html: htmlDeles, previa }));
  tempoReal.publicar(me, 'dm', { canal: 'g', grupo: idGrupo, de: me, id_mensagem: r.id_mensagem, html: htmlMeu, previa: texto, eco: true });
  return r.id_mensagem;
}

// A doação vira um post no feed (card dourado com a cesta), com a observação como legenda
async function postarNoFeed(me, idDoacao, foto, obs, peso, setor, itens) {
  const postService = require('./post.service');
  const imagem = copiarFoto(foto);
  const r = await postService.criarPost(me, obs, imagem, null, null, null, false, { doacaoKg: peso, doacaoSetor: setor, doacaoItens: itens });
  if (!r.ok) { apagarUpload(imagem); return null; }
  await arrecadacaoModel.definirPost(idDoacao, r.id_post);
  tempoReal.publicarTodos('post-novo', { id_post: r.id_post, de: me }, me); // quem publicou já vê o card na hora
  return r.id_post;
}

/**
 * A pessoa registra o que doou: foto (obrigatória) + os itens com os kg de cada um (o total é a soma; sem
 * itens vale o campo "kg" único) + legenda. Vale só com uma arrecadação em
 * andamento. Quem está sem setor também pode doar (entra no total, fora das equipes).
 * motivos: SEM_CAMPANHA, FOTO, KG
 */
async function doar(me, corpo, foto) {
  const { kg, observacao } = corpo || {};
  const itens = lerItens(corpo);
  const c = await campanhaModel.buscarAtiva();
  if (!c || c.tipo !== 'ARRECADACAO') return { ok: false, motivo: 'SEM_CAMPANHA' };
  if (!foto) return { ok: false, motivo: 'FOTO' };
  const peso = itens.length ? somaKg(itens) : lerKg(kg);
  if (!peso || peso > KG_MAX) return { ok: false, motivo: 'KG' };
  const obs = String(observacao || '').trim().replace(/\s+/g, ' ').slice(0, 160) || null;
  const u = await usuarioModel.buscarPorId(me);
  const setor = u && u.setor && (await arrecadacaoModel.buscarEquipe(c.id_campanha, u.setor)) ? u.setor : null;

  const nova = await arrecadacaoModel.inserirDoacao({ idCampanha: c.id_campanha, idUsuario: me, setor, kg: peso, foto, observacao: obs, itens });
  const idGrupo = setor ? await arrecadacaoModel.grupoDaEquipe(c.id_campanha, setor) : null;
  await postarNoFeed(me, nova.id_doacao, foto, String((corpo && corpo.legenda) || '').trim() || obs, peso, setor, itens).catch((e) => { console.error('[arrecadacao] post no feed:', e.message); });
  if (idGrupo) {
    // O texto é só a prévia da lista de conversas e da notificação; na conversa aparece o card da doação
    const texto = `Doei ${formatarKg(peso)} para as cestas`;
    await postarNoGrupo(me, idGrupo, foto, texto, nova.id_doacao).catch((e) => { console.error('[arrecadacao] foto no grupo:', e.message); });
  }
  const t = await arrecadacaoModel.totais(c.id_campanha);
  tempoReal.publicarTodos('arrecadacao', { campanha: c.id_campanha, kg: t.kg, kgTxt: formatarKg(t.kg), doacoes: t.doacoes });
  return { ok: true, doacao: enfeitar(await arrecadacaoModel.buscarDoacao(nova.id_doacao)), totais: t };
}

/**
 * Apaga uma doação: a própria pessoa (enquanto a campanha está aberta) ou o admin (foto errada, engano).
 * A foto sai do disco e a mensagem do grupo e o post do feed somem junto.
 * motivos: DOACAO, NAO_PERMITIDO, ENCERRADA
 */
async function apagarDoacao(idDoacao, { me, admin = false }) {
  const d = await arrecadacaoModel.buscarDoacao(Number(idDoacao));
  if (!d) return { ok: false, motivo: 'DOACAO' };
  if (!admin && d.id_usuario !== me) return { ok: false, motivo: 'NAO_PERMITIDO' };
  const c = await campanhaModel.buscarPorId(d.id_campanha);
  if (!admin && (!c || c.status !== 'EM_ANDAMENTO')) return { ok: false, motivo: 'ENCERRADA' };
  await arrecadacaoModel.removerDoacao(d.id_doacao);
  apagarUpload(d.foto);
  if (d.id_mensagem && d.id_usuario) await grupoService.apagar(d.id_usuario, d.id_mensagem).catch(() => {});
  if (d.id_post) await require('./post.service').removerPost(d.id_post, 0, true).catch(() => {});
  const t = await arrecadacaoModel.totais(d.id_campanha);
  tempoReal.publicarTodos('arrecadacao', { campanha: d.id_campanha, kg: t.kg, kgTxt: formatarKg(t.kg), doacoes: t.doacoes });
  return { ok: true, doacao: enfeitar(d), totais: t };
}

/**
 * Pessoa trocou de setor no meio da campanha: sai do grupo da equipe antiga e entra no da nova.
 * Não faz nada sem campanha de arrecadação em andamento.
 */
async function sincronizarSetor(idUsuario, anterior, novo) {
  if ((anterior || null) === (novo || null)) return;
  const c = await campanhaModel.buscarAtiva();
  if (!c || c.tipo !== 'ARRECADACAO') return;
  const u = await usuarioModel.buscarPorId(idUsuario);
  const nome = primeiroNome(u && u.nome);
  if (anterior) {
    const g = await arrecadacaoModel.grupoDaEquipe(c.id_campanha, anterior);
    if (g && await grupoModel.remover(g, idUsuario)) {
      tempoReal.publicar(idUsuario, 'grupo', { acao: 'saiu', id_grupo: g });
      await avisarEquipe(g, `${nome} mudou de setor e saiu deste anjo`);
    }
  }
  if (novo) {
    const g = await arrecadacaoModel.grupoDaEquipe(c.id_campanha, novo);
    if (g) {
      const entrou = await grupoModel.adicionar(g, [idUsuario]);
      if (entrou.length) {
        const grupo = await grupoModel.buscar(g);
        tempoReal.publicar(idUsuario, 'grupo', { acao: 'novo', id_grupo: g, nome: grupo.nome });
        await avisarEquipe(g, `${nome} entrou neste anjo`);
      }
    }
  }
}

// Mensagem "de sistema" no grupo da equipe, ao vivo para quem está com a conversa aberta
async function avisarEquipe(idGrupo, texto) {
  const grupo = await grupoModel.buscar(idGrupo);
  if (!grupo) return;
  const m = await grupoModel.inserirMensagem({ idGrupo, idRemetente: null, texto, sistema: true });
  const html = await conversaService.bolhaGrupo(m.id_mensagem, 0, ctxGrupo(grupo.nome));
  const membros = await grupoModel.idsMembros(idGrupo);
  membros.forEach((id) => tempoReal.publicar(id, 'dm', { canal: 'g', grupo: idGrupo, id_mensagem: m.id_mensagem, html, previa: texto, sistema: true }));
}

// O que o participante vê no painel: a equipe dele, o grupo, as doações dele e as do escritório
async function painelDe(campanha, idUsuario) {
  const id = campanha.id_campanha;
  const u = await usuarioModel.buscarPorId(idUsuario);
  const equipe = u && u.setor ? await arrecadacaoModel.buscarEquipe(id, u.setor) : null;
  const [minhas, recentes, t, rk] = await Promise.all([
    doacoes(id, { idUsuario, limite: 30 }),
    doacoes(id, { limite: 24 }),
    arrecadacaoModel.totais(id),
    ranking(id, idUsuario),
  ]);
  const meuKg = minhas.reduce((s, d) => s + d.kg, 0);
  return {
    aberta: campanha.status === 'EM_ANDAMENTO',
    setor: equipe ? porChave(equipe.setor) : null,
    membros: equipe ? equipe.membros : 0,
    idGrupo: equipe ? equipe.id_grupo : null,
    minhas,
    meuKgTxt: formatarKg(meuKg),
    recentes,
    totalKgTxt: formatarKg(t.kg),
    totalDoacoes: t.doacoes,
    totalDoadores: t.doadores,
    ranking: rk,
    itensDoacao: ITENS_DOACAO,
    prazo: prazoInfo(campanha.prazo, diaISO(campanha.criado_em)),
  };
}

module.exports = { previa, iniciar, resumo, ranking, doacoes, doar, apagarDoacao, sincronizarSetor, painelDe };
