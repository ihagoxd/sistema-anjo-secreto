'use strict';

/**
 * Regras do Mural (rede social interna).
 */
const postModel = require('../models/post.model');
const usuarioModel = require('../models/usuario.model');
const videoService = require('./video.service');
const tempoReal = require('./tempoReal.service');
const notificacaoService = require('./notificacao.service');
const { extrair } = require('../config/mencoes');
const { apagarUpload } = require('../config/upload');

const LIMITE_TEXTO = 1000;

// Notifica cada pessoa @mencionada no texto (menos o próprio autor).
async function notificarMencoes(texto, idAtor, idPost) {
  const usernames = extrair(texto);
  if (!usernames.length) return;
  const alvos = await usuarioModel.resolverMencoes(usernames);
  for (const u of alvos) await notificacaoService.notificarMencao(u.id_usuario, idAtor, idPost, texto);
}

// ---------- Enquetes (como no WhatsApp) ----------
const ENQ_MIN = 2;
const ENQ_MAX = 10;
const ENQ_OPCAO_MAX = 100;
const ENQ_PERGUNTA_MAX = 200;

function limparPergunta(p) {
  return String(p || '').trim().replace(/\s+/g, ' ').slice(0, ENQ_PERGUNTA_MAX);
}

// Normaliza a enquete vinda do formulário: pergunta obrigatória, opções sem vazias/repetidas, no máximo 10.
function normalizarEnquete(bruto) {
  if (!bruto) return { ok: true, enquete: null };
  const lista = (Array.isArray(bruto.opcoes) ? bruto.opcoes : [bruto.opcoes])
    .map((o) => String(o || '').trim().replace(/\s+/g, ' ').slice(0, ENQ_OPCAO_MAX)).filter(Boolean);
  const unicas = [];
  lista.forEach((o) => { if (!unicas.some((u) => u.toLowerCase() === o.toLowerCase())) unicas.push(o); });
  const pergunta = limparPergunta(bruto.pergunta);
  if (!unicas.length && !pergunta) return { ok: true, enquete: null };
  if (!pergunta) return { ok: false, motivo: 'ENQUETE_SEM_PERGUNTA' };
  if (unicas.length < ENQ_MIN) return { ok: false, motivo: 'ENQUETE_POUCAS' };
  return { ok: true, enquete: { pergunta, opcoes: unicas.slice(0, ENQ_MAX), multipla: !!bruto.multipla } };
}

// Autor edita a pergunta da enquete depois de publicada.
async function editarPergunta(idPost, idUsuario, pergunta) {
  const post = await postModel.buscarPorId(idPost);
  if (!post) return { ok: false, motivo: 'NAO_ENCONTRADO' };
  if (post.id_usuario !== idUsuario) return { ok: false, motivo: 'SEM_PERMISSAO' };
  const p = limparPergunta(pergunta);
  if (!p) return { ok: false, motivo: 'ENQUETE_SEM_PERGUNTA' };
  await postModel.atualizarPergunta(idPost, p);
  return { ok: true, pergunta: p };
}

// Linhas do banco (uma por opção) → objeto pronto para a view/JSON, com porcentagens.
// Resposta única: % sobre o total de votos. Várias respostas: % sobre quem votou (pessoas).
function montarEnquete(linhas) {
  if (!linhas || !linhas.length) return null;
  const multipla = !!linhas[0].enquete_multipla;
  const pessoas = new Set();
  let somaVotos = 0;
  linhas.forEach((l) => { somaVotos += l.votos; (l.votantes || []).forEach((v) => pessoas.add(v.usuario)); });
  const base = multipla ? pessoas.size : somaVotos;
  const opcoes = linhas.map((l) => ({
    id_opcao: l.id_opcao, texto: l.texto, votos: l.votos, votei: !!l.votei,
    votantes: l.votantes || [], pct: base ? Math.round((l.votos / base) * 100) : 0,
  }));
  const votei = opcoes.some((o) => o.votei);
  return { multipla, opcoes, total: pessoas.size, votei, pergunta: linhas[0].enquete_pergunta || null, id_autor: linhas[0].id_autor };
}

// Anexa "enquete" a cada post que tem uma.
async function anexarEnquetes(posts, idUsuarioAtual) {
  const ids = posts.filter((p) => p.tem_enquete).map((p) => p.id_post);
  if (!ids.length) return;
  const linhas = await postModel.listarEnquetesDeVarios(ids, idUsuarioAtual);
  const porPost = {};
  linhas.forEach((l) => { (porPost[l.id_post] = porPost[l.id_post] || []).push(l); });
  posts.forEach((p) => { p.enquete = montarEnquete(porPost[p.id_post]); });
}

async function buscarEnquete(idPost, idUsuarioAtual) {
  return montarEnquete(await postModel.listarEnquetesDeVarios([Number(idPost)], idUsuarioAtual));
}

// Votar/desvotar numa opção. Devolve a enquete atualizada + "votou em" do usuário.
async function votar(idPost, idOpcao, idUsuario) {
  idPost = Number(idPost); idOpcao = Number(idOpcao);
  const op = await postModel.buscarOpcao(idOpcao);
  if (!op || op.id_post !== idPost) return { ok: false, motivo: 'NAO_ENCONTRADA' };
  const atual = await buscarEnquete(idPost, idUsuario);
  if (!atual) return { ok: false, motivo: 'NAO_ENCONTRADA' };
  await postModel.alternarVoto(idPost, idOpcao, idUsuario, atual.multipla);
  const enquete = await buscarEnquete(idPost, idUsuario);
  const votou = await postModel.votoDoUsuario(idPost, idUsuario);
  return { ok: true, enquete, votou };
}

const REACOES = ['❤️', '😂', '😮', '😢', '👏', '🔥'];
const LOCAL_MAX = 120;
function limparLocal(v) {
  const s = String(v || '').trim().replace(/\s+/g, ' ').slice(0, LOCAL_MAX);
  return s || null;
}

// presenteAnjo: a pessoa marcou "Presente de Anjo" antes de publicar → card premium dourado.
// extras: { local, imagens: [caminhos], doacaoKg, doacaoSetor, doacaoItens (post da arrecadação de cestas) } — várias fotos viram carrossel (a 1ª continua em posts.imagem)
async function criarPost(idUsuario, texto, imagemPath, videoPath = null, colaboradorId = null, enqueteBruta = null, presenteAnjo = false, extras = {}) {
  const t = String(texto || '').trim();
  const e = normalizarEnquete(enqueteBruta);
  if (!e.ok) return e;
  const imagens = Array.isArray(extras.imagens) && extras.imagens.length ? extras.imagens.slice(0, 10) : (imagemPath ? [imagemPath] : []);
  imagemPath = imagens[0] || null;
  if (!t && !imagemPath && !videoPath && !e.enquete) return { ok: false, motivo: 'VAZIO' };
  if (t.length > LIMITE_TEXTO) return { ok: false, motivo: 'LONGO' };

  // Colaboradores (post em dupla/trio, "fulano e +N"): valida cada um; inválidos são ignorados.
  const colaboradores = [];
  for (const bruto of String(colaboradorId || '').split(',')) {
    const cid = Number(bruto.trim());
    if (!cid || cid === Number(idUsuario) || colaboradores.includes(cid)) continue;
    const c = await usuarioModel.buscarPorId(cid);
    if (c && c.status === 'APROVADO' && c.ativo && c.tipo_usuario === 'PARTICIPANTE') colaboradores.push(c.id_usuario);
  }

  const novo = await postModel.criar({
    idUsuario, texto: t || null, imagem: imagemPath || null, video: videoPath || null,
    idColaborador: colaboradores[0] || null, enqueteMultipla: !!(e.enquete && e.enquete.multipla),
    enquetePergunta: e.enquete ? e.enquete.pergunta : null,
    presenteAnjo: !!presenteAnjo,
    local: limparLocal(extras.local),
    doacaoKg: extras.doacaoKg || null,
    doacaoSetor: extras.doacaoSetor || null,
    doacaoItens: extras.doacaoItens || null,
  });
  if (imagens.length > 1) await postModel.adicionarMidias(novo.id_post, imagens);
  if (videoPath) {
    // Converte para H.264 MP4 + capa em segundo plano; quando pronto, troca no post e avisa quem está no feed
    videoService.processar(videoPath, async (r) => {
      await postModel.atualizarVideo(novo.id_post, r.video, r.poster);
      tempoReal.publicarTodos('post-video', { id_post: novo.id_post, antigo: videoPath, video: r.video, poster: r.poster });
    });
  }
  if (e.enquete) await postModel.criarOpcoes(novo.id_post, e.enquete.opcoes);
  if (colaboradores.length) {
    await postModel.adicionarColaboradores(novo.id_post, colaboradores);
    for (const cid of colaboradores) await notificacaoService.notificarMencao(cid, idUsuario, novo.id_post, t, 'colab');
  }
  await notificarMencoes(t, idUsuario, novo.id_post);
  return { ok: true, id_post: novo.id_post };
}

// Primeira página / próximas páginas (rolagem infinita). Pede um a mais para saber se há "mais".
// Primeira página do feed menor (abre mais rápido, ao tocar na casinha); as seguintes
// entram sozinhas na rolagem infinita, bem antes de chegar no fim.
const FEED_PRIMEIRA = 8;
const FEED_PAGINA = 12;
async function listarFeed(idUsuarioAtual, antesDe = null, filial = null) {
  const lim = antesDe ? FEED_PAGINA : FEED_PRIMEIRA;
  const rows = await postModel.listarFeed(idUsuarioAtual, lim + 1, antesDe, filial);
  const temMais = rows.length > lim;
  return { posts: rows.slice(0, lim), temMais };
}

function listarNovos(idUsuarioAtual, depois, filial = null) {
  return postModel.listarNovosDesde(idUsuarioAtual, depois, 20, filial);
}

// O dono edita o texto da publicação (escreveu errado, quis completar). Só o texto:
// foto, vídeo e enquete ficam como estão. Quem foi @mencionado só agora é avisado.
async function editarPost(idPost, idUsuario, texto) {
  const post = await postModel.buscarPorId(idPost);
  if (!post) return { ok: false, motivo: 'NAO_ENCONTRADO' };
  if (post.id_usuario !== idUsuario) return { ok: false, motivo: 'SEM_PERMISSAO' };
  const t = String(texto || '').trim();
  if (!t && !post.imagem && !post.video && !post.enquete_pergunta) return { ok: false, motivo: 'VAZIO' };
  if (t.length > LIMITE_TEXTO) return { ok: false, motivo: 'LONGO' };
  const r = await postModel.atualizarTexto(idPost, t || null);
  const antes = new Set(extrair(post.texto || ''));
  const novas = extrair(t).filter((u) => !antes.has(u));
  if (novas.length) {
    const alvos = await usuarioModel.resolverMencoes(novas);
    for (const u of alvos) await notificacaoService.notificarMencao(u.id_usuario, idUsuario, idPost, t);
  }
  return { ok: true, texto: r ? r.texto : t, editado_em: r ? r.editado_em : new Date() };
}

async function buscarPost(idPost, idUsuarioAtual) {
  const post = await postModel.buscarFeedUm(idPost, idUsuarioAtual);
  if (!post) return null;
  post.comentariosLista = montarFios(await postModel.listarComentarios(idPost, idUsuarioAtual));
  return post;
}

// Perfil público: dados do usuário + posts dele.
async function perfilPublico(usuario, idUsuarioAtual) {
  const alvo = await usuarioModel.buscarPorUsuario(usuario);
  if (!alvo || alvo.status !== 'APROVADO') return null;
  const posts = await postModel.listarPorUsuario(alvo.id_usuario, idUsuarioAtual);
  const nota = await usuarioModel.buscarNota(alvo.id_usuario);
  return {
    alvo: {
      id_usuario: alvo.id_usuario, nome: alvo.nome, usuario: alvo.usuario,
      foto_perfil: alvo.foto_perfil, tipo_usuario: alvo.tipo_usuario, bio: alvo.bio, nota,
      data_nascimento: alvo.data_nascimento, criado_em: alvo.criado_em, setor: alvo.setor,
      filial: alvo.filial,
    },
    posts,
  };
}

// Curtir/reagir (toggle). Tocar no coração: curte ❤️ / descurte. Escolher um emoji: reage
// com ele (trocar o emoji só atualiza; repetir o mesmo tira). Retorna estado + total.
async function alternarCurtida(idPost, idUsuario, reacaoPedida = null) {
  const post = await postModel.buscarPorId(idPost);
  if (!post) return { ok: false };
  const reacao = REACOES.includes(reacaoPedida) ? reacaoPedida : null;
  const atual = await postModel.reacaoDe(idPost, idUsuario);
  let curtiu;
  if (reacao) {
    if (atual === reacao) { await postModel.descurtir(idPost, idUsuario); curtiu = false; }
    else {
      await postModel.curtir(idPost, idUsuario, reacao); curtiu = true;
      if (!atual) await notificacaoService.notificarCurtida(post.id_usuario, idUsuario, idPost, post.imagem);
    }
  } else if (atual) {
    await postModel.descurtir(idPost, idUsuario); curtiu = false;
  } else {
    await postModel.curtir(idPost, idUsuario, '❤️'); curtiu = true;
    await notificacaoService.notificarCurtida(post.id_usuario, idUsuario, idPost, post.imagem);
  }
  const total = await postModel.contarCurtidas(idPost);
  // Quem aparece na linha "Curtido por fulano e outras N pessoas": até 3, os outros antes de mim
  const recentes = await postModel.listarCurtidores(idPost, 4, idUsuario);
  const curtidores = recentes.slice(0, 3).map((u) => ({ usuario: u.usuario, nome: u.nome, foto: u.foto_perfil }));
  return {
    ok: true, curtiu, reacao: curtiu ? (reacao || '❤️') : null, total,
    curtidor: curtidores.length ? curtidores[0].usuario : null,
    curtidores,
    reacoesTop: await postModel.reacoesTop(idPost),
  };
}

// Salvar/remover dos salvos (marcador). Só quem salvou vê a lista.
async function alternarSalvo(idPost, idUsuario) {
  const post = await postModel.buscarPorId(idPost);
  if (!post) return { ok: false };
  const ja = await postModel.jaSalvou(idPost, idUsuario);
  if (ja) await postModel.dessalvar(idPost, idUsuario); else await postModel.salvar(idPost, idUsuario);
  return { ok: true, salvo: !ja };
}
function listarSalvos(idUsuario) {
  return postModel.listarSalvosPor(idUsuario);
}
function locaisSugeridos(idUsuario) {
  return postModel.locaisSugeridos(idUsuario);
}

// Quem curtiu o post (para a folha "Curtidas").
async function listarCurtidores(idPost) {
  const post = await postModel.buscarPorId(idPost);
  if (!post) return null;
  return postModel.listarCurtidores(idPost);
}

// Repostar/desfazer (toggle). Retorna estado + total. Notifica o autor original.
async function alternarRepost(idPost, idUsuario) {
  const post = await postModel.buscarPorId(idPost);
  if (!post) return { ok: false };
  const jah = await postModel.jaRepostou(idPost, idUsuario);
  if (jah) {
    await postModel.desfazerRepost(idPost, idUsuario);
  } else {
    await postModel.repostar(idPost, idUsuario);
    await notificacaoService.notificarRepost(post.id_usuario, idUsuario, idPost, post.imagem);
  }
  const total = await postModel.contarReposts(idPost);
  return { ok: true, repostou: !jah, total };
}

function listarRepostados(idAutor, idUsuarioAtual) {
  return postModel.listarRepostadosPor(idAutor, idUsuarioAtual);
}

// Comentário: texto, foto ou os dois. Se a validação falhar, a foto já gravada é apagada.
// Comentários em fio: os de cima (sem responde_a) levam suas respostas em "respostas".
function montarFios(lista) {
  const raizes = [];
  const porId = {};
  (lista || []).forEach((c) => { c.respostas = []; porId[c.id_comentario] = c; });
  (lista || []).forEach((c) => {
    const pai = c.responde_a && porId[c.responde_a];
    if (pai) pai.respostas.push(c); else raizes.push(c);
  });
  return raizes;
}

// Curtir/descurtir um comentário (alterna). Avisa o autor só ao curtir.
async function alternarCurtidaComentario(idComentario, idUsuario) {
  const c = await postModel.buscarComentario(idComentario);
  if (!c) return { ok: false };
  let curtiu;
  if (await postModel.jaCurtiuComentario(idComentario, idUsuario)) {
    await postModel.descurtirComentario(idComentario, idUsuario); curtiu = false;
  } else {
    await postModel.curtirComentario(idComentario, idUsuario); curtiu = true;
    await notificacaoService.notificarCurtidaComentario(c.id_usuario, idUsuario, c.id_post, idComentario);
  }
  return { ok: true, curtiu, total: await postModel.contarCurtidasComentario(idComentario) };
}

async function comentar(idPost, idUsuario, texto, imagemPath = null, respondeA = null) {
  const falha = (motivo) => { if (imagemPath) apagarUpload(imagemPath); return { ok: false, motivo }; };
  const post = await postModel.buscarPorId(idPost);
  if (!post) return falha('NAO_ENCONTRADO');
  const t = String(texto || '').trim();
  if (!t && !imagemPath) return falha('VAZIO');
  if (t.length > 500) return falha('LONGO');
  // Resposta: só a comentário DESTE post; responder uma resposta cai no mesmo fio (um nível, como no Instagram)
  let pai = null;
  if (respondeA) {
    const c = await postModel.buscarComentario(Number(respondeA));
    if (c && c.id_post === Number(idPost)) pai = c.responde_a ? await postModel.buscarComentario(c.responde_a) : c;
  }
  let novo;
  try {
    novo = await postModel.adicionarComentario(idPost, idUsuario, t || null, imagemPath, pai ? pai.id_comentario : null);
  } catch (e) {
    if (imagemPath) apagarUpload(imagemPath); // não deixa a foto órfã no disco se o banco recusar
    throw e;
  }
  // Prévia da notificação: o texto; se veio só a foto, "Foto". Miniatura: a do post, senão a do comentário.
  await notificacaoService.notificarComentario(post.id_usuario, idUsuario, idPost, t || 'Foto', post.imagem || imagemPath);
  if (pai && pai.id_usuario !== idUsuario && pai.id_usuario !== post.id_usuario) {
    await notificacaoService.notificarResposta(pai.id_usuario, idUsuario, idPost, t || 'Foto', post.imagem || imagemPath);
  }
  await notificarMencoes(t, idUsuario, idPost);
  return { ok: true, idComentario: novo.id_comentario, texto: t || null, imagem: imagemPath, responde_a: pai ? pai.id_comentario : null };
}

function listarComentarios(idPost, eu = null) {
  return postModel.listarComentarios(idPost, eu);
}

// Remover post (dono ou admin). Apaga a imagem do disco.
async function removerPost(idPost, idUsuario, ehAdmin) {
  const post = await postModel.buscarPorId(idPost);
  if (!post) return { ok: false, motivo: 'NAO_ENCONTRADO' };
  if (post.id_usuario !== idUsuario && !ehAdmin) return { ok: false, motivo: 'SEM_PERMISSAO' };
  // Post da doação: a doação sai junto. Com a campanha já encerrada (e sem ser admin) o resultado
  // fica como está e só o post some.
  const doacao = await require('../models/arrecadacao.model').doacaoDoPost(Number(idPost));
  if (doacao) {
    const r = await require('./arrecadacao.service').apagarDoacao(doacao.id_doacao, { me: idUsuario, admin: !!ehAdmin });
    if (r.ok) return { ok: true, doacao: true };
  }
  if (post.imagem) apagarUpload(post.imagem);
  if (post.video) apagarUpload(post.video);
  (await postModel.listarMidias(idPost)).forEach(apagarUpload); // fotos do carrossel
  // Fotos dos comentários somem junto (o banco apaga as linhas em cascata; o disco não)
  (await postModel.listarImagensComentarios(idPost)).forEach(apagarUpload);
  await postModel.remover(idPost);
  return { ok: true };
}

// Quem pode apagar um comentário: quem comentou, o DONO do post (modera o que não gostou) ou o admin.
async function removerComentario(idComentario, idUsuario, ehAdmin) {
  const c = await postModel.buscarComentario(idComentario);
  if (!c) return { ok: false, motivo: 'NAO_ENCONTRADO' };
  let pode = c.id_usuario === idUsuario || ehAdmin;
  if (!pode) {
    const post = await postModel.buscarPorId(c.id_post);
    pode = !!(post && post.id_usuario === idUsuario);
  }
  if (!pode) return { ok: false, motivo: 'SEM_PERMISSAO' };
  await postModel.removerComentario(idComentario);
  if (c.imagem) apagarUpload(c.imagem);
  return { ok: true, idPost: c.id_post };
}

module.exports = {
  montarFios,
  LIMITE_TEXTO,
  criarPost, editarPost, listarFeed, listarNovos, buscarPost, perfilPublico,
  alternarCurtida, listarCurtidores, alternarRepost, listarRepostados, comentar, listarComentarios,
  alternarSalvo, listarSalvos, locaisSugeridos, REACOES,
  removerPost, removerComentario, alternarCurtidaComentario,
  anexarEnquetes, buscarEnquete, votar, montarEnquete, editarPergunta,
};
