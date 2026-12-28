'use strict';

const postService = require('../services/post.service');
const postModel = require('../models/post.model');
const usuarioModel = require('../models/usuario.model');
const preferenciaService = require('../services/preferencia.service');
const storyService = require('../services/story.service');
const campanhaService = require('../services/campanha.service');
const arrecadacaoModel = require('../models/arrecadacao.model');
const { formatarKg, prazoInfo, diaISO, ITENS: ITENS_CESTA, NATAL: NATAL_CESTA, ITENS_DOACAO } = require('../config/arrecadacao');
const { apagarUpload } = require('../config/upload');
const temaService = require('../services/tema.service');
const geoService = require('../services/geo.service');
const tempoReal = require('../services/tempoReal.service');
const render = require('../services/render.service');
const destaqueService = require('../services/destaque.service');
const { montarGostos } = require('../config/gostos');
const { porChave: filialPorChave, chaveValida: chaveFilial, PADRAO: FILIAL_PADRAO } = require('../config/filiais');

function ehAdmin(req) {
  return req.session.usuario.tipo_usuario === 'ADMINISTRADOR';
}

// Agrupa os comentários por post e anexa a cada post.
function anexarComentarios(posts, comentarios) {
  const porPost = {};
  comentarios.forEach((c) => { (porPost[c.id_post] = porPost[c.id_post] || []).push(c); });
  posts.forEach((p) => { p.comentariosLista = postService.montarFios(porPost[p.id_post] || []); });
}

// Marca em cada post se o AUTOR tem story ativo (anel no avatar do card).
function anotarStories(posts, aneis) {
  posts.forEach((p) => {
    p.temStory = !!aneis[p.id_usuario];
    p.storyVisto = !!(aneis[p.id_usuario] && aneis[p.id_usuario].tudoVisto);
  });
}

// Tudo que um card precisa para renderizar: comentários, enquetes e anéis de story.
async function prepararPosts(posts, me) {
  if (!posts.length) return;
  const comentarios = await postModel.listarComentariosDeVarios(posts.map((p) => p.id_post), me);
  anexarComentarios(posts, comentarios);
  await postService.anexarEnquetes(posts, me);
  anotarStories(posts, await storyService.resumoAneis(me));
}

// HTML de uma lista de cards (sem layout) — rolagem infinita, posts novos, publicação por AJAX.
function htmlDePosts(req, res, posts) {
  return new Promise((resolve, reject) => {
    res.render('feed/_post', { layout: false, posts }, (err, html) => (err ? reject(err) : resolve(html)));
  });
}

// Aba da cidade no feed: ?f=CHAVE da filial (sem f ou inválido = Geral, todas as filiais)
function filialDoPedido(req) {
  return chaveFilial(req.query.f);
}

// Rolagem infinita: próxima página (JSON com o HTML dos cards mais antigos que "antes").
async function getMais(req, res, next) {
  try {
    const me = req.session.usuario.id_usuario;
    const antes = parseInt(req.query.antes, 10) || 0;
    if (!antes) return res.json({ html: '', temMais: false, ultimoId: 0 });
    const { posts, temMais } = await postService.listarFeed(me, antes, filialDoPedido(req));
    await prepararPosts(posts, me);
    const html = await htmlDePosts(req, res, posts);
    res.json({ html, temMais, ultimoId: posts.length ? posts[posts.length - 1].id_post : antes });
  } catch (err) {
    next(err);
  }
}

// Feed ao vivo: cards dos posts publicados depois de "depois" (entram no topo sem recarregar).
async function getNovos(req, res, next) {
  try {
    const me = req.session.usuario.id_usuario;
    const depois = parseInt(req.query.depois, 10) || 0;
    const posts = await postService.listarNovos(me, depois, filialDoPedido(req));
    await prepararPosts(posts, me);
    const html = await htmlDePosts(req, res, posts);
    res.json({ html, ids: posts.map((p) => p.id_post), maiorId: posts.length ? posts[0].id_post : depois });
  } catch (err) {
    next(err);
  }
}

async function getFeed(req, res, next) {
  try {
    const me = req.session.usuario.id_usuario;
    // Duas abas, como o Para você / Seguindo do Instagram: Geral (todas as filiais) e a cidade da pessoa.
    // ?f=OUTRA abre o feed de outra cidade (tocar na cidade de um post): a segunda aba vira ela, sem o compositor.
    const eu = await usuarioModel.buscarPorId(me);
    const minhaFilial = (eu && eu.filial) || FILIAL_PADRAO;
    const filial = filialDoPedido(req);
    const abaFilial = filialPorChave(filial || minhaFilial);
    const feedAba = { filial, geral: !filial, cidade: abaFilial, minha: !filial || filial === minhaFilial };
    const { posts, temMais } = await postService.listarFeed(me, null, filial);
    await prepararPosts(posts, me);
    let equipe = await usuarioModel.listarAprovados(me, 30);
    // Anéis dos stories (estilo Instagram): dourado = tem story não visto; cinza = sem story ou tudo visto
    const aneis = await storyService.resumoAneis(me);
    equipe = equipe.map((u) => ({
      ...u,
      temStory: !!aneis[u.id_usuario],
      storyVisto: !!(aneis[u.id_usuario] && aneis[u.id_usuario].tudoVisto),
      storyUltimo: aneis[u.id_usuario] ? new Date(aneis[u.id_usuario].ultimo).getTime() : 0,
    }));
    const sugestoes = equipe.slice(0, 5); // sidebar segue em ordem alfabética
    // Fileira de stories, como no Instagram: (0) story não visto, com o MAIS RECENTE na
    // frente; (1) quem deixou uma NOTA hoje (mesmo sem story novo); (2) story já visto,
    // do mais recente pro mais antigo; (3) o resto, em ordem alfabética.
    const pesoFila = (u) => {
      if (u.temStory && !u.storyVisto) return 0;
      if (u.nota) return 1;
      if (u.temStory) return 2;
      return 3;
    };
    equipe.sort((a, b) => {
      const ka = pesoFila(a), kb = pesoFila(b);
      if (ka !== kb) return ka - kb;
      return b.storyUltimo - a.storyUltimo;
    });
    const meuAnel = aneis[me] || null;
    // Arrecadação de cestas em andamento: card no topo do feed com o prazo (contagem regressiva), a cesta, o total e o atalho para doar
    const campanha = await campanhaService.buscarCampanhaAtiva();
    const arrFeed = campanha && campanha.tipo === 'ARRECADACAO'
      ? {
        kgTxt: formatarKg((await arrecadacaoModel.totais(campanha.id_campanha)).kg),
        prazo: prazoInfo(campanha.prazo, diaISO(campanha.criado_em)),
        itens: ITENS_CESTA,
        natal: NATAL_CESTA,
        itensDoacao: ITENS_DOACAO,
      }
      : null;
    // (o tutorial passo a passo é decidido no contextoApp e marcado no layout)
    res.render('feed/index', {
      titulo: 'Feed',
      feedAba,
      arrFeed,
      posts,
      limite: postService.LIMITE_TEXTO,
      equipe,
      sugestoes,
      tenhoStory: !!meuAnel,
      temMais,
      ultimoId: posts.length ? posts[posts.length - 1].id_post : 0,
    });
  } catch (err) {
    next(err);
  }
}

// Publicar pelo compositor com "Doação para as cestas": registra a doação, que cria o post dourado
async function publicarDoacao(req, res, next, imagens, video) {
  const [foto, ...sobras] = imagens;
  sobras.forEach(apagarUpload); // a doação leva uma foto só
  if (video) apagarUpload(video);
  const ERROS = {
    SEM_CAMPANHA: 'Nenhuma arrecadação em andamento agora.',
    FOTO: 'Coloque a foto do que você doou.',
    KG: 'Toque no que você doou e coloque os kg.',
  };
  const me = req.session.usuario.id_usuario;
  const fetch = (req.get('x-requested-with') || '') === 'fetch';
  try {
    const arrecadacaoService = require('../services/arrecadacao.service');
    const corpo = { ...req.body, observacao: req.body.texto, legenda: req.body.texto };
    const r = await arrecadacaoService.doar(me, corpo, foto || null);
    if (!r.ok || !r.doacao.id_post) {
      if (foto && !r.ok) apagarUpload(foto);
      const erro = r.ok ? 'A doação foi registrada, mas o post não saiu. Veja no seu painel.' : (ERROS[r.motivo] || 'Não foi possível registrar a doação.');
      if (fetch) return res.status(400).json({ ok: false, erro });
      req.session.flash = { erro };
      return res.redirect('/feed');
    }
    if (!fetch) { req.session.flash = { sucesso: `Doação de ${r.doacao.kgTxt} registrada.` }; return res.redirect('/feed'); }
    const post = await postService.buscarPost(r.doacao.id_post, me);
    anotarStories([post], await storyService.resumoAneis(me));
    return res.render('feed/_post', { layout: false, posts: [post] }, (err, html) => {
      if (err) return next(err);
      res.json({ ok: true, id_post: post.id_post, html, msg: `Doação de ${r.doacao.kgTxt} registrada` });
    });
  } catch (err) {
    if (foto) apagarUpload(foto);
    next(err);
  }
}

async function postCriar(req, res, next) {
  try {
    const um = (campo) => {
      const f = (req.files && req.files[campo] && req.files[campo][0]) || null;
      return f ? '/uploads/' + f.filename : null;
    };
    // Enquete (opcional): opções vêm como enquete_opcao[] (multer) ou enquete_opcao
    const opcoes = req.body['enquete_opcao[]'] || req.body.enquete_opcao || null;
    const enquete = (opcoes || req.body.enquete_pergunta)
      ? { pergunta: req.body.enquete_pergunta, opcoes: opcoes || [], multipla: req.body.enquete_multipla === '1' }
      : null;
    // Várias fotos (carrossel, até 10) + localização opcional
    const imagens = (req.files && req.files.imagem ? req.files.imagem : []).map((f) => '/uploads/' + f.filename);
    // "Doação para as cestas" ligada: o post vira a doação (a 1ª foto + os kg de cada item + a legenda)
    if (req.body.doacao === '1') return publicarDoacao(req, res, next, imagens, um('video'));
    const r = await postService.criarPost(req.session.usuario.id_usuario, req.body.texto, um('imagem'), um('video'), req.body.colaborador || null, enquete, req.body.presente_anjo === '1', { local: req.body.local, imagens });
    const ERROS = {
      LONGO: 'Texto longo demais.',
      ENQUETE_POUCAS: 'A enquete precisa de pelo menos 2 opções.',
      ENQUETE_SEM_PERGUNTA: 'Escreva a pergunta da enquete.',
    };
    if (r.ok) tempoReal.publicarTodos('post-novo', { id_post: r.id_post, de: req.session.usuario.id_usuario }, req.session.usuario.id_usuario);
    // Publicação fluida (AJAX): devolve o card do post pronto para entrar no topo do mural
    if ((req.get('x-requested-with') || '') === 'fetch') {
      if (!r.ok) return res.status(400).json({ ok: false, erro: ERROS[r.motivo] || 'Escreva algo ou adicione uma foto.' });
      const me = req.session.usuario.id_usuario;
      const post = await postService.buscarPost(r.id_post, me);
      anotarStories([post], await storyService.resumoAneis(me));
      await postService.anexarEnquetes([post], me);
      return res.render('feed/_post', { layout: false, posts: [post] }, (err, html) => {
        if (err) return next(err);
        res.json({ ok: true, id_post: r.id_post, html });
      });
    }
    if (!r.ok) req.session.flash = { erro: ERROS[r.motivo] || 'Escreva algo ou adicione uma foto.' };
    else req.session.flash = { sucesso: 'Publicado.' };
    res.redirect('/feed');
  } catch (err) {
    next(err);
  }
}

// Dono edita o texto do post (AJAX → JSON; sem JS, volta com aviso).
async function postEditarTexto(req, res, next) {
  try {
    const r = await postService.editarPost(Number(req.params.id_post), req.session.usuario.id_usuario, req.body.texto);
    const ERROS = { VAZIO: 'A publicação não pode ficar sem nada: escreva algo.', LONGO: 'Texto longo demais.', SEM_PERMISSAO: 'Só quem publicou pode editar.', NAO_ENCONTRADO: 'Publicação não encontrada.' };
    const viaFetch = (req.get('x-requested-with') || '') === 'fetch';
    if (!r.ok) {
      const status = r.motivo === 'SEM_PERMISSAO' ? 403 : r.motivo === 'NAO_ENCONTRADO' ? 404 : 400;
      if (viaFetch) return res.status(status).json({ ok: false, erro: ERROS[r.motivo] || 'Não foi possível editar.' });
      req.session.flash = { erro: ERROS[r.motivo] || 'Não foi possível editar.' };
      return res.redirect(req.get('Referer') || '/feed');
    }
    if (viaFetch) return res.json({ ok: true, texto: r.texto, editado_em: r.editado_em });
    req.session.flash = { sucesso: 'Publicação editada.' };
    res.redirect(req.get('Referer') || '/feed');
  } catch (err) {
    next(err);
  }
}

// Curtir/reagir (AJAX → JSON). body.reacao opcional (😂 😮 😢 👏 🔥); sem ela é o coração.
async function postCurtir(req, res, next) {
  try {
    const r = await postService.alternarCurtida(req.params.id_post, req.session.usuario.id_usuario, req.body && req.body.reacao);
    if (!r.ok) return res.status(404).json({ erro: 'Post não encontrado.' });
    res.json({ curtiu: r.curtiu, reacao: r.reacao, total: r.total, curtidor: r.curtidor, curtidores: r.curtidores, reacoesTop: r.reacoesTop });
  } catch (err) {
    next(err);
  }
}

// Salvar/remover dos salvos (AJAX → JSON).
async function postSalvar(req, res, next) {
  try {
    const r = await postService.alternarSalvo(req.params.id_post, req.session.usuario.id_usuario);
    if (!r.ok) return res.status(404).json({ erro: 'Post não encontrado.' });
    res.json({ salvo: r.salvo });
  } catch (err) {
    next(err);
  }
}

// Localização: sugestões (JSON) e "usar minha localização" (lat/lon → nome do lugar).
async function getLocais(req, res, next) {
  try {
    res.json({ locais: await postService.locaisSugeridos(req.session.usuario.id_usuario) });
  } catch (err) {
    next(err);
  }
}
async function getLocalReverso(req, res, next) {
  try {
    const nome = await geoService.nomeDoLugar(req.query.lat, req.query.lon);
    res.json({ nome: nome || null });
  } catch (err) {
    next(err);
  }
}

// Quem curtiu (AJAX → JSON) — alimenta a folha "Curtidas" do post.
async function getCurtidas(req, res, next) {
  try {
    const lista = await postService.listarCurtidores(req.params.id_post);
    if (!lista) return res.status(404).json({ erro: 'Post não encontrado.' });
    res.json(lista);
  } catch (err) {
    next(err);
  }
}

// Enquete: votar/desvotar (AJAX → JSON) e consultar (folha "Ver votos").
async function postVotar(req, res, next) {
  try {
    const r = await postService.votar(req.params.id_post, req.body.id_opcao, req.session.usuario.id_usuario);
    if (!r.ok) return res.status(404).json({ ok: false, erro: 'Enquete não encontrada.' });
    res.json({ ok: true, enquete: r.enquete, votou: r.votou, me: req.session.usuario.id_usuario });
  } catch (err) {
    next(err);
  }
}
// Autor edita a pergunta da enquete (AJAX → JSON).
async function postEnquetePergunta(req, res, next) {
  try {
    const r = await postService.editarPergunta(Number(req.params.id_post), req.session.usuario.id_usuario, req.body.pergunta);
    if (!r.ok) return res.status(r.motivo === 'SEM_PERMISSAO' ? 403 : 400).json({ ok: false });
    res.json({ ok: true, pergunta: r.pergunta });
  } catch (err) {
    next(err);
  }
}
async function getEnquete(req, res, next) {
  try {
    const e = await postService.buscarEnquete(req.params.id_post, req.session.usuario.id_usuario);
    if (!e) return res.status(404).json({ ok: false });
    res.json({ ok: true, enquete: e });
  } catch (err) {
    next(err);
  }
}

// Repostar/desfazer (AJAX → JSON).
async function postRepost(req, res, next) {
  try {
    const r = await postService.alternarRepost(req.params.id_post, req.session.usuario.id_usuario);
    if (!r.ok) return res.status(404).json({ erro: 'Post não encontrado.' });
    res.json({ repostou: r.repostou, total: r.total });
  } catch (err) {
    next(err);
  }
}

async function postComentar(req, res, next) {
  try {
    // Foto opcional do comentário (multipart; já conferida e otimizada pelo upload)
    const f = req.files && req.files.imagem && req.files.imagem[0];
    const imagem = f ? '/uploads/' + f.filename : null;
    const r = await postService.comentar(req.params.id_post, req.session.usuario.id_usuario, req.body.texto, imagem, req.body.responde_a || null);
    // Pedido via AJAX (comentário inline no feed): responde em JSON, sem recarregar.
    const querJson = req.xhr || (req.get('Accept') || '').includes('application/json');
    if (querJson) {
      if (!r.ok) return res.status(400).json({ ok: false, erro: r.motivo === 'LONGO' ? 'Comentário longo demais.' : 'Escreva algo ou escolha uma foto.' });
      const u = req.session.usuario;
      return res.json({
        ok: true,
        comentario: {
          id_comentario: r.idComentario,
          responde_a: r.responde_a || null,
          texto: r.texto,
          imagem: r.imagem,
          id_usuario: u.id_usuario,
          nome: u.nome,
          usuario: u.usuario,
          foto_perfil: u.foto_perfil || null,
          votou: await postModel.votoDoUsuario(Number(req.params.id_post), u.id_usuario),
        },
      });
    }
    if (!r.ok) req.session.flash = { erro: 'Não foi possível comentar.' };
    res.redirect(req.get('Referer') || '/feed');
  } catch (err) {
    next(err);
  }
}

async function postRemover(req, res, next) {
  try {
    const r = await postService.removerPost(req.params.id_post, req.session.usuario.id_usuario, ehAdmin(req));
    req.session.flash = r.ok ? { sucesso: r.doacao ? 'Doação removida da arrecadação.' : 'Publicação removida.' } : { erro: 'Não foi possível remover.' };
    res.redirect(req.get('Referer') || '/feed');
  } catch (err) {
    next(err);
  }
}

// Coração do comentário (AJAX → JSON { curtiu, total })
async function postCurtirComentario(req, res, next) {
  try {
    const r = await postService.alternarCurtidaComentario(Number(req.params.id_comentario), req.session.usuario.id_usuario);
    if (!r.ok) return res.status(404).json({ ok: false });
    res.json(r);
  } catch (err) {
    next(err);
  }
}

async function postRemoverComentario(req, res, next) {
  try {
    const r = await postService.removerComentario(req.params.id_comentario, req.session.usuario.id_usuario, ehAdmin(req));
    if ((req.get('x-requested-with') || '') === 'fetch') {
      if (!r.ok) return res.status(r.motivo === 'SEM_PERMISSAO' ? 403 : 404).json({ ok: false });
      return res.json({ ok: true });
    }
    if (!r.ok) req.session.flash = { erro: 'Não foi possível remover o comentário.' };
    res.redirect(req.get('Referer') || '/feed');
  } catch (err) {
    next(err);
  }
}

async function getPost(req, res, next) {
  try {
    const post = await postService.buscarPost(req.params.id_post, req.session.usuario.id_usuario);
    if (!post) {
      if ((req.get('x-requested-with') || '') === 'fetch') return res.status(404).json({ ok: false });
      req.session.flash = { erro: 'Publicação não encontrada.' };
      return res.redirect('/feed');
    }
    anotarStories([post], await storyService.resumoAneis(req.session.usuario.id_usuario));
    await postService.anexarEnquetes([post], req.session.usuario.id_usuario);
    // Aberta por cima da pesquisa (fetch): só o card pronto, sem a página em volta
    if ((req.get('x-requested-with') || '') === 'fetch') {
      const html = await render.partial('postUnico', Object.assign({}, res.locals, { posts: [post], detalhe: true }));
      return res.json({ ok: true, html });
    }
    res.render('feed/post', { titulo: 'Publicação', posts: [post], detalhe: true });
  } catch (err) {
    next(err);
  }
}

async function renderPerfil(req, res, aba) {
  const me = req.session.usuario.id_usuario;
  const dados = await postService.perfilPublico(req.params.usuario, me);
  if (!dados) {
    req.session.flash = { erro: 'Perfil não encontrado.' };
    return res.redirect('/feed');
  }
  let posts = dados.posts;
  let gostos = null;
  let fotosGosta = null;
  let gostosTema = null;
  if (aba === 'gostos') {
    const [prefs, fotos, gt] = await Promise.all([
      preferenciaService.buscarPreferenciasPorUsuario(dados.alvo.id_usuario),
      preferenciaService.listarFotos(dados.alvo.id_usuario),
      temaService.gostosDe(dados.alvo.id_usuario, res.locals.tema), // aba extra do tema (Mês das Crianças)
    ]);
    gostos = montarGostos(prefs);
    fotosGosta = fotos;
    gostosTema = gt;
  } else if (aba === 'reposts') {
    posts = await postService.listarRepostados(dados.alvo.id_usuario, me);
  } else if (aba === 'salvos') {
    // Salvos são privados: só no MEU perfil
    if (dados.alvo.id_usuario !== me) {
      if ((req.get('x-requested-with') || '') === 'fetch') return res.status(403).json({ ok: false });
      return res.redirect('/u/' + encodeURIComponent(req.params.usuario));
    }
    posts = await postService.listarSalvos(me);
  }
  // Comentários (para expandir inline nos cards do perfil, igual ao mural).
  const comentarios = await postModel.listarComentariosDeVarios(posts.map((p) => p.id_post), me);
  anexarComentarios(posts, comentarios);
  await postService.anexarEnquetes(posts, me);
  const aneis = await storyService.resumoAneis(me);
  anotarStories(posts, aneis);
  // Anel + toque no avatar do CABEÇALHO do perfil abre o story (segurar amplia a foto)
  dados.alvo.temStory = !!aneis[dados.alvo.id_usuario];
  dados.alvo.storyVisto = !!(aneis[dados.alvo.id_usuario] && aneis[dados.alvo.id_usuario].tudoVisto);
  const ctx = {
    titulo: dados.alvo.nome, alvo: dados.alvo, posts, aba, gostos, fotosGosta, gostosTema,
    numPublicacoes: dados.posts.length, pagina: 'perfil',
    // Números do cabeçalho (como no Instagram): curtidas recebidas nas publicações e reposts feitos
    numCurtidas: dados.posts.reduce((s, p) => s + (Number(p.curtidas) || 0), 0),
    numReposts: await postModel.contarRepostadosPor(dados.alvo.id_usuario),
    // Destaques (bolinhas embaixo da bio, como no Instagram)
    destaques: await destaqueService.listarDoUsuario(dados.alvo.id_usuario),
  };
  // Troca de aba sem recarregar: só o conteúdo da aba, pronto em HTML
  if ((req.get('x-requested-with') || '') === 'fetch') {
    const html = await render.partial('perfilAba', Object.assign({}, res.locals, ctx));
    return res.json({ ok: true, html, aba });
  }
  res.render('feed/perfil', ctx);
}

const getPerfil = (req, res, next) => renderPerfil(req, res, 'publicacoes').catch(next);
const getPerfilReposts = (req, res, next) => renderPerfil(req, res, 'reposts').catch(next);
const getPerfilGostos = (req, res, next) => renderPerfil(req, res, 'gostos').catch(next);
const getPerfilSalvos = (req, res, next) => renderPerfil(req, res, 'salvos').catch(next);

// Feed ao vivo (polling leve): quantos posts novos desde o id X + estado dos anéis de story.
async function getNovidades(req, res, next) {
  try {
    const me = req.session.usuario.id_usuario;
    const depois = parseInt(req.query.depois, 10) || 0;
    const novosPosts = await postModel.contarNovosDesde(depois, filialDoPedido(req));
    const aneis = await storyService.resumoAneis(me);
    res.json({
      novosPosts,
      euTenho: !!aneis[me],
      aneis: Object.keys(aneis).map((id) => ({ id_usuario: Number(id), tudoVisto: !!aneis[id].tudoVisto })),
    });
  } catch (err) {
    next(err);
  }
}

// Pesquisa de usuários (AJAX → JSON) — tela de busca estilo Instagram.
// Sem termo, devolve os cadastrados (as "Sugestões" da tela), sem o próprio usuário.
async function getBusca(req, res, next) {
  try {
    const q = String(req.query.q || '').trim();
    const lista = await usuarioModel.buscarUsuarios(q, q ? 20 : 32);
    // Sem termo (sugestões): fora eu e o Administrador. Com termo, todo mundo entra.
    res.json(lista
      .filter((u) => u.usuario !== req.session.usuario.usuario && (q || u.tipo_usuario !== 'ADMINISTRADOR'))
      .slice(0, q ? 20 : 30)
      .map((u) => ({ id_usuario: u.id_usuario, usuario: u.usuario, nome: u.nome, foto_perfil: u.foto_perfil })));
  } catch (err) {
    next(err);
  }
}

// Busca de publicações (tela de pesquisa): texto, lugar ou autor → cartões compactos.
async function getBuscaPosts(req, res, next) {
  try {
    const q = String(req.query.q || '').trim().slice(0, 60);
    const local = String(req.query.local || '').trim().slice(0, 120);
    const me = req.session.usuario.id_usuario;
    const posts = (q || local) ? await postModel.buscarPosts(me, q, 12, { local, antes: req.query.antes }) : [];
    res.json(posts.map((p) => ({
      id_post: p.id_post,
      texto: String(p.texto || '').replace(/\s+/g, ' ').slice(0, 120),
      imagem: p.imagem || (Array.isArray(p.midias) && p.midias[0]) || p.video_poster || null,
      video: !!p.video,
      local: p.local || null,
      nome: p.nome, usuario: p.usuario, foto_perfil: p.foto_perfil,
      quando: tempoRelativo(p.criado_em),
    })));
  } catch (err) {
    next(err);
  }
}
// Lugares marcados que batem com o termo (aba "Lugares" da pesquisa)
async function getBuscaLugares(req, res, next) {
  try {
    const q = String(req.query.q || '').trim().slice(0, 60);
    res.json(q ? await postModel.buscarLugares(q, 8) : []);
  } catch (err) {
    next(err);
  }
}

function tempoRelativo(data) {
  const seg = Math.max(0, (Date.now() - new Date(data).getTime()) / 1000);
  if (seg < 60) return 'agora';
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
  if (seg < 86400) return `há ${Math.floor(seg / 3600)} h`;
  if (seg < 86400 * 30) return `há ${Math.floor(seg / 86400)} d`;
  return new Date(data).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

// Autocomplete de @menções (AJAX → JSON).
async function getMencoes(req, res, next) {
  try {
    const itens = await usuarioModel.buscarParaMencao(req.query.q, 6);
    res.json(itens);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  postCurtirComentario,
  getBuscaLugares, getFeed, getMais, getNovos, getPost, postSalvar, getLocais, getLocalReverso, getPerfilSalvos, postCriar, postEditarTexto, postCurtir, getCurtidas, postRepost, postVotar, getEnquete, postEnquetePergunta, postComentar, postRemover, postRemoverComentario, getPerfil, getPerfilReposts, getPerfilGostos, getMencoes, getBusca, getBuscaPosts, getNovidades };
