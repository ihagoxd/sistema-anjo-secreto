'use strict';

/**
 * Campanha de arrecadação de cestas básicas (tipo ARRECADACAO): ninguém tira ninguém, cada setor é uma
 * equipe e todo mundo arrecada junto. Ao começar, cada equipe ganha um grupo no Direct. Cada pessoa
 * registra o que doou: a foto e o peso em kg (a foto também vai para o grupo da equipe). O ranking dos
 * anjos usa o kg por pessoa de cada setor; a administração confere os alimentos na entrega.
 * Ou, no lugar dos anjos, o sorteio das equipes: todo mundo do sistema cai na Equipe A ou na Equipe B
 * (campanhas.equipes_sorteadas_em preenchido), com a revelação animada nome a nome.
 */
const crypto = require('crypto');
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
const { ANJOS, EQUIPES_SORTEIO, JUNTAR, porChave, anjoDe, anjoInfo } = require('../config/setores');
const { lerKg, formatarKg, prazoInfo, diaISO, lerItens, somaKg, itensTexto, rankear, situacaoDoAnjo, dividirEquipes, ITENS_DOACAO, KG_MAX } = require('../config/arrecadacao');
const { UPLOAD_DIR, apagarUpload } = require('../config/upload');

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || 'Alguém';
// Primeiro e último nome ("Maria Eduarda Souza" → "Maria Souza"), para os nomes do sorteio das equipes
const doisNomes = (nome) => { const p = String(nome || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : (p[0] || 'Alguém'); };
const ctxGrupo = (nome) => ({ tipo: 'g', escopo: 'g', titulo: nome, rotuloResposta: nome, grupo: true });

// Quem está em cada anjo agora: Map anjo → [ids] (setores juntos somam)
async function pessoasPorAnjo() {
  const porAnjo = new Map();
  for (const [setor, ids] of await arrecadacaoModel.membrosPorSetor()) {
    const a = anjoDe(setor);
    if (a) porAnjo.set(a, (porAnjo.get(a) || []).concat(ids));
  }
  return porAnjo;
}

// Recalcula quantas pessoas cada anjo tem (o admin mudou alguém de setor no meio da campanha)
async function recontar(idCampanha) {
  const porAnjo = await pessoasPorAnjo();
  await arrecadacaoModel.definirMembros(idCampanha, new Map([...porAnjo].map(([a, ids]) => [a, ids.length])));
}

const nomeGrupo = (info) => `${info.curto} · Cestas básicas`;

// Anjos como estão agora (antes de começar): pessoas por anjo e quem está sem setor
async function previa() {
  const mapa = await pessoasPorAnjo();
  const base = ANJOS.map((s) => ({ setor: s.chave, membros: (mapa.get(s.chave) || []).length, info: s }));
  return {
    pessoas: base.reduce((s, e) => s + e.membros, 0),
    semSetor: await arrecadacaoModel.contarSemSetor(),
    equipes: base.filter((e) => e.membros > 0),
    vazias: base.filter((e) => !e.membros).map((e) => e.info),
    ids: mapa,
  };
}

function boasVindas(info, membros) {
  return `${info.sorteio ? 'Esta é a' : 'Este é o'} ${info.titulo} na arrecadação de cestas básicas (${plural(membros, 'pessoa', 'pessoas')}). `
    + 'Combinem aqui quem traz o quê. Quem doar registra a foto e os kg no painel, e a foto aparece aqui também.';
}

// Chave da equipe da pessoa na campanha: a sorteada ('A' / 'B') ou a do anjo do setor dela
async function equipeDe(campanha, idUsuario, u) {
  if (campanha && campanha.equipes_sorteadas_em) return arrecadacaoModel.equipeSorteada(campanha.id_campanha, idUsuario);
  if (u === undefined) u = await usuarioModel.buscarPorId(idUsuario);
  return u ? anjoDe(u.setor) : null;
}

// As duas equipes do sorteio prontas para virar grupos: [{ setor, membros, ids, nomeGrupo, boasVindas }]
function equipesDoSorteio(sorteados) {
  return EQUIPES_SORTEIO.map((info) => {
    const ids = sorteados.filter((s) => s.equipe === info.chave).map((s) => s.id);
    return { setor: info.chave, membros: ids.length, ids, nomeGrupo: nomeGrupo(info), boasVindas: boasVindas(info, ids.length) };
  }).filter((e) => e.membros > 0);
}

const linkSorteio = (idCampanha) => `/participante/arrecadacao/sorteio/${idCampanha}`;

/**
 * Sorteio das equipes (Equipe A x Equipe B): todo mundo do sistema entra, sem olhar o setor. Com a campanha
 * em andamento, os anjos viram as duas equipes na hora (grupos, doações e ranking); no rascunho, as equipes
 * ficam guardadas para quando a campanha começar. Todo mundo é avisado para assistir à revelação.
 * motivos: NAO_ENCONTRADA, TIPO, ENCERRADA, JA_SORTEADA, POUCAS_PESSOAS
 */
async function sortearEquipes(idCampanha, idAdmin) {
  const c = await campanhaModel.buscarPorId(idCampanha);
  if (!c) return { ok: false, motivo: 'NAO_ENCONTRADA' };
  if (c.tipo !== 'ARRECADACAO') return { ok: false, motivo: 'TIPO' };
  if (c.status === 'ENCERRADA') return { ok: false, motivo: 'ENCERRADA' };
  if (c.equipes_sorteadas_em) return { ok: false, motivo: 'JA_SORTEADA' };
  const ids = await arrecadacaoModel.participantes();
  if (ids.length < 2) return { ok: false, motivo: 'POUCAS_PESSOAS' };

  const sorteados = dividirEquipes(ids, (n) => crypto.randomInt(n));
  const emAndamento = c.status === 'EM_ANDAMENTO';
  const equipes = equipesDoSorteio(sorteados);
  let r;
  try {
    r = await arrecadacaoModel.sortearEquipes(idCampanha, sorteados, emAndamento ? equipes : null, idAdmin,
      'A arrecadação agora é por equipes sorteadas. Este grupo virou uma conversa comum: o da sua equipe já está no Direct.');
  } catch (err) {
    if (err.motivo) return { ok: false, motivo: err.motivo };
    throw err;
  }

  // Avisos: o grupo antigo some, o da equipe aparece e todo mundo é chamado para ver a revelação
  r.gruposAntigos.filter((g) => g.apagado).forEach((g) => g.membros.forEach((id) => tempoReal.publicar(id, 'grupo', { acao: 'saiu', id_grupo: g.id_grupo })));
  if (emAndamento) {
    for (const e of equipes) {
      const idGrupo = await arrecadacaoModel.grupoDaEquipe(idCampanha, e.setor);
      if (idGrupo) e.ids.forEach((id) => tempoReal.publicar(id, 'grupo', { acao: 'novo', id_grupo: idGrupo, nome: e.nomeGrupo }));
    }
  }
  if (emAndamento) await levarDoacoesParaEquipes(idCampanha).catch((e) => { console.error('[arrecadacao] doações nos grupos novos:', e.message); });
  for (const s of sorteados) await notificacaoService.notificarCampanha(s.id, { link: linkSorteio(idCampanha), detalhe: 'equipes' });
  if (emAndamento) tempoReal.publicarTodos('arrecadacao', { campanha: idCampanha });
  return { ok: true, equipes, pessoas: sorteados.length, emAndamento };
}

/**
 * Quem já tinha doado antes do sorteio fica registrado no grupo da equipe nova: um aviso e, em seguida, o card
 * de cada doação (foto e kg) em nome de quem doou, na ordem em que foram feitas. A doação passa a apontar para
 * o card novo (apagar a doação apaga o card do grupo da equipe).
 */
async function levarDoacoesParaEquipes(idCampanha) {
  const todas = (await arrecadacaoModel.listarDoacoes(idCampanha, { limite: 2000 })).reverse();
  for (const info of EQUIPES_SORTEIO) {
    const daEquipe = todas.filter((d) => d.setor === info.chave && d.id_usuario && d.foto);
    if (!daEquipe.length) continue;
    const idGrupo = await arrecadacaoModel.grupoDaEquipe(idCampanha, info.chave);
    if (!idGrupo) continue;
    const kg = daEquipe.reduce((s, d) => s + d.kg, 0);
    const pessoas = new Set(daEquipe.map((d) => d.id_usuario)).size;
    await avisarEquipe(idGrupo, `${plural(pessoas, 'pessoa', 'pessoas')} da ${info.titulo} já ${pessoas === 1 ? 'doou' : 'doaram'} antes do sorteio: ${formatarKg(kg)}, que já contam para a equipe.`);
    for (const d of daEquipe) {
      await postarNoGrupo(d.id_usuario, idGrupo, d.foto, `Doei ${formatarKg(d.kg)} para as cestas`, d.id_doacao)
        .catch((e) => { console.error('[arrecadacao] card da doação', d.id_doacao, e.message); });
    }
  }
}

/**
 * Lista de espera do sorteio para o admin: quem ficou fora das equipes e, para escolher quem sai, as duas
 * equipes com quem saiu do sistema primeiro (o caso mais comum de substituição). null sem sorteio.
 */
async function listaDeEspera(idCampanha) {
  const [espera, lista] = await Promise.all([arrecadacaoModel.listaDeEspera(idCampanha), arrecadacaoModel.sorteados(idCampanha)]);
  const pessoa = (p) => ({ id: p.id_usuario, nome: p.nome, curto: doisNomes(p.nome), usuario: p.usuario, foto: p.foto_perfil || null });
  const equipes = EQUIPES_SORTEIO.map((info) => ({
    info,
    pessoas: lista.filter((p) => p.equipe === info.chave)
      .map((p) => ({ ...pessoa(p), saiu: !p.no_sistema }))
      .sort((a, b) => (b.saiu - a.saiu) || a.nome.localeCompare(b.nome, 'pt-BR')),
  }));
  return { pessoas: espera.map(pessoa), equipes, saiu: lista.filter((p) => !p.no_sistema).length };
}

/**
 * O admin coloca alguém da lista de espera no lugar de quem está numa equipe (em geral, quem saiu do
 * escritório). Quem entra herda a equipe, o lugar na revelação e o grupo; o grupo é avisado e, se quem entra
 * já tinha doado sem equipe, as doações passam a contar para ela e o card de cada uma vai para o grupo.
 * motivos: ALVO_INVALIDO, NAO_ENCONTRADA, TIPO, SEM_SORTEIO, ENCERRADA, NAO_SORTEADO, JA_NA_EQUIPE, NAO_ELEGIVEL
 */
async function substituir(idCampanha, idSai, idEntra) {
  idSai = Number(idSai); idEntra = Number(idEntra);
  if (!idSai || !idEntra || idSai === idEntra) return { ok: false, motivo: 'ALVO_INVALIDO' };
  const c = await campanhaModel.buscarPorId(idCampanha);
  if (!c) return { ok: false, motivo: 'NAO_ENCONTRADA' };
  if (c.tipo !== 'ARRECADACAO') return { ok: false, motivo: 'TIPO' };
  const [sai, entra] = await Promise.all([usuarioModel.buscarPorId(idSai), usuarioModel.buscarPorId(idEntra)]);
  if (!sai || !entra) return { ok: false, motivo: 'ALVO_INVALIDO' };
  let r;
  try {
    r = await arrecadacaoModel.substituir(idCampanha, idSai, idEntra);
  } catch (err) {
    if (err.motivo) return { ok: false, motivo: err.motivo };
    throw err;
  }
  const info = anjoInfo(r.equipe);
  if (r.idGrupo) {
    const grupo = await grupoModel.buscar(r.idGrupo);
    tempoReal.publicar(idSai, 'grupo', { acao: 'saiu', id_grupo: r.idGrupo });
    if (grupo) tempoReal.publicar(idEntra, 'grupo', { acao: 'novo', id_grupo: r.idGrupo, nome: grupo.nome });
    await avisarEquipe(r.idGrupo, `${doisNomes(entra.nome)} entrou na ${info.titulo} no lugar de ${doisNomes(sai.nome)}.`);
    if (r.doacoes.length) {
      const kg = r.doacoes.reduce((s, d) => s + d.kg, 0);
      await avisarEquipe(r.idGrupo, `${primeiroNome(entra.nome)} já tinha doado ${formatarKg(kg)}, que agora ${r.doacoes.length === 1 ? 'conta' : 'contam'} para a equipe.`);
      for (const d of r.doacoes.filter((x) => x.foto)) {
        await postarNoGrupo(idEntra, r.idGrupo, d.foto, `Doei ${formatarKg(d.kg)} para as cestas`, d.id_doacao)
          .catch((e) => { console.error('[arrecadacao] card da doação', d.id_doacao, e.message); });
      }
    }
  }
  await notificacaoService.notificarCampanha(idEntra, { link: r.idGrupo ? `/mensagens/g/${r.idGrupo}` : linkSorteio(idCampanha), detalhe: `entrou-${r.equipe}` });
  if (c.status === 'EM_ANDAMENTO') tempoReal.publicarTodos('arrecadacao', { campanha: idCampanha });
  return { ok: true, equipe: r.equipe, info, sai, entra };
}

/**
 * A revelação do sorteio para uma pessoa: todo mundo na ordem em que os nomes aparecem, as duas equipes, a
 * equipe dela e o grupo da equipe (com a campanha em andamento). null se a campanha não teve sorteio.
 */
async function revelacao(idCampanha, idUsuario) {
  const c = await campanhaModel.buscarPorId(idCampanha);
  if (!c || c.tipo !== 'ARRECADACAO' || !c.equipes_sorteadas_em) return null;
  const [lista, doado] = await Promise.all([arrecadacaoModel.sorteados(idCampanha), arrecadacaoModel.kgPorPessoa(idCampanha)]);
  const pessoas = lista.map((p) => ({
    id: p.id_usuario, nome: p.nome, curto: doisNomes(p.nome), usuario: p.usuario, foto: p.foto_perfil || null,
    equipe: p.equipe, ordem: p.ordem, eu: p.id_usuario === idUsuario,
    doouTxt: doado.get(p.id_usuario) ? formatarKg(doado.get(p.id_usuario)) : null, // já doou (conta para a equipe)
  }));
  const equipes = EQUIPES_SORTEIO.map((info) => ({ ...info, pessoas: pessoas.filter((p) => p.equipe === info.chave) }));
  const eu = pessoas.find((p) => p.eu);
  const idGrupo = eu && c.status === 'EM_ANDAMENTO' ? await arrecadacaoModel.grupoDaEquipe(idCampanha, eu.equipe) : null;
  return { campanha: c, pessoas, equipes, minha: eu ? anjoInfo(eu.equipe) : null, euDoei: eu ? eu.doouTxt : null, algumDoou: pessoas.some((p) => p.doouTxt), idGrupo };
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

  const p = c.equipes_sorteadas_em ? null : await previa();
  if (p && p.equipes.length < 2) return { ok: false, motivo: 'POUCAS_EQUIPES' };
  const equipes = p
    ? p.equipes.map((e) => ({
      setor: e.setor,
      membros: e.membros,
      ids: p.ids.get(e.setor) || [],
      nomeGrupo: nomeGrupo(e.info),
      boasVindas: boasVindas(e.info, e.membros),
    }))
    : equipesDoSorteio((await arrecadacaoModel.sorteados(idCampanha)).map((s) => ({ id: s.id_usuario, equipe: s.equipe })));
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
  return { ok: true, equipes, semSetor: p ? p.semSetor : 0 };
}

// Totais por setor (kg, doações, quem doou, kg por pessoa) e da campanha
async function resumo(idCampanha) {
  const [linhas, t] = await Promise.all([arrecadacaoModel.resumoEquipes(idCampanha), arrecadacaoModel.totais(idCampanha)]);
  const ordem = [...EQUIPES_SORTEIO, ...ANJOS].map((s) => s.chave);
  const equipes = linhas
    .map((e) => ({
      ...e,
      info: anjoInfo(e.setor),
      kgTxt: formatarKg(e.kg),
      porPessoaTxt: formatarKg(e.membros ? e.kg / e.membros : 0),
    }))
    .sort((a, b) => ordem.indexOf(a.setor) - ordem.indexOf(b.setor));
  return { equipes, ...t, kgTxt: formatarKg(t.kg), kgSemSetorTxt: formatarKg(t.kg_sem_setor) };
}

// Ranking: anjos pelo kg por pessoa; Equipe A x Equipe B (sorteadas do mesmo tamanho) pelo kg arrecadado
// (a conta, pura e testada, fica em config/arrecadacao.js → rankear)
async function ranking(idCampanha, idUsuario = null) {
  const [r, c] = await Promise.all([resumo(idCampanha), campanhaModel.buscarPorId(idCampanha)]);
  const minha = idUsuario && c ? await equipeDe(c, idUsuario) : null;
  const total = !!(c && c.equipes_sorteadas_em);
  return { equipes: rankear(r.equipes, minha, { total }), total, kgTxt: r.kgTxt, kg_sem_setor: r.kg_sem_setor, kgSemSetorTxt: r.kgSemSetorTxt };
}

function enfeitar(d) {
  return { ...d, info: anjoInfo(d.setor), kgTxt: formatarKg(d.kg), itensTxt: itensTexto(d.itens) };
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
  const anjo = await equipeDe(c, me);
  const setor = anjo && (await arrecadacaoModel.buscarEquipe(c.id_campanha, anjo)) ? anjo : null;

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
  anterior = anjoDe(anterior); novo = anjoDe(novo); // Copa ↔ Recepção: o mesmo anjo, nada muda
  if ((anterior || null) === (novo || null)) return;
  const c = await campanhaModel.buscarAtiva();
  if (!c || c.tipo !== 'ARRECADACAO' || c.equipes_sorteadas_em) return; // equipe sorteada não depende do setor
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
  await recontar(c.id_campanha);
  tempoReal.publicarTodos('arrecadacao', { campanha: c.id_campanha });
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
  const chave = await equipeDe(campanha, idUsuario);
  const equipe = chave ? await arrecadacaoModel.buscarEquipe(id, chave) : null;
  const [minhas, recentes, t, rk] = await Promise.all([
    doacoes(id, { idUsuario, limite: 30 }),
    doacoes(id, { limite: 24 }),
    arrecadacaoModel.totais(id),
    ranking(id, idUsuario),
  ]);
  const meuKg = minhas.reduce((s, d) => s + d.kg, 0);
  return {
    aberta: campanha.status === 'EM_ANDAMENTO',
    sorteio: campanha.equipes_sorteadas_em ? linkSorteio(id) : null,
    setor: equipe ? anjoInfo(equipe.setor) : null,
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

// Faixa do grupo do anjo no Direct (posição no ranking e quanto falta), ou null fora da arrecadação
async function faixaDoAnjo(idUsuario) {
  const c = await campanhaModel.buscarAtiva();
  if (!c || c.tipo !== 'ARRECADACAO') return null;
  return situacaoDoAnjo((await ranking(c.id_campanha, idUsuario)).equipes);
}

/**
 * Campanha já em andamento quando setores foram juntados (JUNTAR em config/setores.js): o anjo do setor
 * pequeno entra no outro (grupo, doações e posts), o grupo junto ganha o nome novo e um aviso. Idempotente.
 */
async function juntarAnjos() {
  const c = await campanhaModel.buscarAtiva();
  if (!c || c.tipo !== 'ARRECADACAO' || c.equipes_sorteadas_em) return [];
  const feitos = [];
  for (const [de, para] of Object.entries(JUNTAR)) {
    const info = anjoInfo(para);
    const r = await arrecadacaoModel.juntarEquipes(c.id_campanha, de, para, nomeGrupo(info));
    if (!r) continue;
    feitos.push(r);
    if (r.idGrupoAntigo && r.apagouAntigo) r.movidos.forEach((id) => tempoReal.publicar(id, 'grupo', { acao: 'saiu', id_grupo: r.idGrupoAntigo }));
    r.movidos.forEach((id) => tempoReal.publicar(id, 'grupo', { acao: 'novo', id_grupo: r.idGrupo, nome: nomeGrupo(info) }));
    if (r.idGrupo) await avisarEquipe(r.idGrupo, `${porChave(de).nome} entrou neste anjo: agora é o Anjo ${info.nome}`);
  }
  if (feitos.length) {
    await recontar(c.id_campanha);
    tempoReal.publicarTodos('arrecadacao', { campanha: c.id_campanha });
  }
  return feitos;
}

module.exports = { previa, iniciar, sortearEquipes, listaDeEspera, substituir, revelacao, linkSorteio, resumo, ranking, doacoes, doar, apagarDoacao, sincronizarSetor, painelDe, juntarAnjos, faixaDoAnjo };
