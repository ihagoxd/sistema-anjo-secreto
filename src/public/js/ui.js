/* Interações de UI: tema, menu lateral, alertas, confirmação,
   tela de carregamento + entrada animada dos elementos. Vanilla JS. */
(function () {
  'use strict';

  /* ---------- Barra de baixo (abas do app): resposta na hora e troca sem efeito de transição ----------
     O ícone tocado acende no mesmo instante (enquanto a página nova carrega) e a troca entre
     abas não usa o crossfade das outras navegações — como trocar de aba no Instagram. */
  var trocaAbaBarra = false;
  document.addEventListener('pointerdown', function (e) {
    var a = e.target.closest('.barra-inferior a.bi-item, .barra-inferior a.bi-perfil');
    if (!a || a.classList.contains('ativo') || location.pathname === a.getAttribute('href')) return;
    document.querySelectorAll('.barra-inferior .ativo').forEach(function (x) { x.classList.remove('ativo'); });
    a.classList.add('ativo');
  }, { passive: true });
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented) return;
    var aba = e.target.closest('.barra-inferior a, .sidebar a.side-link');
    // tocar na aba em que já está (ex.: casinha no feed) não navega: não marca
    if (aba && aba.getAttribute('href') !== location.pathname) trocaAbaBarra = true;
  });
  window.addEventListener('pageswap', function (e) {
    if (trocaAbaBarra && e.viewTransition) e.viewTransition.skipTransition();
    trocaAbaBarra = false;
  });

  /* ---------- Tutorial em andamento? ----------
     Os cards automáticos (aviso da administração, roleta do sorteio, aniversário)
     esperam o passo a passo terminar — nada abre por cima do holofote. */
  function tourPendente() {
    if (document.getElementById('tour-start')) return true;
    try { return !!sessionStorage.getItem('anjoTour'); } catch (e) { return false; } // continuando em outra página
  }
  function aposTour(fn) {
    if (!tourPendente()) return fn();
    document.addEventListener('tour:fim', function h() { document.removeEventListener('tour:fim', h); fn(); });
  }

  /* ---------- Sem zoom da página no mobile (sensação de app) ----------
     O iOS ignora user-scalable=no no viewport; bloqueamos o gesto de pinça
     via eventos "gesture*" (Safari). O lightbox/cropper têm zoom próprio
     por pointer events + touch-action:none, então não são afetados. */
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { e.preventDefault(); }, { passive: false });
  });
  // O zoom DA PÁGINA com dois dedos já é barrado pelo CSS (html { touch-action: pan-x pan-y })
  // e, no iOS, pelos eventos gesture* acima. Não há mais ouvinte de toque "que trava" no documento
  // inteiro: com ele o navegador esperava o script a cada toque/movimento antes de rolar, e a
  // rolagem e as pinças engasgavam.

  /* "Curtido por" (Instagram): fotinhas + "fulano e outras N pessoas" — espelho do helper do servidor */
  function linhaCurtidasHtml(curtidores, curtidor, n) {
    n = Number(n) || 0;
    if (!n) return '';
    function e(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
    var lista = (curtidores && curtidores.length) ? curtidores : (curtidor ? [{ usuario: curtidor }] : []);
    if (!lista.length) return '<strong>' + n + '</strong> curtida' + (n === 1 ? '' : 's');
    var avs = lista.slice(0, 3).map(function (c) {
      return '<span class="ig-curt-av">' + (c.foto ? '<img src="' + e(c.foto) + '" alt="">' : e((String(c.nome || c.usuario || '?').trim()[0] || '?').toUpperCase())) + '</span>';
    }).join('');
    var a = '<strong>' + e(lista[0].usuario) + '</strong>', txt;
    if (n === 1) txt = 'Curtido por ' + a;
    else if (n === 2 && lista[1]) txt = 'Curtido por ' + a + ' e <strong>' + e(lista[1].usuario) + '</strong>';
    else txt = 'Curtido por ' + a + ' e <strong>' + (n - 1 === 1 ? 'outra pessoa' : 'outras ' + (n - 1) + ' pessoas') + '</strong>';
    return '<span class="ig-curt-avs" aria-hidden="true">' + avs + '</span><span class="ig-curt-txt">' + txt + '</span>';
  }

  /* ---------- Comentários: abrir/fechar inline no feed + responder sem recarregar ---------- */
  (function () {
    function escaparHtml(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
    function comMencoesJs(t) { return escaparHtml(t).replace(/@([a-zA-Z0-9_.]{2,})/g, '<a href="/u/$1" class="mencao">@$1</a>'); }
    function csrfDe(form) {
      var i = form && form.querySelector('input[name="_csrf"]');
      if (i) return i.value;
      var m = document.querySelector('meta[name="csrf-token"]');
      return m ? m.getAttribute('content') : '';
    }

    // Apagar comentário sem recarregar (quem comentou, o dono do post ou o admin):
    // some com animação, contador e prévia do card atualizam na hora.
    document.addEventListener('submit', function (e) {
      var form = e.target.closest('form[data-coment-del]');
      if (!form) return;
      // Primeiro passa pelo card de confirmação ("Sim, remover"); só depois apaga de verdade
      if (form.hasAttribute('data-confirmar') && form.dataset.confirmado !== '1') return;
      e.preventDefault();
      var item = form.closest('.tw-coment');
      var art = form.closest('.tw-post');
      var id = item && item.getAttribute('data-coment');
      if (form.dataset.enviando) return;
      form.dataset.enviando = '1';
      if (item) item.classList.add('saindo');
      fetch(form.action, {
        method: 'POST',
        headers: { 'X-CSRF-Token': csrfDe(form), 'X-Requested-With': 'fetch', 'Accept': 'application/json' },
        body: new URLSearchParams(new FormData(form)),
      })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function () {
          setTimeout(function () { if (item) item.remove(); }, 180);
          if (art) {
            var prev = id && art.querySelector('[data-coment-prev="' + id + '"]'); if (prev) prev.remove();
            var span = art.querySelector('.tw-acao .post-coments');
            var n = Math.max(0, (parseInt(span && span.textContent, 10) || 0) - 1);
            if (span) span.textContent = n || '';
            var ver = art.querySelector('.ig-vercoments');
            if (ver) { ver.hidden = n === 0; ver.textContent = n === 1 ? 'Ver 1 comentário' : 'Ver todos os ' + n + ' comentários'; }
          }
          toast('Comentário removido');
        })
        .catch(function () { if (item) item.classList.remove('saindo'); delete form.dataset.enviando; toast('Não foi possível remover.'); });
    });

    // "Responder" num comentário: vira resposta em fio (responde_a) e o campo já vem com o @ (estilo Instagram)
    function cancelarRespostaFio(form) {
      var pai = form.querySelector('[data-resp-pai]'); if (pai) pai.value = '';
      var bar = form.querySelector('[data-reply-a]'); if (bar) bar.hidden = true;
    }
    document.addEventListener('click', function (e) {
      var x = e.target.closest('[data-reply-a-x]');
      if (x && x.form) { cancelarRespostaFio(x.form); var t0 = x.form.querySelector('input[name="texto"]'); if (t0) { t0.value = t0.value.replace(/^@\S+\s*/, ''); t0.focus(); } return; }
      var ver = e.target.closest('[data-ver-respostas]');
      if (ver) {
        var fio = ver.closest('.tw-fio'); var lista = fio && fio.querySelector('.tw-respostas');
        if (!lista) return;
        lista.hidden = !lista.hidden;
        var n = parseInt(ver.getAttribute('data-n'), 10) || 0;
        ver.textContent = lista.hidden ? ('Ver ' + (n === 1 ? '1 resposta' : n + ' respostas')) : 'Ocultar respostas';
        return;
      }
      var b = e.target.closest('[data-coment-responder]');
      if (!b) return;
      var bloco = b.closest('.tw-comentarios-bloco');
      var form = bloco && bloco.querySelector('form.tw-reply');
      var inp = form && form.querySelector('input[name="texto"]');
      if (!inp) return;
      var pai = form.querySelector('[data-resp-pai]'); if (pai) pai.value = b.getAttribute('data-coment-pai') || '';
      var bar = form.querySelector('[data-reply-a]'); var quem = form.querySelector('[data-reply-a-quem]');
      if (bar && quem) { quem.textContent = '@' + b.getAttribute('data-coment-responder'); bar.hidden = false; }
      var arroba = '@' + b.getAttribute('data-coment-responder') + ' ';
      if (inp.value.indexOf(arroba.trim()) !== 0) inp.value = arroba + inp.value.replace(/^@\S+\s*/, '');
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    });

    // Curtir comentário: o coração muda na hora (otimista) e o servidor confirma o total.
    // Toque duplo no texto do comentário também curte (como no Instagram).
    function textoCurtidas(n) { return n + (n === 1 ? ' curtida' : ' curtidas'); }
    function aplicarCurtidaComent(item, curtiu, total) {
      var b = item.querySelector(':scope > .tw-coment-like'); var cont = item.querySelector(':scope > .tw-coment-main > .tw-coment-acoes [data-coment-curtidas]');
      if (b) { b.classList.toggle('ativo', curtiu); b.setAttribute('aria-pressed', curtiu ? 'true' : 'false'); }
      if (cont) { cont.textContent = textoCurtidas(total); cont.hidden = !total; }
    }
    var curtindoComent = {};
    function curtirComentario(item, soCurtir) {
      var b = item && item.querySelector(':scope > .tw-coment-like');
      if (!b) return;
      var id = b.getAttribute('data-coment-curtir');
      var ja = b.classList.contains('ativo');
      if (soCurtir && ja) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); return; } // toque duplo não descurte
      if (curtindoComent[id]) return;
      curtindoComent[id] = true;
      var cont = item.querySelector(':scope > .tw-coment-main > .tw-coment-acoes [data-coment-curtidas]');
      var antes = parseInt(cont && cont.textContent, 10) || 0;
      aplicarCurtidaComent(item, !ja, Math.max(0, antes + (ja ? -1 : 1)));
      if (!ja) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); try { if (navigator.vibrate) navigator.vibrate(8); } catch (x) {} }
      var m = document.querySelector('meta[name="csrf-token"]');
      fetch('/feed/comentarios/' + id + '/curtir', { method: 'POST', headers: { 'X-CSRF-Token': m ? m.getAttribute('content') : '', 'X-Requested-With': 'fetch', 'Accept': 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (d) { aplicarCurtidaComent(item, !!d.curtiu, Number(d.total) || 0); })
        .catch(function () { aplicarCurtidaComent(item, ja, antes); })
        .then(function () { delete curtindoComent[id]; });
    }
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-coment-curtir]');
      if (!b) return;
      e.preventDefault();
      curtirComentario(b.closest('.tw-coment'), false);
    });
    var ultToqueComent = { el: null, t: 0 };
    document.addEventListener('click', function (e) {
      var txt = e.target.closest('.tw-coment-texto');
      if (!txt || e.target.closest('a')) return;
      var item = txt.closest('.tw-coment');
      var agora = Date.now();
      if (ultToqueComent.el === item && agora - ultToqueComent.t < 320) { ultToqueComent.el = null; curtirComentario(item, true); return; }
      ultToqueComent = { el: item, t: agora };
    });

    // Abrir/fechar comentários: no celular vira gaveta (trava o scroll do fundo,
    // teclado só abre quando a pessoa toca no campo); no desktop segue inline.
    var mqCel = window.matchMedia('(max-width: 899px)');
    function ehGaveta(bloco) { return mqCel.matches && !bloco.closest('.tw-post-det'); }
    function abrirComentarios(bloco, btn) {
      bloco.removeAttribute('hidden');
      if (btn) btn.setAttribute('aria-expanded', 'true');
      if (ehGaveta(bloco)) {
        document.body.classList.add('sem-scroll');
        // o voltar do celular fecha a gaveta (e não sai da página)
        if (!(history.state && history.state.comentarios)) { try { history.pushState({ comentarios: bloco.getAttribute('data-bloco') }, ''); } catch (x) {} }
      } else {
        var inp = bloco.querySelector('.tw-reply input[name="texto"]');
        if (inp) window.setTimeout(function () { inp.focus(); }, 50);
      }
    }
    function fecharComentarios(bloco, btn, viaHistorico) {
      bloco.setAttribute('hidden', '');
      bloco.classList.remove('cheia');
      bloco.style.transform = ''; bloco.style.transition = ''; bloco.style.bottom = ''; bloco.style.maxHeight = '';
      if (!btn) btn = document.querySelector('.tw-acao.coment[data-comentarios="' + bloco.getAttribute('data-bloco') + '"]');
      if (btn) btn.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('sem-scroll');
      if (!viaHistorico && history.state && history.state.comentarios) { try { history.back(); } catch (x) {} }
    }
    window.addEventListener('popstate', function (e) {
      if (e.state && e.state.comentarios) return;
      document.querySelectorAll('.tw-post:not(.tw-post-det) .tw-comentarios-bloco:not([hidden])')
        .forEach(function (b) { fecharComentarios(b, null, true); });
    });
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-comentarios]');
      if (!btn) return;
      var id = btn.getAttribute('data-comentarios');
      var bloco = document.querySelector('.tw-comentarios-bloco[data-bloco="' + id + '"]');
      if (!bloco) return;
      if (bloco.hasAttribute('hidden')) abrirComentarios(bloco, btn);
      else fecharComentarios(bloco, btn);
    });

    // Arrastar a alça da gaveta (como no Instagram): pra baixo a gaveta vai junto com o dedo e
    // fecha se passar do ponto (ou num puxão rápido); pra cima ela ocupa a tela toda.
    var arr = null;
    document.addEventListener('pointerdown', function (e) {
      var cab = e.target.closest('.tw-comentarios-bloco:not([hidden]) .sheet-cab');
      if (!cab || e.target.closest('button')) return;
      var bloco = cab.closest('.tw-comentarios-bloco');
      if (!ehGaveta(bloco)) return;
      arr = { bloco: bloco, y0: e.clientY, dy: 0, t: performance.now(), ultY: e.clientY, vel: 0, h0: bloco.getBoundingClientRect().height };
      try { cab.setPointerCapture(e.pointerId); } catch (x) {}
      bloco.style.transition = 'none';
    });
    document.addEventListener('pointermove', function (e) {
      if (!arr) return;
      var agora = performance.now();
      if (agora - arr.t > 0) arr.vel = (e.clientY - arr.ultY) / (agora - arr.t);
      arr.t = agora; arr.ultY = e.clientY;
      arr.dy = e.clientY - arr.y0;
      if (arr.dy >= 0) {
        arr.bloco.style.transform = 'translateY(' + arr.dy + 'px)';
      } else if (!arr.bloco.classList.contains('cheia')) {
        // puxando pra cima: cresce junto com o dedo (até quase a tela toda)
        var alvo = Math.min(window.innerHeight * 0.94, arr.h0 - arr.dy);
        arr.bloco.style.maxHeight = alvo + 'px'; arr.bloco.style.minHeight = alvo + 'px';
      }
    });
    function soltarGaveta() {
      if (!arr) return;
      var a = arr; arr = null;
      var b = a.bloco;
      b.style.transition = 'transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1), min-height 0.22s, max-height 0.22s';
      if (a.dy > 110 || (a.dy > 30 && a.vel > 0.6)) {
        if (b.classList.contains('cheia') && a.dy < 260 && a.vel <= 0.6) { // da tela cheia volta ao tamanho normal
          b.classList.remove('cheia'); b.style.transform = ''; b.style.maxHeight = ''; b.style.minHeight = '';
          return;
        }
        b.style.transform = 'translateY(100%)';
        setTimeout(function () { b.style.minHeight = ''; fecharComentarios(b); }, 200);
        return;
      }
      if (a.dy < -50) b.classList.add('cheia');
      b.style.transform = ''; b.style.maxHeight = ''; b.style.minHeight = '';
      setTimeout(function () { b.style.transition = ''; }, 240);
    }
    document.addEventListener('pointerup', soltarGaveta);
    document.addEventListener('pointercancel', soltarGaveta);

    // Teclado do celular: a gaveta sobe junto (o campo de comentar nunca fica escondido atrás dele)
    function ajustarTecladoGaveta() {
      var bloco = document.querySelector('.tw-post:not(.tw-post-det) .tw-comentarios-bloco:not([hidden])');
      if (!bloco || !ehGaveta(bloco) || !window.visualViewport) return;
      var vv = window.visualViewport;
      var tampa = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      bloco.style.bottom = tampa > 40 ? tampa + 'px' : '';
      bloco.style.maxHeight = tampa > 40 ? Math.round(vv.height - 12) + 'px' : '';
    }
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', ajustarTecladoGaveta);
      window.visualViewport.addEventListener('scroll', ajustarTecladoGaveta);
    }
    document.addEventListener('focusin', function (e) { if (e.target.closest('.tw-comentarios-bloco .tw-reply')) setTimeout(ajustarTecladoGaveta, 60); });
    document.addEventListener('focusout', function (e) { if (e.target.closest('.tw-comentarios-bloco .tw-reply')) setTimeout(ajustarTecladoGaveta, 250); });

    // Emojis rápidos da folha de comentários: adiciona no campo de resposta
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-emoji-rapido]');
      if (!b) return;
      var bloco = b.closest('.tw-comentarios-bloco');
      var inp = bloco && bloco.querySelector('.tw-reply input[name="texto"]');
      if (inp) {
        inp.value += (inp.value && !/\s$/.test(inp.value) ? ' ' : '') + b.textContent.trim();
        inp.focus();
      }
    });

    // Esc fecha a folha de comentários aberta (no feed; na página do post ela é fixa)
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      document.querySelectorAll('.tw-post:not(.tw-post-det) .tw-comentarios-bloco:not([hidden])')
        .forEach(function (b) { fecharComentarios(b); });
    });

    // Comentar com foto: o botão da câmera abre a galeria, a foto escolhida aparece
    // numa prévia acima do campo (o × tira), e o comentário pode ir só com a foto.
    function fotoDoReply(form) {
      var input = form && form.querySelector('[data-reply-input]');
      return (input && input.files && input.files[0]) || null;
    }
    function mostrarPrevReply(form) {
      var prev = form.querySelector('[data-reply-prev]');
      var img = prev && prev.querySelector('img');
      if (!prev || !img) return;
      var f = fotoDoReply(form);
      if (img.dataset.url) { try { URL.revokeObjectURL(img.dataset.url); } catch (x) {} delete img.dataset.url; }
      if (f) { img.src = img.dataset.url = URL.createObjectURL(f); prev.hidden = false; }
      else { img.removeAttribute('src'); prev.hidden = true; }
      form.classList.toggle('tem-foto', !!f);
    }
    function limparFotoReply(form) {
      var input = form.querySelector('[data-reply-input]');
      if (input) input.value = '';
      mostrarPrevReply(form);
    }
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-reply-foto]');
      if (b && b.form) { var input = b.form.querySelector('[data-reply-input]'); if (input) input.click(); return; }
      var x = e.target.closest('[data-reply-prev-x]');
      if (x && x.form) { limparFotoReply(x.form); var t = x.form.querySelector('input[name="texto"]'); if (t) t.focus(); }
    });
    document.addEventListener('change', function (e) {
      var input = e.target.closest('[data-reply-input]');
      if (!input || !input.form) return;
      var f = input.files && input.files[0];
      if (f && f.size > 15 * 1024 * 1024) { input.value = ''; toast('A foto passa de 15 MB.'); }
      mostrarPrevReply(input.form);
      if (f) { var t = input.form.querySelector('input[name="texto"]'); if (t) t.focus(); }
    });

    // Responder via AJAX: adiciona o comentário na hora, sem recarregar a página
    document.addEventListener('submit', function (e) {
      var form = e.target.closest('form.tw-reply[data-reply]');
      if (!form) return;
      e.preventDefault();
      var inp = form.querySelector('input[name="texto"]');
      var foto = fotoDoReply(form);
      if (!foto && (!inp || !(inp.value || '').trim())) { if (inp) inp.focus(); return; }
      if (form.dataset.enviando) return;
      form.dataset.enviando = '1';
      var btn = form.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; if (foto) btn.textContent = 'Enviando…'; }
      var erroServidor = null;
      fetch(form.action, {
        method: 'POST',
        headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json' },
        body: new FormData(form), // multipart: leva a foto junto (o _csrf vai no corpo)
      })
        .then(function (r) {
          if (r.ok) return r.json();
          return r.json().then(function (d) { erroServidor = d && d.erro; return Promise.reject(); }, function () { return Promise.reject(); });
        })
        .then(function (d) {
          if (!d || !d.ok) return Promise.reject();
          var bloco = form.closest('.tw-comentarios-bloco');
          var lista = bloco.querySelector('.tw-comentarios');
          var c = d.comentario;
          // Resposta em fio: entra dentro do comentário pai (fio aberto); senão, no fim da lista
          var fioPai = c.responde_a ? bloco.querySelector('.tw-fio[data-fio="' + c.responde_a + '"]') : null;
          if (fioPai) {
            lista = fioPai.querySelector('.tw-respostas');
            fioPai.hidden = false; lista.hidden = false;
            var verBtn = fioPai.querySelector('[data-ver-respostas]');
            if (verBtn) { verBtn.setAttribute('data-n', (parseInt(verBtn.getAttribute('data-n'), 10) || 0) + 1); verBtn.textContent = 'Ocultar respostas'; }
          }
          var el = document.createElement('div');
          el.className = 'tw-coment' + (fioPai ? ' resposta' : '');
          el.setAttribute('data-coment', c.id_comentario);
          el.setAttribute('data-uid', c.id_usuario);
          var av = c.foto_perfil ? '<img src="' + c.foto_perfil + '" alt="">' : escaparHtml((c.nome || '?').trim().charAt(0).toUpperCase());
          el.innerHTML =
            '<a href="/u/' + encodeURIComponent(c.usuario) + '" class="tw-coment-av">' + av + '</a>' +
            '<div class="tw-coment-main"><div class="tw-coment-top">' +
            '<a href="/u/' + encodeURIComponent(c.usuario) + '" class="tw-coment-nome">' + escaparHtml(c.nome) + '</a>' +
            (c.votou ? '<span class="tw-coment-voto" data-voto-tag title="Votou em: ' + escaparHtml(c.votou) + '">votou em ' + escaparHtml(c.votou) + '</span>' : '') +
            '<span class="tw-coment-meta">· agora</span>' +
            '<form action="/feed/comentarios/' + c.id_comentario + '/remover" method="POST" class="tw-coment-del" data-coment-del data-confirmar="Apagar seu comentário?">' +
            '<input type="hidden" name="_csrf" value="' + escaparHtml(csrfDe(form)) + '">' +
            '<button type="submit" class="btn-icone" aria-label="Remover comentário" title="Apagar meu comentário">' +
            '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>' +
            '</button></form></div>' +
            (c.texto ? '<div class="tw-coment-texto">' + comMencoesJs(c.texto) + '</div>' : '') +
            (c.imagem ? '<div class="tw-coment-img" data-img="' + escaparHtml(c.imagem) + '" role="button" tabindex="0" aria-label="Ampliar imagem"><img src="' + escaparHtml(c.imagem) + '" alt="Imagem do comentário" draggable="false"></div>' : '') +
            '<div class="tw-coment-acoes"><span class="tw-coment-curtidas" data-coment-curtidas hidden>0 curtidas</span>' +
            '<button type="button" class="tw-coment-resp" data-coment-responder="' + escaparHtml(c.usuario) + '" data-coment-pai="' + (c.responde_a || c.id_comentario) + '">Responder</button></div>'
            + (fioPai ? '' : '<div class="tw-fio" data-fio="' + c.id_comentario + '" hidden><button type="button" class="tw-ver-respostas" data-ver-respostas data-n="0">Ver respostas</button><div class="tw-respostas" hidden></div></div>')
            + '</div>'
            + '<button type="button" class="tw-coment-like" data-coment-curtir="' + c.id_comentario + '" aria-pressed="false" aria-label="Curtir comentário"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg></button>';
          if (lista) lista.appendChild(el);
          if (inp) inp.value = '';
          cancelarRespostaFio(form);
          limparFotoReply(form);
          if (lista && c.imagem) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          // incrementa o contador do ícone e o "Ver todos os N comentários"
          var art = bloco.closest('.tw-post');
          if (art) {
            var span = art.querySelector('.tw-acao .post-coments');
            var n = (parseInt(span && span.textContent, 10) || 0) + 1;
            if (span) span.textContent = n;
            var ver = art.querySelector('.ig-vercoments');
            if (ver) { ver.hidden = false; ver.textContent = n === 1 ? 'Ver 1 comentário' : 'Ver todos os ' + n + ' comentários'; }
          }
        })
        .catch(function () { toast(erroServidor || 'Não foi possível comentar.'); })
        .finally(function () { delete form.dataset.enviando; if (btn) { btn.disabled = false; btn.textContent = 'Enviar'; } });
    });
  })();

  /* ---------- Editar o texto do post (só o dono) ----------
     Lápis no cabeçalho do card → o texto vira um campo no lugar, Ctrl+Enter salva
     (Esc cancela), o card mostra "· editado". Foto, vídeo e enquete não mudam. */
  (function () {
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function comMencoes(t) { return esc(t).replace(/@([a-zA-Z0-9_.]{2,})/g, '<a href="/u/$1" class="mencao">@$1</a>'); }
    var metaCsrf = document.querySelector('meta[name="csrf-token"]');
    var CSRF = metaCsrf ? metaCsrf.getAttribute('content') : '';
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-editar-post]');
      if (!b) return;
      var art = b.closest('.tw-post');
      if (!art || art.querySelector('.post-edit-box')) return;
      var id = b.getAttribute('data-editar-post');
      var span = art.querySelector('[data-post-texto]');
      var temImagem = !!art.querySelector('.tw-post-midia');
      if (!span) { // post sem texto ainda: cria o lugar do texto (legenda, se tem foto)
        span = document.createElement('span'); span.setAttribute('data-post-texto', '');
        var wrap = document.createElement('div');
        if (temImagem) {
          wrap.className = 'tw-post-texto ig-legenda';
          var user = art.querySelector('.ig-cab .ig-user');
          var a = document.createElement('a'); a.className = 'ig-user'; a.href = user ? user.getAttribute('href') : '#'; a.textContent = user ? user.textContent : '';
          wrap.appendChild(a); wrap.appendChild(span);
          var rodape = art.querySelector('.ig-rodape'), curt = rodape && rodape.querySelector('.ig-curtidas');
          if (curt) curt.insertAdjacentElement('afterend', wrap); else if (rodape) rodape.insertBefore(wrap, rodape.firstChild);
        } else {
          wrap.className = 'tw-post-texto ig-texto'; wrap.appendChild(span);
          art.querySelector('header').insertAdjacentElement('afterend', wrap);
        }
      }
      var container = span.closest('.tw-post-texto');
      var original = span.textContent;
      var mais = container.querySelector('.ig-mais');
      var box = document.createElement('div'); box.className = 'post-edit-box';
      var input = document.createElement('textarea'); input.className = 'post-edit-input'; input.maxLength = 1000; input.value = original; input.placeholder = 'Escreva o texto da publicação…';
      var acoes = document.createElement('div'); acoes.className = 'post-edit-acoes';
      var dica = document.createElement('span'); dica.className = 'post-edit-dica'; dica.textContent = 'Ctrl+Enter salva · Esc cancela';
      var cancelar = document.createElement('button'); cancelar.type = 'button'; cancelar.className = 'btn btn-secundario btn-sm'; cancelar.textContent = 'Cancelar';
      var salvar = document.createElement('button'); salvar.type = 'button'; salvar.className = 'btn btn-primario btn-sm'; salvar.textContent = 'Salvar';
      acoes.appendChild(dica); acoes.appendChild(cancelar); acoes.appendChild(salvar);
      box.appendChild(input); box.appendChild(acoes);
      span.hidden = true; if (mais) mais.hidden = true;
      container.classList.remove('clampada');
      container.appendChild(box);
      function ajustar() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 260) + 'px'; }
      ajustar(); input.focus(); input.setSelectionRange(input.value.length, input.value.length);
      input.addEventListener('input', ajustar);
      function fechar() {
        box.remove(); span.hidden = false; if (mais) mais.hidden = false;
        if (!span.textContent.trim() && container.parentNode) container.remove(); // ficou vazio: some o bloco
      }
      cancelar.addEventListener('click', fechar);
      input.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') { ev.preventDefault(); fechar(); }
        if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); salvar.click(); }
      });
      salvar.addEventListener('click', function () {
        var novo = input.value.trim();
        if (novo === original.trim()) { fechar(); return; }
        salvar.disabled = true; salvar.textContent = 'Salvando…';
        fetch('/feed/' + id + '/editar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch' },
          body: JSON.stringify({ texto: novo }),
        })
          .then(function (r) { return r.json().then(function (d) { if (!r.ok || !d.ok) throw new Error(d.erro || 'Não foi possível editar.'); return d; }); })
          .then(function (d) {
            span.innerHTML = comMencoes(d.texto || '');
            var ed = art.querySelector('[data-editado]'); if (ed) { ed.hidden = false; ed.title = 'Editado agora'; }
            if (mais) { mais.remove(); mais = null; }
            fechar();
            toast('Publicação editada.');
          })
          .catch(function (err) { salvar.disabled = false; salvar.textContent = 'Salvar'; toast(err.message || 'Não foi possível editar.'); });
      });
    });
  })();

  /* ---------- Presente de Anjo (compositor): liga/desliga o modo premium ---------- */
  (function () {
    var form = document.querySelector('form.post-compositor');
    var btn = form && document.querySelector('[data-presente-btn]');
    var input = form && form.querySelector('[data-presente-input]');
    var aviso = form && form.querySelector('[data-presente-aviso]');
    var ta = form && form.querySelector('textarea[name="texto"]');
    if (!form || !btn || !input) return;
    var placeholderNormal = ta ? ta.getAttribute('placeholder') : '';
    function aplicar(ligado) {
      input.value = ligado ? '1' : '';
      btn.classList.toggle('ativo', ligado);
      btn.setAttribute('aria-pressed', ligado ? 'true' : 'false');
      form.classList.toggle('presente', ligado);
      if (aviso) aviso.hidden = !ligado;
      if (ta) ta.setAttribute('placeholder', ligado ? 'Conte como foi o presente do seu anjo…' : placeholderNormal);
      if (ligado && ta) ta.focus();
    }
    btn.addEventListener('click', function () { aplicar(input.value !== '1'); });
    form.addEventListener('reset', function () { setTimeout(function () { aplicar(false); }, 0); }); // publicou: volta ao normal
  })();

  /* ---------- Admin ---------- */
  (function () {
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

    // "Novo usuário": o formulário fica escondido até o clique (a lista é o foco da tela)
    document.addEventListener('click', function (e) {
      var ab = e.target.closest('[data-criar-abrir]');
      var fe = e.target.closest('[data-criar-fechar]');
      var form = document.querySelector('[data-criar-form]');
      if (!form || (!ab && !fe)) return;
      if (ab) { form.hidden = !form.hidden; if (!form.hidden) { var i = form.querySelector('input[name="nome"]'); if (i) i.focus(); } }
      else form.hidden = true;
    });

    // Revelar o par de UMA pessoa (campanha): depois do card de confirmação, busca via
    // fetch e abre um modal com "anjo de X" e "X é anjo de" — sem recarregar a página.
    // Fica registrado em log no servidor. (Este listener vem ANTES do card de confirmação
    // no arquivo, então ainda enxerga data-confirmado="1".)
    var modal = null;
    // Uma pessoa da corrente anjo → pessoa → protegido (linha com foto, papel e nome)
    function pessoaHtml(p, papel, destaque) {
      if (!p) return '<div class="rev-linha vazia"><span class="rev-av">?</span><span class="rev-txt"><small>' + esc(papel) + '</small><strong>Ninguém (sem par)</strong></span></div>';
      var av = p.foto_perfil ? '<img src="' + esc(p.foto_perfil) + '" alt="">' : esc((p.nome || '?').trim().charAt(0).toUpperCase());
      return '<div class="rev-linha' + (destaque ? ' destaque' : '') + '"><span class="rev-av">' + av + '</span><span class="rev-txt"><small>' + esc(papel) + '</small><strong>' + esc(p.nome) + '</strong><em>@' + esc(p.usuario) + '</em></span></div>';
    }
    var ELO = '<div class="rev-elo" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg><span>é anjo de</span></div>';
    function abrirRevelacao(d) {
      if (!modal) {
        modal = document.createElement('div');
        modal.className = 'modal';
        modal.hidden = true;
        modal.setAttribute('aria-hidden', 'true');
        document.body.appendChild(modal);
        modal.addEventListener('click', function (ev) {
          if (ev.target === modal || ev.target.closest('[data-fechar-modal]')) { modal.hidden = true; modal.setAttribute('aria-hidden', 'true'); }
        });
      }
      var primeiro = d.pessoa.nome.split(' ')[0] || '';
      modal.innerHTML = '<div class="modal-card rev-card rev-card-app">'
        + '<span class="rev-cab-ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg></span>'
        + '<h2 class="rev-tit">Par de ' + esc(d.pessoa.nome) + '</h2>'
        + '<p class="rev-sub">Esta consulta ficou registrada em log. Use com responsabilidade.</p>'
        + '<div class="rev-cadeia">' + pessoaHtml(d.anjo, 'Anjo de ' + primeiro) + ELO + pessoaHtml(d.pessoa, 'Pessoa consultada', true) + ELO + pessoaHtml(d.protegido, 'Protegido de ' + primeiro) + '</div>'
        + '<button type="button" class="btn btn-primario rev-fechar" data-fechar-modal>Fechar</button>'
        + '</div>';
      modal.hidden = false;
      modal.setAttribute('aria-hidden', 'false');
    }
    document.addEventListener('submit', function (e) {
      var form = e.target.closest('form[data-revelar-pessoa]');
      if (!form || form.dataset.confirmado !== '1') return;
      e.preventDefault();
      var btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      var tok = form.querySelector('input[name="_csrf"]');
      fetch(form.action, {
        method: 'POST',
        headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'X-CSRF-Token': tok ? tok.value : '' },
        body: new URLSearchParams(new FormData(form)),
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (x) {
          if (!x.ok || !x.d || !x.d.ok) { toast((x.d && x.d.erro) || 'Não foi possível revelar.'); return; }
          abrirRevelacao(x.d);
        })
        .catch(function () { toast('Não foi possível revelar.'); })
        .finally(function () { if (btn) btn.disabled = false; });
    });
  })();

  /* ---------- Legenda longa: corta em 2 linhas com "mais" (estilo Instagram) ---------- */
  (function () {
    document.querySelectorAll('.ig-legenda').forEach(function (leg) {
      leg.classList.add('clampada');
      if (leg.scrollHeight <= leg.clientHeight + 2) { leg.classList.remove('clampada'); return; }
      var mais = document.createElement('button');
      mais.type = 'button'; mais.className = 'ig-mais'; mais.textContent = 'mais';
      mais.addEventListener('click', function () { leg.classList.remove('clampada'); mais.remove(); });
      leg.insertAdjacentElement('afterend', mais);
    });
  })();

  /* ---------- Pesquisa (tela estilo Instagram) ----------
     Lupa abre a tela já com o teclado. Pessoas filtram NA HORA com o que já está no aparelho
     e o servidor completa logo atrás (pessoas, publicações e lugares, sem diferenciar acento).
     Filtros: Tudo / Pessoas / Publicações / Lugares (Publicações carrega mais ao rolar; um lugar
     mostra as publicações dele). O termo aparece destacado. Tocar numa publicação abre o card
     por cima da busca; voltar retorna aos mesmos resultados. "Recentes" guarda pessoas e
     termos pesquisados. Voltar do celular fecha a tela; rolar esconde o teclado. ---------- */
  (function () {
    var tela = document.getElementById('buscaTela');
    if (!tela) return;
    var inp = tela.querySelector('#buscaInput');
    var lista = tela.querySelector('.busca-lista');
    var corpo = tela.querySelector('.busca-corpo');
    var cabRec = tela.querySelector('.busca-recentes-cab');
    var chips = tela.querySelector('[data-busca-chips]');
    var postView = tela.querySelector('[data-busca-post]');
    var postCorpo = tela.querySelector('[data-busca-post-corpo]');
    var btnLimparCampo = tela.querySelector('[data-busca-limpar-campo]');
    var H = { headers: { 'Accept': 'application/json', 'X-Requested-With': 'fetch' } };
    var timer = null, seq = 0, porUser = {}, sugCache = null, aberta = false, fechando = null;
    var modo = 'tudo', res = null, lugar = null, carregandoMais = false;
    var mobile = function () { return window.matchMedia('(max-width: 899px)').matches; };
    var SVG = {
      pin: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
      lupa: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
      balao: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
      play: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>',
      seta: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>',
      voltar: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
    };

    function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
    function norm(s) { s = String(s || '').toLowerCase(); try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {} return s; }
    // Destaca o termo no texto, sem diferenciar acento (mantém as letras originais)
    function marcar(texto, q) {
      texto = String(texto || ''); var nq = norm(q).trim();
      if (!nq) return esc(texto);
      var base = '';
      for (var i = 0; i < texto.length; i++) base += norm(texto[i]).charAt(0) || ' ';
      var out = '', i0 = 0, k;
      while ((k = base.indexOf(nq, i0)) >= 0) { out += esc(texto.slice(i0, k)) + '<mark>' + esc(texto.slice(k, k + nq.length)) + '</mark>'; i0 = k + nq.length; }
      return out + esc(texto.slice(i0));
    }
    function lerRecentes() { try { return JSON.parse(localStorage.getItem('buscaRecentes') || '[]'); } catch (e) { return []; } }
    function salvarRecentes(l) { try { localStorage.setItem('buscaRecentes', JSON.stringify(l.slice(0, 10))); } catch (e) {} }
    function chaveRec(r) { return r.termo ? 'termo:' + r.termo : r.usuario; }
    function guardarTermo(q) {
      q = String(q || '').trim(); if (q.length < 2) return;
      var rec = lerRecentes().filter(function (r) { return !(r.termo && norm(r.termo) === norm(q)); });
      rec.unshift({ termo: q }); salvarRecentes(rec);
    }

    // Sugestões pré-carregadas num momento ocioso: a tela abre com a lista pronta
    function carregarSugestoes() {
      return fetch('/buscar?q=', H).then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (p) { sugCache = p; return p; }).catch(function () { return sugCache || []; });
    }
    (window.requestIdleCallback || function (f) { setTimeout(f, 1500); })(function () { carregarSugestoes(); });

    // ----- Linhas (pessoas são reaproveitadas: a foto não pisca ao redigitar) -----
    var nos = {};
    function noPessoa(p, comRemover) {
      porUser[p.usuario] = p;
      var k = 'u:' + p.usuario, el = nos[k];
      if (!el) {
        el = document.createElement('a');
        el.className = 'share-item busca-item';
        el.href = '/u/' + encodeURIComponent(p.usuario);
        el.setAttribute('data-busca-user', p.usuario);
        var av = p.foto_perfil ? '<img src="' + esc(p.foto_perfil) + '" alt="">' : esc((p.nome || '?').trim().charAt(0).toUpperCase());
        el.innerHTML = '<span class="share-av">' + av + '</span>'
          + '<span class="share-txt"><span class="share-nome">' + esc(p.nome) + '</span><span class="share-user">@' + esc(p.usuario) + '</span></span>'
          + '<button type="button" class="busca-remover" data-busca-remover="' + esc(p.usuario) + '" aria-label="Remover dos recentes" hidden>&times;</button>';
        nos[k] = el;
      }
      el.querySelector('.busca-remover').hidden = !comRemover;
      return el;
    }
    function noTermo(t) {
      var el = document.createElement('div');
      el.className = 'busca-termo'; el.setAttribute('role', 'button'); el.tabIndex = 0;
      el.setAttribute('data-busca-termo', t.termo);
      el.innerHTML = '<span class="busca-ic">' + SVG.lupa + '</span><span class="busca-termo-txt"><strong>' + esc(t.termo) + '</strong><small>Pesquisa recente</small></span>'
        + '<button type="button" class="busca-remover" data-busca-remover="' + esc('termo:' + t.termo) + '" aria-label="Remover dos recentes">&times;</button>';
      return el;
    }
    function noPost(p, q) {
      var el = document.createElement('a');
      el.className = 'busca-post'; el.href = '/p/' + p.id_post; el.setAttribute('data-busca-post-id', p.id_post);
      var thumb = p.imagem ? '<img src="' + esc(p.imagem) + '" alt="" loading="lazy">' + SVG.balao
        : p.video ? SVG.play : SVG.balao;
      el.innerHTML = '<span class="busca-post-thumb' + (p.imagem ? '' : ' sem-img') + '">' + thumb + '</span>'
        + '<span class="busca-post-txt"><span class="busca-post-texto">' + (p.texto ? marcar(p.texto, q) : '<i>Sem legenda</i>') + '</span>'
        + '<span class="busca-post-meta">@' + marcar(p.usuario, q) + ' · ' + esc(p.quando) + (p.local ? ' · ' + marcar(p.local, q) : '') + '</span></span>';
      var im = el.querySelector('img');
      if (im) im.addEventListener('error', function () { el.querySelector('.busca-post-thumb').classList.add('falhou', 'sem-img'); });
      return el;
    }
    function noLugar(l, q) {
      var el = document.createElement('button');
      el.type = 'button'; el.className = 'busca-lugar'; el.setAttribute('data-busca-lugar', l.local);
      el.setAttribute('data-total', l.total);
      el.innerHTML = '<span class="busca-ic">' + SVG.pin + '</span><span class="busca-lugar-txt"><strong>' + marcar(l.local, q) + '</strong><small>'
        + l.total + (l.total === 1 ? ' publicação' : ' publicações') + '</small></span><span class="busca-ic-seta">' + SVG.seta + '</span>';
      return el;
    }
    function noTitulo(txt) { var d = document.createElement('div'); d.className = 'busca-subtitulo'; d.textContent = txt; return d; }
    function noAviso(txt) { var d = document.createElement('div'); d.className = 'texto-suave busca-vazio'; d.textContent = txt; return d; }
    // Nada encontrado: no Natal entra o globo de neve (modelo no buscaTela) em cima do texto
    function noNada(txt) {
      var d = noAviso(txt), tpl = document.getElementById('ntGloboBusca');
      if (tpl) { d.classList.add('com-globo'); d.insertBefore(tpl.content.firstElementChild.cloneNode(true), d.firstChild); }
      return d;
    }
    function noVerMais(txt, alvo) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'busca-ver-mais'; b.setAttribute('data-ir-modo', alvo);
      b.innerHTML = '<span>' + esc(txt) + '</span>' + SVG.seta; return b;
    }
    function noCarregando() { var d = document.createElement('div'); d.className = 'busca-carregando'; d.innerHTML = '<span class="feed-spinner"></span>'; return d; }
    // Coloca os nós nessa ordem: os que já estão lá são movidos (nada pisca); o resto sai.
    function montar(itens) {
      var atual = lista.firstChild;
      itens.forEach(function (el) {
        if (el === atual) { atual = atual.nextSibling; return; }
        lista.insertBefore(el, atual);
      });
      while (atual) { var prox = atual.nextSibling; lista.removeChild(atual); atual = prox; }
    }

    // ----- Estado inicial: Recentes (pessoas e termos) + Sugestões -----
    function mostrarInicio() {
      chips.hidden = true; lugar = null; res = null;
      var rec = lerRecentes();
      cabRec.hidden = !rec.length;
      var itens = rec.map(function (r) { return r.termo ? noTermo(r) : noPessoa(r, true); });
      var jaTem = {};
      rec.forEach(function (p) { if (p.usuario) jaTem[p.usuario] = true; });
      var sug = (sugCache || []).filter(function (p) { return !jaTem[p.usuario]; });
      if (sug.length) {
        itens.push(noTitulo('Sugestões'));
        sug.forEach(function (p) { itens.push(noPessoa(p, false)); });
      } else if (!rec.length && sugCache) {
        itens.push(noAviso('Pesquise pessoas, publicações e lugares.'));
      }
      montar(itens);
      if (!sugCache) carregarSugestoes().then(function () { if (aberta && !inp.value.trim()) mostrarInicio(); });
    }

    // ----- Resultados -----
    function comeca(p, nq) {
      return norm(p.usuario).indexOf(nq) === 0 || norm(p.nome).split(/\s+/).some(function (w) { return w.indexOf(nq) === 0; });
    }
    function filtrarLocal(q) {
      var nq = norm(q);
      var r = (sugCache || []).filter(function (p) { return norm(p.usuario).indexOf(nq) >= 0 || norm(p.nome).indexOf(nq) >= 0; });
      return r.filter(function (p) { return comeca(p, nq); }).concat(r.filter(function (p) { return !comeca(p, nq); }));
    }
    function marcarChip() {
      chips.querySelectorAll('.busca-chip').forEach(function (c) { c.classList.toggle('ativo', c.getAttribute('data-modo') === modo); });
    }
    function render() {
      if (!res) return;
      var q = res.q, itens = [];
      cabRec.hidden = true; chips.hidden = false; marcarChip();
      if (lugar) {
        var cab = document.createElement('div'); cab.className = 'busca-lugar-cab';
        cab.innerHTML = '<button type="button" class="btn-icone" data-busca-lugar-voltar aria-label="Voltar">' + SVG.voltar + '</button>'
          + '<span class="busca-ic">' + SVG.pin + '</span><span class="busca-lugar-txt"><strong>' + esc(lugar.local) + '</strong><small>'
          + lugar.total + (lugar.total === 1 ? ' publicação' : ' publicações') + '</small></span>';
        itens.push(cab);
        (lugar.posts || []).forEach(function (p) { itens.push(noPost(p, '')); });
        if (!lugar.posts) itens.push(noCarregando());
        montar(itens); return;
      }
      var pessoas = res.pessoas || [], posts = res.posts || [], lugares = res.lugares || [];
      if (modo === 'tudo') {
        if (pessoas.length) {
          itens.push(noTitulo('Pessoas'));
          pessoas.slice(0, 4).forEach(function (p) { itens.push(noPessoa(p, false)); });
          if (pessoas.length > 4) itens.push(noVerMais('Ver todas as pessoas', 'pessoas'));
        }
        if (posts.length) {
          itens.push(noTitulo('Publicações'));
          posts.slice(0, 6).forEach(function (p) { itens.push(noPost(p, q)); });
          if (posts.length > 6 || res.maisPosts) itens.push(noVerMais('Ver mais publicações', 'posts'));
        }
        if (lugares.length) {
          itens.push(noTitulo('Lugares'));
          lugares.slice(0, 3).forEach(function (l) { itens.push(noLugar(l, q)); });
          if (lugares.length > 3) itens.push(noVerMais('Ver todos os lugares', 'lugares'));
        }
      } else if (modo === 'pessoas') {
        pessoas.forEach(function (p) { itens.push(noPessoa(p, false)); });
      } else if (modo === 'posts') {
        posts.forEach(function (p) { itens.push(noPost(p, q)); });
        if (res.maisPosts) itens.push(noCarregando());
      } else if (modo === 'lugares') {
        lugares.forEach(function (l) { itens.push(noLugar(l, q)); });
      }
      if (!itens.length) {
        if (res.esperando) itens.push(noCarregando());
        else itens.push(noNada(modo === 'tudo' ? 'Nada encontrado para \u201c' + q + '\u201d.' : 'Nada nesta aba para \u201c' + q + '\u201d.'));
      }
      montar(itens);
    }
    function buscar(q) {
      lugar = null;
      var locais = filtrarLocal(q);
      res = { q: q, pessoas: locais, posts: [], lugares: [], esperando: true, maisPosts: false };
      render(); // pessoas na hora, com o que já está aqui
      var minha = ++seq;
      clearTimeout(timer);
      timer = setTimeout(function () {
        var u = encodeURIComponent(q);
        Promise.all([
          fetch('/buscar?q=' + u, H).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
          fetch('/buscar/posts?q=' + u, H).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
          fetch('/buscar/lugares?q=' + u, H).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
        ]).then(function (rs) {
          if (minha !== seq || inp.value.trim() !== q) return; // resposta atrasada: ignora
          var vistos = {};
          locais.forEach(function (p) { vistos[p.usuario] = true; });
          var extras = (rs[0] || []).filter(function (p) { return !vistos[p.usuario]; });
          res = { q: q, pessoas: locais.concat(extras), posts: rs[1] || [], lugares: rs[2] || [], esperando: false, maisPosts: (rs[1] || []).length >= 12 };
          render();
        });
      }, 150);
    }
    // Mais publicações (aba Publicações ou um lugar) ao chegar no fim
    function carregarMais() {
      if (carregandoMais || !res) return;
      var alvo = lugar || (modo === 'posts' ? res : null);
      if (!alvo || (lugar ? !lugar.mais : !res.maisPosts)) return;
      var arr = lugar ? lugar.posts : res.posts;
      if (!arr || !arr.length) return;
      carregandoMais = true;
      var url = '/buscar/posts?antes=' + arr[arr.length - 1].id_post + (lugar ? '&local=' + encodeURIComponent(lugar.local) : '&q=' + encodeURIComponent(res.q));
      var minha = seq;
      fetch(url, H).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }).then(function (novos) {
        carregandoMais = false;
        if (minha !== seq) return;
        novos = novos || [];
        if (lugar) { lugar.posts = lugar.posts.concat(novos); lugar.mais = novos.length >= 12; }
        else { res.posts = res.posts.concat(novos); res.maisPosts = novos.length >= 12; }
        render();
      });
    }
    function abrirLugar(local, total) {
      lugar = { local: local, total: total, posts: null, mais: false };
      render(); corpo.scrollTop = 0;
      var minha = seq;
      fetch('/buscar/posts?local=' + encodeURIComponent(local), H).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })
        .then(function (ps) { if (minha !== seq || !lugar || lugar.local !== local) return; lugar.posts = ps || []; lugar.mais = lugar.posts.length >= 12; render(); });
    }

    inp.addEventListener('input', function () {
      var q = inp.value.trim();
      btnLimparCampo.hidden = !inp.value;
      clearTimeout(timer);
      if (!q) { seq++; mostrarInicio(); return; }
      buscar(q);
    });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); guardarTermo(inp.value); inp.blur(); } });
    // Arrastar a lista esconde o teclado; perto do fim carrega mais
    corpo.addEventListener('touchmove', function () { if (document.activeElement === inp) inp.blur(); }, { passive: true });
    corpo.addEventListener('scroll', function () {
      if (corpo.scrollTop + corpo.clientHeight > corpo.scrollHeight - 400) carregarMais();
    }, { passive: true });
    chips.addEventListener('click', function (e) {
      var c = e.target.closest('.busca-chip'); if (!c) return;
      modo = c.getAttribute('data-modo'); lugar = null; corpo.scrollTop = 0; render();
    });

    // ----- Publicação por cima da busca -----
    function abrirPost(id) {
      guardarTermo(inp.value);
      postCorpo.innerHTML = '<div class="busca-carregando"><span class="feed-spinner"></span></div>';
      postView.hidden = false;
      if (document.activeElement === inp) inp.blur();
      try { history.pushState({ busca: 1, buscaPost: id }, ''); } catch (e) {}
      fetch('/p/' + id, H).then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (d) { if (postView.hidden) return; postCorpo.innerHTML = '<div class="feed feed-unico">' + d.html + '</div>'; })
        .catch(function () { fecharPost(true); location.href = '/p/' + id; });
    }
    function fecharPost(viaHistorico) {
      if (postView.hidden) return;
      postView.hidden = true;
      postCorpo.innerHTML = '';
      if (!viaHistorico && history.state && history.state.buscaPost) { try { history.back(); } catch (e) {} }
    }

    // ----- Abrir / fechar (com o histórico: o voltar do celular fecha a tela) -----
    function abrir(viaHistorico) {
      if (aberta) return;
      aberta = true;
      if (fechando) { clearTimeout(fechando); fechando = null; }
      tela.classList.remove('saindo');
      tela.hidden = false;
      if (mobile()) document.body.classList.add('sem-scroll');
      inp.value = ''; btnLimparCampo.hidden = true; modo = 'tudo';
      mostrarInicio();
      // Foco no mesmo toque (dentro do gesto): o teclado sobe junto com a tela
      try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); }
      if (!viaHistorico && window.history && history.pushState) { try { history.pushState({ busca: 1 }, ''); } catch (e) {} }
    }
    function fechar(viaHistorico) {
      if (!aberta) return;
      aberta = false;
      postView.hidden = true; postCorpo.innerHTML = '';
      inp.blur();
      document.body.classList.remove('sem-scroll');
      tela.classList.add('saindo');
      fechando = setTimeout(function () { tela.hidden = true; tela.classList.remove('saindo'); fechando = null; }, 160);
      if (!viaHistorico && history.state && history.state.busca) { try { history.back(); } catch (e) {} }
    }
    window.addEventListener('popstate', function (e) {
      var st = e.state || {};
      if (!postView.hidden && !st.buscaPost) fecharPost(true);
      if (aberta && !st.busca) fechar(true);
      else if (!aberta && st.busca) abrir(true);
    });
    // Voltou de um perfil para a página com a busca aberta no histórico: reabre
    if (history.state && history.state.busca) abrir(true);

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-busca-abrir]')) { e.preventDefault(); abrir(false); return; }
      if (e.target.closest('[data-busca-fechar]')) { fechar(false); return; }
      if (!aberta) return;
      if (e.target.closest('[data-busca-post-voltar]')) { fecharPost(false); return; }
      var rem = e.target.closest('[data-busca-remover]');
      if (rem) {
        e.preventDefault(); e.stopPropagation();
        var chave = rem.getAttribute('data-busca-remover');
        salvarRecentes(lerRecentes().filter(function (r) { return chaveRec(r) !== chave; }));
        mostrarInicio();
        return;
      }
      if (e.target.closest('[data-busca-limpar-recentes]')) { salvarRecentes([]); mostrarInicio(); return; }
      if (e.target.closest('[data-busca-limpar-campo]')) { inp.value = ''; btnLimparCampo.hidden = true; seq++; mostrarInicio(); inp.focus(); return; }
      var termo = e.target.closest('[data-busca-termo]');
      if (termo) { inp.value = termo.getAttribute('data-busca-termo'); btnLimparCampo.hidden = false; modo = 'tudo'; buscar(inp.value.trim()); return; }
      var vm = e.target.closest('[data-ir-modo]');
      if (vm) { modo = vm.getAttribute('data-ir-modo'); lugar = null; corpo.scrollTop = 0; render(); return; }
      if (e.target.closest('[data-busca-lugar-voltar]')) { lugar = null; render(); return; }
      var lg = e.target.closest('[data-busca-lugar]');
      if (lg) { abrirLugar(lg.getAttribute('data-busca-lugar'), parseInt(lg.getAttribute('data-total'), 10) || 0); return; }
      var po = e.target.closest('[data-busca-post-id]');
      if (po && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); abrirPost(po.getAttribute('data-busca-post-id')); return; }
      var it = e.target.closest('.busca-item');
      if (it) {
        // guarda nos recentes e deixa o link navegar normalmente para o perfil
        var p = porUser[it.getAttribute('data-busca-user')];
        if (p) {
          var rec = lerRecentes().filter(function (r) { return r.usuario !== p.usuario; });
          rec.unshift({ usuario: p.usuario, nome: p.nome, foto_perfil: p.foto_perfil || '' });
          salvarRecentes(rec);
        }
      }
    });
    tela.addEventListener('keydown', function (e) {
      var t = e.target.closest('[data-busca-termo]');
      if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); t.click(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !aberta) return;
      if (!postView.hidden) { fecharPost(false); return; }
      fechar(false);
    });
    // Clicar fora do painel fecha a busca (no desktop o resto da página fica visível ao lado)
    document.addEventListener('click', function (e) {
      if (!aberta) return;
      // o caminho do clique é medido na hora do toque: um item redesenhado no meio do clique
      // (lista que troca ao tocar num lugar) continua contando como dentro da busca
      var caminho = e.composedPath ? e.composedPath() : [];
      if (caminho.indexOf(tela) >= 0 || !document.body.contains(e.target)) return;
      if (e.target.closest('[data-busca-abrir]') || e.target.closest('.modal, .lightbox, .stview')) return;
      fechar(false);
    });
  })();

  /* ---------- Stories (estilo Instagram) ----------
     Publicar: folha com Câmera / Foto / Vídeo → o form #formStory envia o arquivo
     INTACTO (qualidade original). Assistir: visualizador em tela cheia com barras
     de progresso, toque avança/volta, segurar pausa, arrastar para baixo fecha. */
  (function () {
    var metaCsrfSt = document.querySelector('meta[name="csrf-token"]');
    var CSRF = metaCsrfSt ? metaCsrfSt.getAttribute('content') : '';

    // --- Vídeo comprimido pelo iPhone ---
    // Ao escolher um vídeo pela "Fototeca", o iOS recomprime para 480×360 (~0,7 Mbps)
    // ANTES de entregar ao site — é o seletor nativo do sistema, não dá para desligar
    // pelo navegador. O jeito de mandar o original é pelo app Arquivos ("Escolher Arquivo").
    // Aqui a gente detecta o vídeo miúdo e explica o caminho na hora.
    var EH_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    function medirVideo(file) {
      return new Promise(function (resolve) {
        if (!file || file.type.indexOf('video/') !== 0 || !window.URL) return resolve(null);
        var v = document.createElement('video');
        var url = URL.createObjectURL(file);
        var pronto = false;
        function fim(r) { if (pronto) return; pronto = true; try { URL.revokeObjectURL(url); } catch (e) {} resolve(r); }
        v.preload = 'metadata'; v.muted = true; v.playsInline = true;
        v.onloadedmetadata = function () { fim({ w: v.videoWidth, h: v.videoHeight, dur: v.duration }); };
        v.onerror = function () { fim(null); };
        setTimeout(function () { fim(null); }, 4000);
        v.src = url;
      });
    }
    function videoComprimido(info, file) {
      if (!info || !info.w) return false;
      var maior = Math.max(info.w, info.h);
      // 480×360 é a assinatura do iOS; abaixo de 720 no lado maior consideramos "reduzido"
      var kbps = info.dur ? (file.size * 8 / info.dur / 1000) : 0;
      return maior <= 640 || (maior < 720 && kbps && kbps < 1500);
    }
    var vqModal = null;
    // Folha explicativa. onContinuar() = enviar assim mesmo; onTrocar() = desistir e escolher de novo.
    function folhaVideoComprimido(info, onContinuar, onTrocar) {
      if (!vqModal) {
        vqModal = document.createElement('div');
        vqModal.className = 'modal sheet-share vq-modal';
        vqModal.setAttribute('aria-hidden', 'true'); vqModal.hidden = true;
        vqModal.innerHTML = '<div class="modal-card share-card vq-card">'
          + '<div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span><span class="sheet-titulo">Qualidade do vídeo</span>'
          + '<button type="button" class="sheet-x" data-vq-trocar aria-label="Fechar">&times;</button></div>'
          + '<div class="vq-topo"><span class="vq-icone"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/></svg></span><div><strong>O iPhone comprimiu esse vídeo</strong>'
          + '<small data-vq-dims></small></div></div>'
          + '<p class="vq-txt">Ao escolher pela <strong>Fototeca</strong>, o iOS reduz o vídeo para 480p antes de entregar ao site. É do sistema, não do app. Para enviar na qualidade original:</p>'
          + '<ol class="vq-passos">'
          + '<li>No app <strong>Fotos</strong>, abra o vídeo → <strong>Compartilhar</strong> → <strong>Salvar em Arquivos</strong>.</li>'
          + '<li>Volte aqui, toque em <strong>+</strong> e escolha <strong>Escolher Arquivo</strong> (em vez de Fototeca).</li>'
          + '</ol>'
          + '<div class="vq-acoes"><button type="button" class="btn btn-primario" data-vq-trocar>Vou enviar pelo Arquivos</button>'
          + '<button type="button" class="btn btn-secundario" data-vq-continuar>Enviar assim mesmo</button></div>'
          + '</div>';
        document.body.appendChild(vqModal);
      }
      vqModal.querySelector('[data-vq-dims]').textContent = info.w + '×' + info.h + (info.dur ? ' · ' + Math.round(info.dur) + 's' : '');
      var fechar = function () { vqModal.hidden = true; vqModal.setAttribute('aria-hidden', 'true'); vqModal.onclick = null; };
      vqModal.onclick = function (e) {
        if (e.target.closest('[data-vq-continuar]')) { fechar(); onContinuar && onContinuar(); }
        else if (e.target.closest('[data-vq-trocar]') || e.target === vqModal) { fechar(); onTrocar && onTrocar(); }
      };
      vqModal.hidden = false; vqModal.setAttribute('aria-hidden', 'false');
    }
    // Uso: checarVideo(file).then(function (ok) { if (ok) segue; })
    function checarVideo(file) {
      if (!EH_IOS || !file || file.type.indexOf('video/') !== 0) return Promise.resolve(true);
      return medirVideo(file).then(function (info) {
        if (!videoComprimido(info, file)) return true;
        return new Promise(function (resolve) { folhaVideoComprimido(info, function () { resolve(true); }, function () { resolve(false); }); });
      });
    }
    window.__checarVideo = checarVideo;
    window.__folhaVideoComprimido = folhaVideoComprimido;

    // --- Publicar: o + abre direto a galeria do celular (foto OU vídeo num seletor só).
    // Depois de escolher, abre o COMPOSITOR (preview em tela cheia + "Compartilhar no
    // story", como no Instagram) e publica por AJAX — sem recarregar a página. ---
    var criarSheet = null;
    function abrirCriarStory() {
      var form = document.getElementById('formStory');
      if (!form) return;
      if (!criarSheet) {
        criarSheet = document.createElement('div');
        criarSheet.className = 'modal sheet-share';
        criarSheet.hidden = true; criarSheet.setAttribute('aria-hidden', 'true');
        criarSheet.innerHTML = '<div class="modal-card share-card">'
          + '<div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span><span class="sheet-titulo">Criar story</span>'
          + '<button type="button" class="sheet-x" data-cs-fechar aria-label="Fechar">&times;</button></div>'
          + '<div class="criar-story-ops">'
          + '<button type="button" class="criar-story-op" data-cs="camera"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>Câmera</button>'
          + '<button type="button" class="criar-story-op" data-cs="galeria"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>Galeria</button>'
          + '<button type="button" class="criar-story-op" data-cs="texto"><span class="cs-aa">Aa</span>Texto</button>'
          + '</div></div>';
        document.body.appendChild(criarSheet);
        criarSheet.addEventListener('click', function (ev) {
          var op = ev.target.closest('[data-cs]');
          if (ev.target.closest('[data-cs-fechar]') || ev.target === criarSheet) { fecharCriar(); return; }
          if (!op) return;
          var qual = op.getAttribute('data-cs');
          fecharCriar();
          if (qual === 'galeria') { var picker = form.querySelector('[data-story-picker]'); if (picker) { picker.value = ''; picker.click(); } }
          else if (qual === 'camera') { var cam = form.querySelector('[data-camera]'); if (cam) cam.click(); }
          else if (qual === 'texto') { if (window.AnjoStoryEditor) window.AnjoStoryEditor.abrir(null, false, { enviar: publicarStory }); }
        });
      }
      criarSheet.hidden = false; criarSheet.setAttribute('aria-hidden', 'false');
    }
    function fecharCriar() { if (criarSheet) { criarSheet.hidden = true; criarSheet.setAttribute('aria-hidden', 'true'); } }
    document.addEventListener('click', function (e) {
      if (!e.target.closest('[data-add-story]')) return;
      abrirCriarStory();
    });

    var comp = null, compFile = null, compEhVideo = false, compUrl = '', compMencoes = [];
    function renderMencoes() {
      if (!comp) return;
      var box = comp.querySelector('.stcomp-chips');
      if (!compMencoes.length) { box.hidden = true; box.innerHTML = ''; return; }
      box.hidden = false;
      box.innerHTML = compMencoes.map(function (m) {
        return '<span class="stcomp-chip">@' + m.usuario
          + '<button type="button" class="stcomp-chip-x" data-tirar-mencao="' + m.id + '" aria-label="Remover marcação">&times;</button></span>';
      }).join('');
    }
    function montarComposer() {
      if (comp) return;
      comp = document.createElement('div');
      comp.className = 'stcomp';
      comp.hidden = true;
      comp.innerHTML =
        '<div class="stview-cab"><span class="stview-nome">Novo story</span>'
        + '<button type="button" class="stview-x" data-comp-fechar aria-label="Cancelar">&times;</button></div>'
        + '<div class="stcomp-media"></div>'
        + '<div class="stcomp-acoes">'
        + '  <button type="button" class="stcomp-marcar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.3" fill="currentColor"/></svg> Marcar pessoas</button>'
        + '  <span class="stcomp-chips" hidden></span>'
        + '</div>'
        + '<button type="button" class="btn btn-primario stcomp-enviar">Compartilhar no story</button>';
      document.body.appendChild(comp);
      comp.querySelector('[data-comp-fechar]').addEventListener('click', fecharComposer);
      comp.querySelector('.stcomp-enviar').addEventListener('click', enviarStory);
      // Marcar pessoas (pode várias): cada marcada recebe no Direct o card com "Repostar"
      comp.querySelector('.stcomp-marcar').addEventListener('click', function () {
        abrirSeletorPessoa('Marcar pessoas no story', function (pessoas) {
          pessoas.forEach(function (p) {
            if (compMencoes.some(function (m) { return m.id === p.id; })) return;
            compMencoes.push({ id: p.id, usuario: p.usuario });
          });
          renderMencoes();
        });
      });
      comp.querySelector('.stcomp-chips').addEventListener('click', function (e) {
        var b = e.target.closest('[data-tirar-mencao]');
        if (!b) return;
        compMencoes = compMencoes.filter(function (m) { return m.id !== b.getAttribute('data-tirar-mencao'); });
        renderMencoes();
      });
    }
    function fecharComposer() {
      if (!comp) return;
      comp.hidden = true;
      document.body.classList.remove('sem-scroll');
      if (compUrl) { URL.revokeObjectURL(compUrl); compUrl = ''; }
      compFile = null;
    }
    // Publica a partir do EDITOR (foto já montada em JPEG / vídeo + sobreposições em JSON)
    function publicarStory(arquivo, meta) {
      var fd = new FormData();
      var form = document.getElementById('formStory');
      var tk = (form && form.querySelector('input[name="_csrf"]')) || document.querySelector('input[name="_csrf"]');
      if (tk) fd.append('_csrf', tk.value);
      fd.append(meta.ehVideo ? 'video' : 'imagem', arquivo, arquivo.name || (meta.ehVideo ? 'story.mp4' : 'story.jpg'));
      if (meta.mencoes && meta.mencoes.length) fd.append('mencao', meta.mencoes.join(','));
      if (meta.sobreposicoes && meta.sobreposicoes.length) fd.append('sobreposicoes', JSON.stringify(meta.sobreposicoes));
      return fetch('/stories', { method: 'POST', headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'X-CSRF-Token': CSRF }, body: fd })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function () {
          invalidarDados();
          toast('Story publicado');
          var anel = document.querySelector('.story-ring.eu-story');
          if (anel) {
            anel.classList.remove('sem'); anel.classList.add('tem');
            var meuId = anel.getAttribute('data-meu-id');
            if (meuId) { anel.setAttribute('data-ver-stories', meuId); anel.removeAttribute('data-add-story'); }
          }
        })
        .catch(function (e) { toast('Não foi possível publicar. Tente de novo.'); throw e; });
    }
    function abrirComposer(file, ehVideo) {
      if (window.AnjoStoryEditor) { window.AnjoStoryEditor.abrir(file, ehVideo, { enviar: publicarStory }); return; }
      montarComposer();
      compFile = file; compEhVideo = ehVideo;
      if (compUrl) URL.revokeObjectURL(compUrl);
      compUrl = URL.createObjectURL(file);
      var box = comp.querySelector('.stcomp-media');
      box.innerHTML = '';
      if (ehVideo) {
        var v = document.createElement('video');
        v.src = compUrl; v.controls = false; v.autoplay = true; v.muted = true; v.loop = true; v.playsInline = true;
        box.appendChild(v);
      } else {
        var img = document.createElement('img');
        img.src = compUrl; img.alt = '';
        box.appendChild(img);
      }
      var btn = comp.querySelector('.stcomp-enviar');
      btn.disabled = false; btn.textContent = 'Compartilhar no story';
      compMencoes = [];
      renderMencoes();
      comp.hidden = false;
      document.body.classList.add('sem-scroll');
    }
    function enviarStory() {
      if (!compFile) return;
      var form = document.getElementById('formStory');
      var btn = comp.querySelector('.stcomp-enviar');
      btn.disabled = true; btn.textContent = 'Publicando…';
      var fd = new FormData();
      var tk = (form && form.querySelector('input[name="_csrf"]')) || document.querySelector('input[name="_csrf"]');
      if (tk) fd.append('_csrf', tk.value);
      fd.append(compEhVideo ? 'video' : 'imagem', compFile, compFile.name || (compEhVideo ? 'story.mp4' : 'story.jpg'));
      if (compMencoes.length) fd.append('mencao', compMencoes.map(function (m) { return m.id; }).join(','));
      fetch('/stories', { method: 'POST', headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'X-CSRF-Token': CSRF }, body: fd })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function () {
          invalidarDados();
          fecharComposer();
          toast('Story publicado');
          // Anel "Seu story" vira dourado na hora, sem recarregar
          var anel = document.querySelector('.story-ring.eu-story');
          if (anel) {
            anel.classList.remove('sem'); anel.classList.add('tem');
            var meuId = anel.getAttribute('data-meu-id');
            if (meuId) { anel.setAttribute('data-ver-stories', meuId); anel.removeAttribute('data-add-story'); }
          }
        })
        .catch(function () {
          btn.disabled = false; btn.textContent = 'Compartilhar no story';
          toast('Não foi possível publicar. Tente de novo.');
        });
    }

    document.addEventListener('change', function (e) {
      var form = e.target.form;
      if (!form || form.id !== 'formStory') return;
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var ehVideo = e.target.hasAttribute('data-story-picker')
        ? file.type.indexOf('video/') === 0
        : e.target.hasAttribute('data-video');
      e.target.value = ''; // libera para escolher de novo depois
      if (!ehVideo) { abrirComposer(file, false); return; }
      // Vídeo do iPhone comprimido pela Fototeca? Explica antes de abrir o compositor
      checarVideo(file).then(function (ok) { if (ok) abrirComposer(file, true); });
    });

    // --- "Repostar esse story" (card de menção no Direct): monta a ARTE e abre o
    // COMPOSITOR — a pessoa VÊ como vai ficar antes de compartilhar. Foto vira a
    // composição com fundo dourado da marca + logo do Mendes + crédito; vídeo abre
    // direto no compositor com preview. ---
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-repostar-story]');
      if (!b || b.disabled) return;
      b.disabled = true;
      var rotulo = b.textContent;
      b.textContent = 'Preparando…';
      function liberar() { b.disabled = false; b.textContent = rotulo; }
      function falha() { liberar(); toast('Não foi possível preparar o repost.'); }

      var vid = b.getAttribute('data-rps-video');
      if (vid) {
        fetch(vid)
          .then(function (r) { return r.ok ? r.blob() : Promise.reject(); })
          .then(function (blob) {
            liberar();
            abrirComposer(new File([blob], 'repost.mp4', { type: blob.type || 'video/mp4' }), true);
          })
          .catch(falha);
        return;
      }
      var img = b.getAttribute('data-rps-img');
      if (!img) { falha(); return; }
      var autor = b.getAttribute('data-rps-autor') || '';
      var foto = new Image(), logo = new Image();
      var pend = 2, temLogo = true, morto = false;
      function pronto() {
        if (--pend > 0 || morto) return;
        try {
          var W = 1080, H = 1920;
          var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
          var ctx = cv.getContext('2d');
          var grad = ctx.createLinearGradient(0, 0, 0, H);
          grad.addColorStop(0, '#e9bb55'); grad.addColorStop(0.5, '#d4a017'); grad.addColorStop(1, '#9c750e');
          ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
          if (temLogo && logo.naturalWidth) { // logo da marca no topo
            var lw = 280, lh = logo.naturalHeight * (lw / logo.naturalWidth);
            ctx.globalAlpha = 0.95;
            ctx.drawImage(logo, (W - lw) / 2, 120, lw, lh);
            ctx.globalAlpha = 1;
          }
          // foto original emoldurada no centro, com cantos arredondados e sombra
          var maxW = W * 0.78, maxH = H * 0.56;
          var esc = Math.min(maxW / foto.naturalWidth, maxH / foto.naturalHeight);
          var fw = foto.naturalWidth * esc, fh = foto.naturalHeight * esc;
          var fx = (W - fw) / 2, fy = (H - fh) / 2 + 30, r = 36;
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24;
          ctx.beginPath();
          ctx.moveTo(fx + r, fy);
          ctx.arcTo(fx + fw, fy, fx + fw, fy + fh, r);
          ctx.arcTo(fx + fw, fy + fh, fx, fy + fh, r);
          ctx.arcTo(fx, fy + fh, fx, fy, r);
          ctx.arcTo(fx, fy, fx + fw, fy, r);
          ctx.closePath();
          ctx.fillStyle = '#000'; ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.clip();
          ctx.drawImage(foto, fx, fy, fw, fh);
          ctx.restore();
          ctx.fillStyle = 'rgba(20,12,0,0.8)';
          ctx.font = '600 40px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('Story de @' + autor, W / 2, fy + fh + 90);
          cv.toBlob(function (blob) {
            if (!blob) { falha(); return; }
            liberar();
            abrirComposer(new File([blob], 'repost.jpg', { type: 'image/jpeg' }), false);
          }, 'image/jpeg', 0.92);
        } catch (x) { falha(); }
      }
      foto.onload = pronto;
      foto.onerror = function () { morto = true; falha(); };
      logo.onload = pronto;
      logo.onerror = function () { temLogo = false; pronto(); }; // sem logo, segue só com o fundo
      foto.src = img;
      logo.src = '/img/logo.png';
    });

    // --- Visualizador ---
    var view = null, barras = null, mediaBox = null, avEl = null, nomeEl = null, tempoEl = null,
      vistosEl = null, delBtn = null, somBtn = null;
    var rodapeEl = null, respEl = null, enviarEl = null, likeEl = null, fwdEl = null, fwdModal = null, vistosModal = null, delModal = null, mrcModal = null, mrcPessoa = null;
    var palcoEl = null, cuboEl = null, faceEl = null, vizPrevEl = null, vizNextEl = null, quadroEl = null;
    var swipeX = null, gesto = '', cuboDir = 0, cuboW = 0;
    var vUltY = 0, vUltT = 0, vVel = 0; // arrasto vertical: velocidade do dedo (px/ms) p/ "flick" fechar
    var dadosCache = null, dadosEm = 0, dadosPromessa = null; // /stories/dados em cache: abrir é instantâneo

    // Busca (ou reaproveita) os stories. Fresco por 40s; fica pré-carregado no mural.
    function carregarDados(forcar) {
      if (!forcar && dadosCache && Date.now() - dadosEm < 40000) return Promise.resolve(dadosCache);
      if (dadosPromessa) return dadosPromessa;
      dadosPromessa = fetch('/stories/dados', { headers: { 'Accept': 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (gs) { dadosCache = gs; dadosEm = Date.now(); return gs; })
        .finally(function () { dadosPromessa = null; });
      return dadosPromessa;
    }
    function invalidarDados() { dadosCache = null; dadosEm = 0; }

    // Pula direto para outro grupo (clique na prévia lateral do desktop)
    function irParaGrupo(idx) {
      if (!grupos[idx]) return;
      gi = idx;
      var g = grupos[gi];
      ii = g.eu ? 0 : g.itens.findIndex(function (it) { return !it.visto; });
      if (ii < 0) ii = 0;
      mostrar();
    }

    // Prévias laterais (desktop): foto escurecida + avatar + nome + tempo do grupo vizinho
    function atualizarVizinhos() {
      [[vizPrevEl, grupos[gi - 1]], [vizNextEl, grupos[gi + 1]]].forEach(function (par) {
        var el = par[0], g = par[1];
        if (!el) return;
        if (!g) { el.hidden = true; return; }
        el.hidden = false;
        var it = g.itens[0];
        var av = g.foto_perfil ? '<img src="' + escSt(g.foto_perfil) + '" alt="">' : escSt((g.nome || '?').trim().charAt(0).toUpperCase());
        el.innerHTML = (it.imagem ? '<img class="stviz-fundo" src="' + escSt(it.imagem) + '" alt="">' : '<span class="stviz-fundo-video"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg></span>')
          + '<span class="stviz-info"><span class="stviz-av">' + av + '</span>'
          + '<span class="stviz-nome">' + escSt(g.usuario) + '</span>'
          + '<span class="stviz-tempo">' + tempoRelJs(g.itens[g.itens.length - 1].criado_em) + '</span></span>';
      });
    }

    // Story vizinho na direção do arrasto (1 = próximo, -1 = anterior)
    function vizinhoDe(dir) {
      var g = grupos[gi];
      if (!g) return null;
      if (dir > 0) return g.itens[ii + 1] || (grupos[gi + 1] && grupos[gi + 1].itens[0]) || null;
      return g.itens[ii - 1] || (grupos[gi - 1] && grupos[gi - 1].itens[grupos[gi - 1].itens.length - 1]) || null;
    }
    // Prepara o cubo 3D: a tela vira a face frontal; o vizinho entra na face lateral
    function prepararCubo(w, dir) {
      cuboW = w; cuboDir = dir;
      cuboEl.style.transition = 'none';
      cuboEl.style.transform = 'translateZ(' + (-w / 2) + 'px)';
      mediaBox.style.transform = 'rotateY(0deg) translateZ(' + (w / 2) + 'px)';
      faceEl.style.display = 'grid'; // a face só existe durante o giro
      faceEl.style.transform = 'rotateY(' + (dir * 90) + 'deg) translateZ(' + (w / 2) + 'px)';
      faceEl.innerHTML = '';
      var viz = vizinhoDe(dir);
      if (viz && viz.imagem) {
        var im = document.createElement('img');
        im.src = viz.imagem; im.alt = '';
        faceEl.appendChild(im);
      } else if (viz && viz.video) {
        faceEl.innerHTML = '<div class="fviz-video"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg></div>';
      }
    }
    function limparCubo() {
      cuboEl.style.transition = ''; cuboEl.style.transform = '';
      mediaBox.style.transform = '';
      faceEl.style.transform = ''; faceEl.style.display = ''; faceEl.innerHTML = '';
      cuboDir = 0; cuboW = 0; gesto = '';
    }
    var grupos = [], gi = 0, ii = 0;
    var raf = 0, t0 = 0, decorrido = 0, dur = 5000, pausado = false, videoEl = null;
    var pressT = 0, swipeY = -1, mostrarSeq = 0;

    // Folha "Visualizações" (só no MEU story): quem viu, com coração ao lado de quem curtiu.
    var CORACAO_MINI = '<svg class="visto-coracao" viewBox="0 0 24 24" fill="currentColor" width="18" height="18" aria-label="Curtiu"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';
    function abrirVistos() {
      var item = grupos[gi] && grupos[gi].itens[ii];
      if (!item || !(grupos[gi] && grupos[gi].eu)) return;
      pausar(true);
      if (!vistosModal) {
        vistosModal = document.createElement('div');
        vistosModal.className = 'modal sheet-share stview-fwd-modal';
        vistosModal.hidden = true;
        vistosModal.setAttribute('aria-hidden', 'true');
        vistosModal.innerHTML = '<div class="modal-card share-card">'
          + '<div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span>'
          + '<span class="sheet-titulo">Visualizações</span>'
          + '<button type="button" class="sheet-x" data-fechar-modal aria-label="Fechar">&times;</button></div>'
          + '<div class="share-lista vistos-lista"></div></div>';
        document.body.appendChild(vistosModal);
        vistosModal.addEventListener('click', function (e) {
          if (e.target.closest('[data-fechar-modal]') || e.target === vistosModal) pausar(false);
        });
      }
      var lista = vistosModal.querySelector('.vistos-lista');
      lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Carregando…</div>';
      vistosModal.hidden = false; vistosModal.setAttribute('aria-hidden', 'false');
      fetch('/stories/' + item.id_story + '/vistos', { headers: { 'Accept': 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (pessoas) {
          if (!pessoas.length) { lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Ninguém viu ainda.</div>'; return; }
          var curtidas = pessoas.filter(function (p) { return p.curtiu; }).length;
          lista.innerHTML = '<div class="vistos-resumo"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg> ' + pessoas.length + (pessoas.length === 1 ? ' visualização' : ' visualizações')
            + (curtidas ? ' · <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg> ' + curtidas + (curtidas === 1 ? ' curtida' : ' curtidas') : '') + '</div>'
            + pessoas.map(function (p) {
            var av = p.foto_perfil ? '<img src="' + escSt(p.foto_perfil) + '" alt="">' : escSt((p.nome || '?').trim().charAt(0).toUpperCase());
            return '<a class="share-item" href="/u/' + encodeURIComponent(p.usuario) + '">'
              + '<span class="share-av">' + av + '</span>'
              + '<span class="share-txt"><span class="share-nome">' + escSt(p.nome) + '</span>'
              + '<span class="share-user">@' + escSt(p.usuario) + '</span></span>'
              + (p.curtiu ? CORACAO_MINI : '')
              + '</a>';
          }).join('');
        })
        .catch(function () { lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Não foi possível carregar.</div>'; });
    }

    // Folha "Encaminhar no Direct": lista a equipe; tocar numa pessoa envia o story.
    function abrirEncaminhar() {
      var item = grupos[gi] && grupos[gi].itens[ii];
      if (!item) return;
      pausar(true);
      if (!fwdModal) {
        fwdModal = document.createElement('div');
        fwdModal.className = 'modal sheet-share stview-fwd-modal';
        fwdModal.hidden = true;
        fwdModal.setAttribute('aria-hidden', 'true');
        fwdModal.innerHTML = '<div class="modal-card share-card">'
          + '<div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span>'
          + '<span class="sheet-titulo">Enviar para</span>'
          + '<button type="button" class="sheet-x" data-fechar-modal aria-label="Fechar">&times;</button></div>'
          + '<div class="share-lista fwd-lista"></div></div>';
        document.body.appendChild(fwdModal);
        fwdModal.addEventListener('click', function (e) {
          if (e.target.closest('[data-fechar-modal]') || e.target === fwdModal) { pausar(false); return; }
          var b = e.target.closest('[data-fwd-para]');
          if (!b) return;
          b.disabled = true;
          fetch('/stories/' + (grupos[gi] && grupos[gi].itens[ii] || {}).id_story + '/encaminhar', {
            method: 'POST',
            headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ para: b.getAttribute('data-fwd-para') }),
          })
            .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
            .then(function () {
              toast('Enviado no Direct.');
              fwdModal.setAttribute('hidden', ''); fwdModal.setAttribute('aria-hidden', 'true');
              pausar(false);
            })
            .catch(function () { toast('Não foi possível enviar.'); })
            .finally(function () { b.disabled = false; });
        });
      }
      var lista = fwdModal.querySelector('.fwd-lista');
      lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Carregando…</div>';
      fwdModal.hidden = false; fwdModal.setAttribute('aria-hidden', 'false');
      fetch('/buscar?q=', { headers: { 'Accept': 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (pessoas) {
          if (!pessoas.length) { lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Ninguém disponível.</div>'; return; }
          lista.innerHTML = pessoas.map(function (p) {
            var av = p.foto_perfil ? '<img src="' + escSt(p.foto_perfil) + '" alt="">' : escSt((p.nome || '?').trim().charAt(0).toUpperCase());
            return '<button type="button" class="share-item" data-fwd-para="' + escSt(String(p.id_usuario || '')) + '">'
              + '<span class="share-av">' + av + '</span>'
              + '<span class="share-txt"><span class="share-nome">' + escSt(p.nome) + '</span>'
              + '<span class="share-user">@' + escSt(p.usuario) + '</span></span></button>';
          }).join('');
        })
        .catch(function () { lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Não foi possível carregar.</div>'; });
    }

    function tempoRelJs(iso) {
      var seg = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
      if (seg < 60) return 'agora';
      if (seg < 3600) return Math.floor(seg / 60) + ' min';
      if (seg < 86400) return Math.floor(seg / 3600) + ' h';
      // destaques guardam stories antigos: dias, depois semanas
      if (seg < 604800) return Math.floor(seg / 86400) + ' d';
      return Math.floor(seg / 604800) + ' sem';
    }
    function escSt(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }

    function montarView() {
      if (view) return;
      view = document.createElement('div');
      view.className = 'stview';
      view.hidden = true;
      view.innerHTML =
        '<button type="button" class="stview-viz prev" hidden aria-label="Story anterior"></button>'
        + '<div class="stview-centro">'
        + '<div class="stview-quadro">'
        + '<div class="stview-progresso"></div>'
        + '<div class="stview-cab">'
        + '  <a class="stview-autor" href="#" title="Ver perfil">'
        + '    <span class="stview-av"></span>'
        + '    <span class="stview-nome"></span>'
        + '  </a><span class="stview-tempo"></span>'
        + '  <span class="stview-esp" aria-hidden="true"></span>'
        + '  <button type="button" class="stview-som" hidden aria-label="Som"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg></button>'
        + '  <button type="button" class="stview-x" aria-label="Fechar">&times;</button>'
        + '</div>'
        + '<div class="stview-palco"><div class="stview-cubo"><div class="stview-media"></div><div class="stview-face" aria-hidden="true"></div></div></div>'
        + '<div class="stview-tap prev" aria-hidden="true"></div>'
        + '<div class="stview-tap next" aria-hidden="true"></div>'
        + '<button type="button" class="stview-vistos" hidden></button>'
        + '<button type="button" class="stview-del" hidden title="Apagar story" aria-label="Apagar story">'
        + '  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
        + '</button>'
        + '<button type="button" class="stview-marcar" hidden title="Marcar pessoa neste story" aria-label="Marcar pessoa">@</button>'
        + '<button type="button" class="stview-destacar" hidden title="Adicionar a um destaque do perfil" aria-label="Destacar"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M15.6 9.3a2.3 2.3 0 0 0-3.3 0l-.3.3-.3-.3a2.3 2.3 0 0 0-3.3 3.3l3.6 3.4 3.6-3.4a2.3 2.3 0 0 0 0-3.3z"/></svg><span>Destaque</span></button>'
        + '<div class="stview-reacoes" aria-hidden="true">' + ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'].map(function (e) { return '<button type="button" class="stview-reacao" data-reacao="' + e + '">' + e + '</button>'; }).join('') + '</div>'
        + '<div class="stview-rodape" hidden>'
        + '  <input class="stview-resp" type="text" placeholder="Responder…" maxlength="500" autocomplete="off">'
        + '  <button type="button" class="stview-enviar" hidden>Enviar</button>'
        + '  <button type="button" class="stview-like" aria-label="Curtir">'
        + '    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>'
        + '  </button>'
        + '  <button type="button" class="stview-fwd" aria-label="Encaminhar no Direct">'
        + '    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>'
        + '  </button>'
        + '</div>'
        + '</div>'
        + '<button type="button" class="stview-seta prev" aria-label="Anterior"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg></button>'
        + '<button type="button" class="stview-seta next" aria-label="Próximo"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg></button>'
        + '</div>'
        + '<button type="button" class="stview-viz next" hidden aria-label="Próximo story"></button>';
      document.body.appendChild(view);
      barras = view.querySelector('.stview-progresso');
      mediaBox = view.querySelector('.stview-media');
      palcoEl = view.querySelector('.stview-palco');
      quadroEl = view.querySelector('.stview-quadro');
      cuboEl = view.querySelector('.stview-cubo');
      faceEl = view.querySelector('.stview-face');
      vizPrevEl = view.querySelector('.stview-viz.prev');
      vizNextEl = view.querySelector('.stview-viz.next');

      // Desktop: prévias dos vizinhos clicáveis + setinhas de navegação (como o IG web)
      vizPrevEl.addEventListener('click', function () { irParaGrupo(gi - 1); });
      vizNextEl.addEventListener('click', function () { irParaGrupo(gi + 1); });
      view.querySelector('.stview-seta.prev').addEventListener('click', anterior);
      view.querySelector('.stview-seta.next').addEventListener('click', proximo);
      avEl = view.querySelector('.stview-av');
      nomeEl = view.querySelector('.stview-nome');
      tempoEl = view.querySelector('.stview-tempo');
      vistosEl = view.querySelector('.stview-vistos');
      delBtn = view.querySelector('.stview-del');
      somBtn = view.querySelector('.stview-som');

      view.querySelector('.stview-x').addEventListener('click', fecharView);
      // "Destaque": pausa e pede para a folha de destaques (módulo Destaques) abrir com este story
      view.querySelector('.stview-destacar').addEventListener('click', function (e) {
        e.stopPropagation();
        var it = grupos[gi] && grupos[gi].itens[ii];
        if (!it) return;
        pausar(true);
        document.dispatchEvent(new CustomEvent('story:destacar', { detail: { id_story: it.id_story } }));
      });
      // Clique no autor: navegação normal do link, sem disparar pausa/troca de story
      var autorEl = view.querySelector('.stview-autor');
      ['pointerdown', 'pointerup', 'touchstart', 'touchend'].forEach(function (ev) {
        autorEl.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
      });
      autorEl.addEventListener('click', function (e) { e.stopPropagation(); pararTempo(); });

      // --- Responder / curtir / encaminhar (nos stories dos outros) ---
      rodapeEl = view.querySelector('.stview-rodape');
      respEl = view.querySelector('.stview-resp');
      enviarEl = view.querySelector('.stview-enviar');
      likeEl = view.querySelector('.stview-like');
      fwdEl = view.querySelector('.stview-fwd');

      // Teclado do celular: a barra sobe junto (visualViewport) — nada fica escondido
      function ajustarTeclado() {
        if (!window.visualViewport || !rodapeEl) return;
        var vv = window.visualViewport;
        var dif = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
        rodapeEl.style.transform = dif ? 'translateY(-' + dif + 'px)' : '';
      }
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', ajustarTeclado);
        window.visualViewport.addEventListener('scroll', ajustarTeclado);
      }

      function enviarResposta() {
        var item = grupos[gi] && grupos[gi].itens[ii];
        var texto = respEl.value.trim();
        if (!item || !texto) return;
        respEl.disabled = true; enviarEl.disabled = true;
        fetch('/stories/' + item.id_story + '/responder', {
          method: 'POST',
          headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ texto: texto }),
        })
          .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
          .then(function () { respEl.value = ''; atualizarBarraResp(); toast('Resposta enviada.'); respEl.blur(); })
          .catch(function () { toast('Não foi possível responder.'); })
          .finally(function () { respEl.disabled = false; enviarEl.disabled = false; });
      }
      // Digitando: aparece o "Enviar", somem coração/avião e o fundo escurece (como no IG)
      function atualizarBarraResp() {
        var tem = !!respEl.value.trim();
        enviarEl.hidden = !tem;
        likeEl.hidden = tem;
        fwdEl.hidden = tem;
      }
      respEl.addEventListener('input', atualizarBarraResp);
      respEl.addEventListener('focus', function () {
        pausar(true);
        view.classList.add('respondendo');
        setTimeout(ajustarTeclado, 80); // o teclado leva um instante para abrir
      });
      respEl.addEventListener('blur', function () {
        view.classList.remove('respondendo');
        rodapeEl.style.transform = '';
        atualizarBarraResp();
        if (!view.hidden) pausar(false);
      });
      respEl.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        enviarResposta();
      });
      enviarEl.addEventListener('pointerdown', function (e) { e.preventDefault(); }); // não rouba o foco do input
      enviarEl.addEventListener('click', enviarResposta);
      // Reações rápidas (aparecem ao tocar em "Responder…"): mandam o emoji como resposta no Direct
      var reacoesEl = view.querySelector('.stview-reacoes');
      reacoesEl.addEventListener('pointerdown', function (e) { e.preventDefault(); });
      reacoesEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-reacao]');
        var item = grupos[gi] && grupos[gi].itens[ii];
        if (!b || !item) return;
        var emoji = b.getAttribute('data-reacao');
        var voa = document.createElement('span'); voa.className = 'stview-reacao-voa'; voa.textContent = emoji;
        var r = b.getBoundingClientRect(); voa.style.left = (r.left + r.width / 2 - 24) + 'px'; voa.style.top = (r.top - 10) + 'px';
        document.body.appendChild(voa); setTimeout(function () { voa.remove(); }, 1000);
        respEl.blur();
        fetch('/stories/' + item.id_story + '/responder', {
          method: 'POST',
          headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ texto: emoji }),
        }).then(function (r2) { if (!r2.ok) throw new Error(); toast('Reação enviada.'); }).catch(function () { toast('Não foi possível reagir.'); });
      });

      // "👁 N · ❤ M" (no seu story) abre a lista de quem viu, coração ao lado de quem curtiu
      vistosEl.addEventListener('click', abrirVistos);

      // "@" no MEU story: marcar alguém mesmo depois de postar — com CARDZINHO de
      // confirmação antes de enviar (a pessoa recebe o card no Direct e pode repostar)
      view.querySelector('.stview-marcar').addEventListener('click', function () {
        var item = grupos[gi] && grupos[gi].itens[ii];
        if (!item || !(grupos[gi] && grupos[gi].eu)) return;
        pausar(true);
        abrirSeletorPessoa('Marcar pessoas no story', function (pessoas) {
          if (!pessoas.length) { pausar(false); return; }
          if (!mrcModal) {
            mrcModal = document.createElement('div');
            mrcModal.className = 'modal stview-fwd-modal';
            mrcModal.hidden = true;
            mrcModal.setAttribute('aria-hidden', 'true');
            mrcModal.innerHTML = '<div class="modal-card stdel-card">'
              + '<h3 class="mrc-titulo"></h3>'
              + '<p class="texto-suave">Quem for marcado recebe o story no Direct e pode repostar.</p>'
              + '<div class="modal-acoes">'
              + '<button type="button" class="btn btn-secundario btn-sm" data-fechar-modal>Cancelar</button>'
              + '<button type="button" class="btn btn-primario btn-sm mrc-ok">Marcar</button>'
              + '</div></div>';
            document.body.appendChild(mrcModal);
            mrcModal.addEventListener('click', function (ev) {
              if (ev.target.closest('[data-fechar-modal]') || ev.target === mrcModal) { pausar(false); return; }
              if (!ev.target.closest('.mrc-ok') || !mrcPessoa) return;
              var alvoP = mrcPessoa; mrcPessoa = null;
              mrcModal.setAttribute('hidden', '');
              mrcModal.setAttribute('aria-hidden', 'true');
              // marca todo mundo em sequência e conta os sucessos
              var oks = 0;
              var fila = alvoP.pessoas.slice();
              (function proximaMarca() {
                if (!fila.length) {
                  toast(oks ? 'Marcado! ' + oks + (oks === 1 ? ' pessoa recebeu' : ' pessoas receberam') + ' no Direct' : 'Não foi possível marcar.');
                  pausar(false);
                  return;
                }
                var p = fila.shift();
                fetch('/stories/' + alvoP.idStory + '/marcar', {
                  method: 'POST',
                  headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Content-Type': 'application/x-www-form-urlencoded' },
                  body: new URLSearchParams({ pessoa: p.id }),
                })
                  .then(function (r) { if (r.ok) oks++; })
                  .catch(function () {})
                  .finally(proximaMarca);
              })();
            });
          }
          mrcPessoa = { pessoas: pessoas, idStory: item.id_story };
          var nomes = pessoas.map(function (p) { return '@' + p.usuario; });
          var rot = nomes.length <= 3 ? nomes.join(', ') : nomes.slice(0, 3).join(', ') + ' e +' + (nomes.length - 3);
          mrcModal.querySelector('.mrc-titulo').textContent = 'Marcar ' + rot + ' neste story?';
          mrcModal.hidden = false;
          mrcModal.setAttribute('aria-hidden', 'false');
        }, function () { pausar(false); });
      });

      likeEl.addEventListener('click', function () {
        var item = grupos[gi] && grupos[gi].itens[ii];
        if (!item) return;
        item.curti = !item.curti; // otimista, como no Instagram
        likeEl.classList.toggle('ativo', !!item.curti);
        fetch('/stories/' + item.id_story + '/curtir', { method: 'POST', headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch' } })
          .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
          .then(function (d) { item.curti = !!d.curti; likeEl.classList.toggle('ativo', item.curti); })
          .catch(function () {});
      });

      fwdEl.addEventListener('click', abrirEncaminhar);
      somBtn.addEventListener('click', function () {
        if (!videoEl) return;
        videoEl.muted = !videoEl.muted;
        somBtn.innerHTML = videoEl.muted ? '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>' : '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
      });
      // Lixeira → cardzinho de confirmação (pausa o story enquanto decide)
      delBtn.addEventListener('click', function () {
        if (!(grupos[gi] && grupos[gi].itens[ii])) return;
        pausar(true);
        if (!delModal) {
          delModal = document.createElement('div');
          delModal.className = 'modal stview-fwd-modal';
          delModal.hidden = true;
          delModal.setAttribute('aria-hidden', 'true');
          delModal.innerHTML = '<div class="modal-card stdel-card">'
            + '<h3>Apagar este story?</h3>'
            + '<p class="texto-suave">Ele some para todo mundo agora.</p>'
            + '<div class="modal-acoes">'
            + '<button type="button" class="btn btn-secundario btn-sm" data-fechar-modal>Cancelar</button>'
            + '<button type="button" class="btn btn-sm stdel-confirma">Apagar</button>'
            + '</div></div>';
          document.body.appendChild(delModal);
          delModal.addEventListener('click', function (e) {
            if (e.target.closest('[data-fechar-modal]') || e.target === delModal) { pausar(false); return; }
            if (!e.target.closest('.stdel-confirma')) return;
            var item = grupos[gi] && grupos[gi].itens[ii];
            if (!item) return;
            var btnOk = e.target.closest('.stdel-confirma'); btnOk.disabled = true;
            var gD = grupos[gi];
            if (gD && gD.destaque) {
              fetch('/destaques/' + gD.destaque.id + '/stories/' + item.id_story + '/remover', { method: 'POST', headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Accept': 'application/json' } })
                .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
                .then(function (d) {
                  delModal.hidden = true; delModal.setAttribute('aria-hidden', 'true');
                  var pos = gD.itens.indexOf(item); if (pos >= 0) gD.itens.splice(pos, 1);
                  toast('Tirado do destaque');
                  if (d.vazio || !gD.itens.length) {
                    var bola = document.querySelector('[data-destaque="' + gD.destaque.id + '"]'); if (bola) bola.remove();
                    fecharView(); return;
                  }
                  if (ii >= gD.itens.length) ii = gD.itens.length - 1;
                  pausado = false; mostrar();
                })
                .catch(function () { toast('Não foi possível tirar do destaque.'); })
                .then(function () { btnOk.disabled = false; });
              return;
            }
            fetch('/stories/' + item.id_story + '/remover', { method: 'POST', headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch' } })
              .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
              .then(function () {
                delModal.hidden = true; delModal.setAttribute('aria-hidden', 'true');
                removerDaTela(item);
              })
              .catch(function () { toast('Não foi possível apagar.'); })
              .then(function () { btnOk.disabled = false; });
          });
        }
        var noDestaque = !!(grupos[gi] && grupos[gi].destaque);
        delModal.querySelector('h3').textContent = noDestaque ? 'Tirar do destaque?' : 'Apagar este story?';
        delModal.querySelector('p').textContent = noDestaque ? 'O story sai deste destaque. Se for o último, o destaque some do perfil.' : 'Ele some para todo mundo agora.';
        delModal.querySelector('.stdel-confirma').textContent = noDestaque ? 'Tirar' : 'Apagar';
        delModal.hidden = false;
        delModal.setAttribute('aria-hidden', 'false');
      });

      // Toque: soltar rápido = navega; segurar = pausa. Arrastar: a MÍDIA acompanha o
      // dedo (como virar página no Instagram) — pro lado troca de story, pra baixo fecha.
      ['prev', 'next'].forEach(function (lado) {
        var zona = view.querySelector('.stview-tap.' + lado);
        zona.addEventListener('pointerdown', function (e) {
          if (view.classList.contains('respondendo')) return; // digitando: toque só fecha o teclado
          try { zona.setPointerCapture(e.pointerId); } catch (x) {}
          pressT = Date.now(); swipeY = e.clientY; swipeX = e.clientX;
          vUltY = e.clientY; vUltT = performance.now(); vVel = 0;
          mediaBox.style.transition = 'none';
          if (quadroEl) quadroEl.style.transition = 'none';
          pausar(true);
        });
        zona.addEventListener('pointermove', function (e) {
          if (swipeX === null || view.classList.contains('respondendo')) return;
          var dx = e.clientX - swipeX, dy = e.clientY - swipeY;
          // define o eixo do gesto no primeiro movimento firme e mantém até soltar
          if (!gesto && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) gesto = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
          if (gesto === 'h') {
            // CUBO 3D girando com o dedo (efeito do Instagram): o vizinho já aparece na lateral
            var w = palcoEl.clientWidth || window.innerWidth;
            var dir = dx < 0 ? 1 : -1;
            if (cuboDir !== dir) prepararCubo(w, dir);
            var ang = Math.max(-88, Math.min(88, dx / w * 90));
            cuboEl.style.transform = 'translateZ(' + (-w / 2) + 'px) rotateY(' + ang + 'deg)';
          } else if (gesto === 'v') {
            // Puxar pra baixo: o QUADRO inteiro desce e encolhe, o fundo vai clareando
            // (como no Instagram). Velocidade do dedo decide o "flick".
            var agora = performance.now();
            if (agora - vUltT > 0) vVel = (e.clientY - vUltY) / (agora - vUltT);
            vUltY = e.clientY; vUltT = agora;
            var d = Math.max(0, dy);
            var esc = Math.max(0.8, 1 - d / 900);
            quadroEl.style.transform = 'translateY(' + d + 'px) scale(' + esc + ')';
            quadroEl.style.borderRadius = Math.min(28, d / 5) + 'px';
            view.style.backgroundColor = 'rgba(0,0,0,' + Math.max(0.15, 1 - d / 420) + ')';
          }
        });
        function soltarArrasto(e, cancelado) {
          if (swipeX === null) return;
          var segurou = Date.now() - pressT > 260;
          var dy = e ? e.clientY - swipeY : 0;
          var dx = e ? e.clientX - swipeX : 0;
          var eixo = gesto;
          swipeY = -1; swipeX = null;
          function encaixar() { // volta pro lugar com mola
            cuboEl.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)';
            cuboEl.style.transform = cuboW ? 'translateZ(' + (-cuboW / 2) + 'px) rotateY(0deg)' : '';
            setTimeout(limparCubo, 240);
          }
          function encaixarQuadro() { // solta sem fechar: volta com mola e o fundo escurece de novo
            quadroEl.style.transition = 'transform 0.38s cubic-bezier(0.34, 1.4, 0.64, 1), border-radius 0.3s';
            quadroEl.style.transform = ''; quadroEl.style.borderRadius = '';
            view.style.transition = 'background-color 0.3s';
            view.style.backgroundColor = '';
            setTimeout(function () { quadroEl.style.transition = ''; view.style.transition = ''; }, 400);
          }
          if (cancelado) { if (eixo === 'v') encaixarQuadro(); else encaixar(); pausar(false); return; }
          if (eixo === 'v') {
            // fecha se puxou bastante OU se foi um flick rápido pra baixo
            if (dy > 90 || (dy > 24 && vVel > 0.55)) { fecharView('arrasto'); return; }
            // pra cima (como no Instagram): no story dos outros abre a resposta; no meu, a atividade
            if (dy < -60 || (dy < -24 && vVel < -0.55)) {
              encaixarQuadro();
              var gAtual = grupos[gi];
              if (gAtual && gAtual.eu) { if (!vistosEl.hidden) vistosEl.click(); else pausar(false); }
              else if (respEl && !rodapeEl.hidden) { respEl.focus(); }
              else pausar(false);
              return;
            }
            encaixarQuadro(); pausar(false); return;
          }
          if (eixo === 'h') {
            var w = cuboW || palcoEl.clientWidth || window.innerWidth;
            if (Math.abs(dx) > Math.min(70, w * 0.18)) {
              // completa o giro do cubo e só então troca o story
              var dir = dx < 0 ? 1 : -1;
              var temViz = !!vizinhoDe(dir);
              cuboEl.style.transition = 'transform 0.22s ease-out';
              cuboEl.style.transform = 'translateZ(' + (-w / 2) + 'px) rotateY(' + (dir * -90) + 'deg)';
              setTimeout(function () {
                limparCubo();
                pausar(false);
                if (!temViz && dir > 0) { fecharView(); return; } // acabou tudo: fecha
                if (dir > 0) proximo(); else anterior();
              }, 225);
              return;
            }
            encaixar(); pausar(false); return;
          }
          // toque simples (sem gesto): navega
          limparCubo();
          pausar(false);
          if (!segurou && Math.abs(dx) < 8 && Math.abs(dy) < 8) (lado === 'prev' ? anterior() : proximo());
        }
        zona.addEventListener('pointerup', function (e) {
          if (view.classList.contains('respondendo')) { respEl.blur(); swipeY = -1; swipeX = null; return; }
          soltarArrasto(e, false);
        });
        zona.addEventListener('pointercancel', function () { soltarArrasto(null, true); });
      });
    }

    // Story apagado: sai da sequência na hora (sem recarregar). Era o último meu? O anel volta
    // a ser "adicionar story".
    function removerDaTela(item) {
      invalidarDados();
      var g = grupos[gi];
      if (!g) { fecharView(); return; }
      var pos = g.itens.indexOf(item);
      if (pos >= 0) g.itens.splice(pos, 1);
      toast('Story apagado');
      if (!g.itens.length) {
        grupos.splice(gi, 1);
        var anel = document.querySelector('.story-ring.eu-story');
        if (anel && g.eu) {
          anel.classList.remove('tem', 'visto'); anel.classList.add('sem');
          anel.removeAttribute('data-ver-stories'); anel.setAttribute('data-add-story', '');
        }
        fecharView();
        return;
      }
      if (ii >= g.itens.length) ii = g.itens.length - 1;
      pausado = false;
      mostrar();
    }

    function pausar(sim) {
      pausado = sim;
      if (view) view.classList.toggle('pausado', !!sim && !view.classList.contains('respondendo'));
      if (videoEl) { if (sim) videoEl.pause(); else videoEl.play().catch(function () {}); }
      else if (sim) { decorrido += performance.now() - t0; cancelAnimationFrame(raf); }
      else if (!view.classList.contains('carregando')) { t0 = performance.now(); raf = requestAnimationFrame(tick); }
    }

    function barrasHtml(n) {
      var h = '';
      for (var i = 0; i < n; i++) h += '<span class="stbar"><i></i></span>';
      barras.innerHTML = h;
    }
    function setBarra(idx, frac) {
      var el = barras.children[idx] && barras.children[idx].firstChild;
      if (el) el.style.width = (Math.max(0, Math.min(1, frac)) * 100) + '%';
    }

    function tick() {
      if (pausado) return;
      var frac = (decorrido + performance.now() - t0) / dur;
      setBarra(ii, frac);
      if (frac >= 1) { proximo(); return; }
      raf = requestAnimationFrame(tick);
    }

    function pararTempo() { cancelAnimationFrame(raf); if (videoEl) { try { videoEl.pause(); } catch (e) {} videoEl = null; } }

    function mostrar() {
      var g = grupos[gi];
      if (!g) { fecharView(); return; }
      var item = g.itens[ii];
      pararTempo();
      pausado = false; decorrido = 0;

      barrasHtml(g.itens.length);
      for (var i = 0; i < ii; i++) setBarra(i, 1);

      avEl.innerHTML = g.foto_perfil ? '<img src="' + escSt(g.foto_perfil) + '" alt="">' : escSt((g.nome || '?').trim().charAt(0).toUpperCase());
      nomeEl.textContent = g.destaque ? g.destaque.titulo : g.usuario; // destaque: o nome dele no lugar do @
      // Nome/foto do autor levam ao perfil dele (como no Instagram)
      view.querySelector('.stview-autor').setAttribute('href', '/u/' + encodeURIComponent(g.usuario));
      tempoEl.textContent = tempoRelJs(item.criado_em);
      delBtn.hidden = !g.eu;
      delBtn.title = g.destaque ? 'Tirar do destaque' : 'Apagar story'; delBtn.setAttribute('aria-label', delBtn.title);
      view.querySelector('.stview-marcar').hidden = !g.eu || !!g.destaque;
      view.querySelector('.stview-destacar').hidden = !g.eu || !!g.destaque;
      vistosEl.hidden = !g.eu;
      if (g.eu) {
        // "Atividade" com o ícone de pessoas, como no Instagram (detalhes na folha)
        vistosEl.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>'
          + '<span>Atividade</span>';
      }
      somBtn.hidden = !item.video;
      // Rodapé de interação (só nos stories dos outros): responder, curtir, encaminhar
      rodapeEl.hidden = !!g.eu;
      if (!g.eu) {
        respEl.placeholder = 'Responder a ' + g.usuario + '…';
        respEl.value = '';
        likeEl.classList.toggle('ativo', !!item.curti);
      }

      mediaBox.innerHTML = '';
      mediaBox.classList.remove('st-anim'); // a animação de entrada só roda quando a mídia está pronta
      mediaBox.style.transform = ''; mediaBox.style.opacity = ''; mediaBox.style.transition = '';
      var seq = ++mostrarSeq;
      view.classList.add('carregando');
      if (item.video) {
        videoEl = document.createElement('video');
        videoEl.src = item.video; videoEl.playsInline = true; videoEl.autoplay = true;
        videoEl.addEventListener('loadedmetadata', function () { dur = Math.max(1000, (videoEl.duration || 10) * 1000); });
        videoEl.addEventListener('playing', function () {
          if (seq !== mostrarSeq) return;
          view.classList.remove('carregando');
          mediaBox.classList.remove('st-anim'); void mediaBox.offsetWidth; mediaBox.classList.add('st-anim');
        });
        videoEl.addEventListener('timeupdate', function () { if (videoEl && videoEl.duration) setBarra(ii, videoEl.currentTime / videoEl.duration); });
        videoEl.addEventListener('ended', proximo);
        mediaBox.appendChild(videoEl);
        videoEl.muted = false;
        somBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';
        videoEl.play().catch(function () { // autoplay com som bloqueado: toca mudo e mostra o botão
          if (!videoEl) return;
          videoEl.muted = true; somBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
          videoEl.play().catch(function () {});
        });
      } else {
        var img = document.createElement('img');
        img.src = item.imagem; img.alt = '';
        mediaBox.appendChild(img);
        dur = 5000;
        // A barra SÓ começa quando a foto está decodificada (nada de contar no escuro)
        var iniciar = function () {
          if (seq !== mostrarSeq) return; // já navegou para outro story
          view.classList.remove('carregando');
          mediaBox.classList.remove('st-anim'); void mediaBox.offsetWidth; mediaBox.classList.add('st-anim');
          decorrido = 0; t0 = performance.now();
          raf = requestAnimationFrame(tick);
        };
        if (img.decode) img.decode().then(iniciar).catch(iniciar);
        else if (img.complete) iniciar();
        else { img.onload = iniciar; img.onerror = iniciar; }
      }
      // Sobreposições do editor: no vídeo desenha texto/figurinhas; na foto só as menções clicáveis
      var ovs = document.createElement('div'); ovs.className = 'stv-ovs'; mediaBox.appendChild(ovs);
      if (item.sobreposicoes && window.AnjoStoryEditor) {
        try { window.AnjoStoryEditor.renderEm(ovs, item.sobreposicoes, mediaBox.clientWidth || window.innerWidth, !item.video); } catch (x) {}
      }
      preCarregar(); // próximo story baixa em segundo plano (transição instantânea)
      atualizarVizinhos(); // prévias laterais do desktop

      if (!g.eu && !item.visto) {
        item.visto = true;
        fetch('/stories/' + item.id_story + '/visto', { method: 'POST', headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch' } }).catch(function () {});
      }
    }

    // Pré-carrega a próxima mídia (do mesmo grupo ou o 1º do grupo seguinte)
    var preVideo = null;
    function preCarregar() {
      var fila = [], g = grupos[gi];
      for (var a = gi, b = ii + 1; a < grupos.length && fila.length < 3; a++, b = 0) {
        var ga = grupos[a];
        for (; ga && b < ga.itens.length && fila.length < 3; b++) fila.push(ga.itens[b]);
      }
      var videoFeito = false;
      fila.forEach(function (it) {
        if (it.imagem) { var im = new Image(); im.decoding = 'async'; im.src = it.imagem; }
        else if (it.video && !videoFeito) {
          videoFeito = true;
          if (!preVideo) { preVideo = document.createElement('video'); preVideo.muted = true; preVideo.preload = 'auto'; preVideo.playsInline = true; }
          if (preVideo.getAttribute('src') !== it.video) preVideo.src = it.video;
        }
      });
      if (!g) return;
    }

    function proximo() {
      var g = grupos[gi];
      if (ii < g.itens.length - 1) { ii++; mostrar(); return; }
      if (gi < grupos.length - 1) { gi++; ii = 0; mostrar(); return; }
      fecharView();
    }
    function anterior() {
      if (ii > 0) { ii--; mostrar(); return; }
      if (gi > 0) { gi--; ii = grupos[gi].itens.length - 1; mostrar(); return; }
      mostrar(); // primeiro de todos: recomeça o atual
    }

    function atualizarAneis() {
      grupos.forEach(function (g) {
        if (g.destaque) return; // destaque não é story do dia: não mexe nos anéis
        var tudo = g.itens.every(function (it) { return it.visto || g.eu; });
        var anel = document.querySelector('[data-ver-stories="' + g.id_usuario + '"] .story-ring, .story-ring[data-ver-stories="' + g.id_usuario + '"]');
        if (anel && tudo && !g.eu) { anel.classList.remove('tem'); anel.classList.add('visto'); } // dourado apagado: postou e você já viu
        // anéis na lista do Direct e nas notas
        document.querySelectorAll('.conv-av[data-ver-stories="' + g.id_usuario + '"], .nota-av[data-ver-stories="' + g.id_usuario + '"]').forEach(function (av) {
          if (tudo && !g.eu) { av.classList.remove('st-tem'); av.classList.add('st-visto'); }
        });
      });
      reordenarFila();
    }

    // Fileira do mural, como no Instagram: story não visto na frente, depois quem
    // deixou uma nota hoje, depois os stories já vistos, depois quem não tem nada —
    // mantendo a ordem relativa (mais recente primeiro).
    function reordenarFila() {
      var fila = document.querySelector('.stories');
      if (!fila) return;
      var itens = Array.prototype.slice.call(fila.querySelectorAll('.story[data-usuario-id]'));
      if (itens.length < 2) return;
      function peso(el) {
        var anel = el.querySelector('.story-ring');
        var temNota = !!el.querySelector('.story-badge');
        if (anel && anel.classList.contains('tem')) return 0;
        if (temNota) return 1;
        if (anel && anel.classList.contains('visto')) return 2;
        return 3;
      }
      var ordenados = itens.map(function (el, i) { return { el: el, k: peso(el), i: i }; })
        .sort(function (a, b) { return a.k - b.k || a.i - b.i; });
      var mudou = ordenados.some(function (o, idx) { return o.el !== itens[idx]; });
      if (!mudou) return;
      var ref = itens[0];
      ordenados.forEach(function (o) { fila.insertBefore(o.el, ref); });
      // "ref" (primeiro original) já foi movido para o lugar certo pelo insertBefore em cadeia
    }
    window.__reordenarFilaStories = reordenarFila;

    var fechando = false;
    var fechandoPeloVoltar = false;
    window.addEventListener('popstate', function (e) {
      if (!view || view.hidden || (e.state && e.state.storyAberto)) return;
      fechandoPeloVoltar = true;
      fecharView();
    });
    // modo: 'arrasto' (puxou pra baixo: o quadro continua caindo e some) | outro (fade rápido)
    function fecharView(modo) {
      if (!view || view.hidden || fechando) return;
      fechando = true;
      pararTempo();
      if (cuboEl) limparCubo();
      var fim = function () {
        view.hidden = true;
        view.classList.remove('fechando', 'abrindo');
        if (quadroEl) { quadroEl.style.transition = ''; quadroEl.style.transform = ''; quadroEl.style.borderRadius = ''; quadroEl.style.opacity = ''; }
        view.style.transition = ''; view.style.backgroundColor = '';
        document.body.classList.remove('sem-scroll');
        fechando = false;
        atualizarAneis();
        if (!fechandoPeloVoltar && history.state && history.state.storyAberto) { try { history.back(); } catch (x) {} }
        fechandoPeloVoltar = false;
      };
      var reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduzir || !quadroEl) { fim(); return; }
      if (modo === 'arrasto') {
        // continua o movimento do dedo: cai, encolhe e apaga; o fundo some junto
        quadroEl.style.transition = 'transform 0.26s cubic-bezier(0.4, 0, 1, 1), opacity 0.22s ease-in, border-radius 0.2s';
        quadroEl.style.transform = 'translateY(110vh) scale(0.7)';
        quadroEl.style.opacity = '0';
        view.style.transition = 'background-color 0.26s';
        view.style.backgroundColor = 'rgba(0,0,0,0)';
        setTimeout(fim, 270);
      } else {
        view.classList.add('fechando');
        setTimeout(fim, 200);
      }
    }

    // Abre um grupo avulso (um destaque do perfil) no visualizador, do primeiro story.
    function abrirGrupoAvulso(grupo, origemEl) {
      montarView();
      if (fechando || !grupo || !grupo.itens || !grupo.itens.length) return;
      grupos = [grupo]; gi = 0; ii = 0;
      document.body.classList.add('sem-scroll');
      var ox = '50%', oy = '50%';
      if (origemEl && origemEl.getBoundingClientRect) {
        var r = origemEl.getBoundingClientRect();
        ox = Math.round(r.left + r.width / 2) + 'px'; oy = Math.round(r.top + r.height / 2) + 'px';
      }
      view.style.setProperty('--st-ox', ox); view.style.setProperty('--st-oy', oy);
      view.classList.remove('fechando');
      view.classList.add('abrindo');
      view.hidden = false;
      if (!(history.state && history.state.storyAberto)) { try { history.pushState({ storyAberto: 1 }, ''); } catch (x) {} }
      setTimeout(function () { view.classList.remove('abrindo'); }, 340);
      mostrar();
    }
    window.__abrirGrupoStory = abrirGrupoAvulso;
    window.__retomarStory = function () { if (view && !view.hidden) pausar(false); };

    // Abre o visualizador num usuário (idAlvo); com idStory, cai NAQUELE story exato.
    // origemEl: o avatar tocado — o visualizador "nasce" dali (zoom), como no Instagram.
    function abrirViewer(idAlvo, idStory, aoFalhar, origemEl) {
      montarView();
      if (fechando) return;
      carregarDados(false)
        .then(function (gs) {
          grupos = gs;
          gi = grupos.findIndex(function (g) { return g.id_usuario === idAlvo; });
          if (gi < 0) { gi = 0; if (!gs.length || (idStory && aoFalhar)) { aoFalhar ? aoFalhar() : null; return; } }
          var g = grupos[gi];
          if (!g) return;
          if (idStory) {
            ii = g.itens.findIndex(function (it) { return it.id_story === idStory; });
            if (ii < 0) { if (aoFalhar) { aoFalhar(); return; } ii = 0; }
          } else {
            // começa no primeiro não visto (como no Instagram); se viu todos, do início
            ii = g.itens.findIndex(function (it) { return !it.visto && !g.eu; });
            if (ii < 0) ii = 0;
          }
          document.body.classList.add('sem-scroll');
          // ponto de origem do zoom = centro do avatar tocado (ou centro da tela)
          var ox = '50%', oy = '50%';
          if (origemEl && origemEl.getBoundingClientRect) {
            var r = origemEl.getBoundingClientRect();
            ox = Math.round(r.left + r.width / 2) + 'px'; oy = Math.round(r.top + r.height / 2) + 'px';
          }
          view.style.setProperty('--st-ox', ox); view.style.setProperty('--st-oy', oy);
          view.classList.remove('fechando');
          view.classList.add('abrindo');
          view.hidden = false;
          if (!(history.state && history.state.storyAberto)) { try { history.pushState({ storyAberto: 1 }, ''); } catch (x) {} }
          setTimeout(function () { view.classList.remove('abrindo'); }, 340);
          mostrar();
        })
        .catch(function () { toast('Não foi possível abrir os stories.'); });
    }

    // Pré-carrega os stories no mural (abrir vira instantâneo) e ao encostar num avatar
    if (document.querySelector('.stories, .notas, .conv-av[data-ver-stories]')) {
      setTimeout(function () { carregarDados(true).catch(function () {}); }, 600);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) carregarDados(true).catch(function () {}); });
    }
    document.addEventListener('pointerdown', function (e) {
      if (e.target.closest('[data-ver-stories], [data-abrir-story]')) carregarDados(false).catch(function () {});
    }, { passive: true });

    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ver-stories]');
      if (b) {
        e.preventDefault(); // um <a> promovido a "tem story" abre o viewer, não navega
        abrirViewer(parseInt(b.getAttribute('data-ver-stories'), 10), null, null, b.querySelector('.story-ring, img') || b);
        return;
      }
      // Cartão de story na DM: abre o visualizador naquele story exato
      var c = e.target.closest('[data-abrir-story]');
      if (!c) return;
      abrirViewer(
        parseInt(c.getAttribute('data-abrir-story'), 10),
        parseInt(c.getAttribute('data-story-id'), 10) || null,
        function () { toast('Esse story não está mais disponível.'); }
      );
    });

    document.addEventListener('keydown', function (e) {
      if (!view || view.hidden) return;
      if (e.key === 'Escape') {
        // Esc com folha aberta (encaminhar/visualizações): o modal fecha (handler genérico) e o story volta
        if ((fwdModal && !fwdModal.hidden) || (vistosModal && !vistosModal.hidden) || (delModal && !delModal.hidden)) { pausar(false); return; }
        if (document.activeElement === respEl) { respEl.blur(); return; }
        fecharView();
      } else if (e.key === 'ArrowRight' && document.activeElement !== respEl) proximo();
      else if (e.key === 'ArrowLeft' && document.activeElement !== respEl) anterior();
    });
  })();

  /* ---------- Destaques do perfil (como no Instagram) ----------
     Tocar numa bolinha abre o destaque no visualizador de stories. No meu perfil: "Novo" cria
     escolhendo stories do arquivo; segurar a bolinha renomeia ou exclui. No meu story, o botão
     "Destaque" adiciona a um destaque existente ou cria um novo na hora. ---------- */
  (function () {
    var metaD = document.querySelector('meta[name="csrf-token"]');
    var CSRF_D = metaD ? metaD.getAttribute('content') : '';
    var HJ = { 'X-CSRF-Token': CSRF_D, 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'Content-Type': 'application/json' };
    function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
    function getJ(url) { return fetch(url, { headers: HJ }).then(function (r) { return r.ok ? r.json() : r.json().then(function (d) { throw d; }); }); }
    function postJ(url, corpo) { return fetch(url, { method: 'POST', headers: HJ, body: JSON.stringify(corpo || {}) }).then(function (r) { return r.json().then(function (d) { if (!r.ok || d.ok === false) throw d; return d; }); }); }
    var cache = {};

    // ----- abrir (tocar na bolinha) -----
    function abrir(id, el) {
      var p = cache[id] || getJ('/destaques/' + id);
      cache[id] = p;
      p.then(function (g) { if (window.__abrirGrupoStory) window.__abrirGrupoStory(g, el); })
        .catch(function () { delete cache[id]; toast('Não foi possível abrir o destaque.'); });
    }
    document.addEventListener('pointerdown', function (e) {
      var b = e.target.closest('[data-destaque]');
      if (b && !cache[b.getAttribute('data-destaque')]) cache[b.getAttribute('data-destaque')] = getJ('/destaques/' + b.getAttribute('data-destaque')).catch(function () { delete cache[b.getAttribute('data-destaque')]; return Promise.reject(); });
    }, { passive: true });

    // ----- folha genérica -----
    var folhaEl = null;
    function folha(titulo, corpoHtml, aoFechar) {
      if (!folhaEl) {
        folhaEl = document.createElement('div');
        folhaEl.className = 'modal sheet-share dest-folha';
        folhaEl.setAttribute('aria-hidden', 'true'); folhaEl.hidden = true;
        document.body.appendChild(folhaEl);
        new MutationObserver(function () { if (folhaEl.hidden && folhaEl.__aoFechar) { var f = folhaEl.__aoFechar; folhaEl.__aoFechar = null; f(); } })
          .observe(folhaEl, { attributes: true, attributeFilter: ['hidden'] });
      }
      folhaEl.__aoFechar = aoFechar || null;
      folhaEl.innerHTML = '<div class="modal-card share-card dest-card"><div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span>'
        + '<span class="sheet-titulo">' + esc(titulo) + '</span><button type="button" class="sheet-x" data-fechar-modal aria-label="Fechar">&times;</button></div>'
        + corpoHtml + '</div>';
      folhaEl.hidden = false; folhaEl.setAttribute('aria-hidden', 'false');
      return folhaEl;
    }
    function fecharFolha() { if (folhaEl) { folhaEl.hidden = true; folhaEl.setAttribute('aria-hidden', 'true'); } }

    // bolinha nova/atualizada na fileira do meu perfil (sem recarregar)
    function poeBolinha(d) {
      var fila = document.querySelector('[data-pf-destaques]');
      if (!fila || !document.querySelector('[data-destaque-novo]')) return;
      delete cache[d.id_destaque];
      var b = fila.querySelector('[data-destaque="' + d.id_destaque + '"]');
      if (!b) {
        b = document.createElement('button'); b.type = 'button'; b.className = 'pf-dest';
        b.setAttribute('data-destaque', d.id_destaque); b.setAttribute('data-dono', '1');
        fila.appendChild(b);
      }
      b.setAttribute('aria-label', 'Destaque ' + d.titulo);
      b.innerHTML = '<span class="pf-dest-av">' + (d.capa ? '<img src="' + esc(d.capa) + '" alt="" draggable="false">' : d.capa_video ? '<video src="' + esc(d.capa_video) + '#t=0.1" muted playsinline preload="metadata"></video>' : '') + '</span>'
        + '<span class="pf-dest-tit">' + esc(d.titulo) + '</span>';
    }

    // ----- "Novo" (meu perfil): nome + escolher stories do arquivo -----
    function grade(arquivo, marcados) {
      if (!arquivo.length) return '<p class="texto-suave dest-vazio">Você ainda não tem stories guardados. Publique um story e ele aparece aqui por 30 dias.</p>';
      return '<div class="dest-grade">' + arquivo.map(function (s) {
        var dia = new Date(s.criado_em);
        var rot = ('0' + dia.getDate()).slice(-2) + '/' + ('0' + (dia.getMonth() + 1)).slice(-2);
        return '<button type="button" class="dest-item' + (marcados && marcados.indexOf(s.id_story) >= 0 ? ' sel' : '') + '" data-dest-story="' + s.id_story + '">'
          + (s.imagem ? '<img src="' + esc(s.imagem) + '" alt="" loading="lazy">' : '<video src="' + esc(s.video) + '#t=0.1" muted playsinline preload="metadata"></video>')
          + '<span class="dest-dia">' + rot + '</span><span class="dest-check" aria-hidden="true"></span></button>';
      }).join('') + '</div>';
    }
    function novoDestaque(idInicial, aoFechar) {
      getJ('/destaques/painel').then(function (p) {
        var f = folha('Novo destaque', '<input type="text" class="grupo-input dest-nome" maxlength="30" placeholder="Nome do destaque" data-dest-nome autocomplete="off">'
          + '<div class="dest-sub">Escolha os stories</div>' + grade(p.arquivo, idInicial ? [idInicial] : [])
          + '<div class="share-rodape"><button type="button" class="btn btn-primario share-enviar" data-dest-criar disabled>Criar destaque</button></div>', aoFechar);
        var nome = f.querySelector('[data-dest-nome]'), btn = f.querySelector('[data-dest-criar]');
        function atualizar() { btn.disabled = !nome.value.trim() || !f.querySelector('.dest-item.sel'); }
        nome.addEventListener('input', atualizar);
        f.addEventListener('click', function (e) {
          var it = e.target.closest('[data-dest-story]');
          if (it) { it.classList.toggle('sel'); atualizar(); return; }
          if (!e.target.closest('[data-dest-criar]') || btn.disabled) return;
          btn.disabled = true; btn.textContent = 'Criando…';
          var ids = Array.prototype.map.call(f.querySelectorAll('.dest-item.sel'), function (x) { return x.getAttribute('data-dest-story'); });
          postJ('/destaques', { titulo: nome.value, stories: ids.join(',') })
            .then(function (d) { poeBolinha(d.destaque); fecharFolha(); toast('Destaque criado'); })
            .catch(function (d) { btn.disabled = false; btn.textContent = 'Criar destaque'; toast((d && d.erro) || 'Não foi possível criar.'); });
        });
        setTimeout(function () { try { nome.focus({ preventScroll: true }); } catch (x) {} }, 120);
      }).catch(function () { toast('Não foi possível abrir.'); if (aoFechar) aoFechar(); });
    }

    // ----- "Destaque" num story meu (visualizador): adicionar a um destaque ou criar -----
    document.addEventListener('story:destacar', function (e) {
      var idStory = e.detail && e.detail.id_story;
      var retomar = function () { if (window.__retomarStory) window.__retomarStory(); };
      getJ('/destaques/painel?story=' + idStory).then(function (p) {
        var bolas = p.destaques.map(function (d) {
          return '<button type="button" class="pf-dest' + (d.tem ? ' ja' : '') + '" data-dest-add="' + d.id_destaque + '"' + (d.tem ? ' disabled' : '') + '>'
            + '<span class="pf-dest-av">' + (d.capa ? '<img src="' + esc(d.capa) + '" alt="">' : '') + (d.tem ? '<span class="dest-ja" aria-hidden="true"></span>' : '') + '</span>'
            + '<span class="pf-dest-tit">' + esc(d.titulo) + '</span></button>';
        }).join('');
        var f = folha('Adicionar ao destaque', '<div class="pf-destaques dest-escolha">'
          + '<button type="button" class="pf-dest pf-dest-novo" data-dest-novo-aqui><span class="pf-dest-av"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></span><span class="pf-dest-tit">Novo</span></button>'
          + bolas + '</div>'
          + '<div class="dest-novo-aqui" data-dest-novo-campos hidden><input type="text" class="grupo-input" maxlength="30" placeholder="Nome do destaque" data-dest-nome-aqui autocomplete="off">'
          + '<button type="button" class="btn btn-primario btn-sm" data-dest-criar-aqui>Criar</button></div>', retomar);
        f.addEventListener('click', function (ev) {
          var add = ev.target.closest('[data-dest-add]');
          if (add && !add.disabled) {
            add.disabled = true;
            postJ('/destaques/' + add.getAttribute('data-dest-add') + '/stories', { id_story: idStory })
              .then(function () { fecharFolha(); toast('Adicionado ao destaque'); })
              .catch(function (d) { add.disabled = false; toast((d && d.erro) || 'Não foi possível adicionar.'); });
            return;
          }
          if (ev.target.closest('[data-dest-novo-aqui]')) {
            var campos = f.querySelector('[data-dest-novo-campos]'); campos.hidden = false;
            f.querySelector('[data-dest-nome-aqui]').focus();
            return;
          }
          if (ev.target.closest('[data-dest-criar-aqui]')) {
            var nm = f.querySelector('[data-dest-nome-aqui]').value;
            if (!nm.trim()) { f.querySelector('[data-dest-nome-aqui]').focus(); return; }
            postJ('/destaques', { titulo: nm, stories: String(idStory) })
              .then(function (d) { poeBolinha(d.destaque); fecharFolha(); toast('Destaque criado'); })
              .catch(function (d) { toast((d && d.erro) || 'Não foi possível criar.'); });
          }
        });
        f.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && ev.target.matches('[data-dest-nome-aqui]')) { ev.preventDefault(); f.querySelector('[data-dest-criar-aqui]').click(); } });
      }).catch(function () { toast('Não foi possível abrir.'); retomar(); });
    });

    // ----- segurar a minha bolinha: renomear ou excluir -----
    function gerenciar(b) {
      var id = b.getAttribute('data-destaque');
      var tit = (b.querySelector('.pf-dest-tit') || {}).textContent || '';
      var f = folha('Destaque', '<input type="text" class="grupo-input dest-nome" maxlength="30" value="' + esc(tit) + '" data-dest-renomear autocomplete="off">'
        + '<div class="comp-mais-lista dest-acoes">'
        + '<button type="button" class="comp-mais-op" data-dest-salvar-nome><span class="comp-mais-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></span><span class="comp-mais-txt"><strong>Salvar nome</strong><small>Aparece embaixo da bolinha</small></span></button>'
        + '<button type="button" class="comp-mais-op comp-mais-sair" data-dest-excluir><span class="comp-mais-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg></span><span class="comp-mais-txt"><strong>Excluir destaque</strong><small>Os stories continuam no seu arquivo</small></span></button>'
        + '</div>');
      f.addEventListener('click', function (e) {
        if (e.target.closest('[data-dest-salvar-nome]')) {
          var nm = f.querySelector('[data-dest-renomear]').value;
          postJ('/destaques/' + id + '/nome', { titulo: nm })
            .then(function (d) { var t = b.querySelector('.pf-dest-tit'); if (t) t.textContent = d.titulo; delete cache[id]; fecharFolha(); toast('Nome salvo'); })
            .catch(function (d) { toast((d && d.erro) || 'Não foi possível salvar.'); });
          return;
        }
        var ex = e.target.closest('[data-dest-excluir]');
        if (ex) {
          if (!ex.classList.contains('confirmando')) { ex.classList.add('confirmando'); ex.querySelector('strong').textContent = 'Toque de novo para excluir'; return; }
          postJ('/destaques/' + id + '/excluir')
            .then(function () { b.remove(); delete cache[id]; fecharFolha(); toast('Destaque excluído'); })
            .catch(function () { toast('Não foi possível excluir.'); });
        }
      });
    }
    var segurarT = 0, segurou = false;
    document.addEventListener('pointerdown', function (e) {
      var b = e.target.closest('[data-destaque][data-dono]');
      segurou = false; clearTimeout(segurarT);
      if (!b) return;
      segurarT = setTimeout(function () { segurou = true; try { if (navigator.vibrate) navigator.vibrate(15); } catch (x) {} gerenciar(b); }, 520);
    }, { passive: true });
    ['pointerup', 'pointercancel', 'pointermove'].forEach(function (ev) {
      document.addEventListener(ev, function (e) { if (ev !== 'pointermove' || Math.abs(e.movementX) + Math.abs(e.movementY) > 6) clearTimeout(segurarT); }, { passive: true });
    });
    document.addEventListener('contextmenu', function (e) { if (e.target.closest('[data-destaque][data-dono]')) { e.preventDefault(); } });

    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-destaque]');
      if (b) { e.preventDefault(); if (segurou) { segurou = false; return; } abrir(b.getAttribute('data-destaque'), b.querySelector('.pf-dest-av')); return; }
      if (e.target.closest('[data-destaque-novo]')) { e.preventDefault(); novoDestaque(null); }
    });
  })();

  /* ---------- Compositor do mural: Publicar só habilita com conteúdo + textarea cresce ---------- */
  (function () {
    var form = document.querySelector('.post-compositor');
    if (!form) return;
    var ta = form.querySelector('[data-texto]');
    var btn = form.querySelector('button[type="submit"]');
    if (!ta || !btn) return;
    var builder = form.querySelector('[data-enquete-builder]');
    function opcoesPreenchidas() {
      if (!builder || builder.hidden) return 0;
      return Array.prototype.filter.call(builder.querySelectorAll('input[name="enquete_opcao[]"]'), function (i) { return i.value.trim(); }).length;
    }
    function temConteudo() {
      var temMidia = ['[data-foto]', '[data-video]'].some(function (s) {
        var i = form.querySelector(s);
        return i && i.files && i.files.length;
      });
      // Enquete aberta: precisa da pergunta e de pelo menos 2 opções (a legenda é opcional)
      if (builder && !builder.hidden) {
        var perg = builder.querySelector('[data-enq-pergunta]');
        return !!(perg && perg.value.trim()) && opcoesPreenchidas() >= 2;
      }
      return !!(ta.value.trim() || temMidia);
    }
    function atualizar() { btn.disabled = !temConteudo(); }
    form.addEventListener('input', atualizar);
    form.addEventListener('change', atualizar);
    ta.addEventListener('input', function () { // cresce com o texto, sem barra de rolagem
      ta.style.height = 'auto';
      ta.style.height = Math.min(220, ta.scrollHeight) + 'px';
    });
    atualizar();

    // Colaboradores (post em dupla/trio, "fulano e +N"): pode escolher vários
    var btnColab = document.querySelector('[data-colab-btn]');
    var colabId = form.querySelector('[data-colab-id]');
    var colabChips = form.querySelector('[data-colab-chip]');
    if (btnColab && colabId && colabChips) {
      var colabs = [];
      var renderColabs = function () {
        colabId.value = colabs.map(function (c) { return c.id; }).join(',');
        if (!colabs.length) { colabChips.hidden = true; colabChips.innerHTML = ''; return; }
        colabChips.hidden = false;
        colabChips.innerHTML = '<svg class="colab-ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg> com ' + colabs.map(function (c) {
          return '<span class="colab-chip"><strong>@' + c.usuario + '</strong>'
            + '<button type="button" class="colab-tirar" data-tirar="' + c.id + '" aria-label="Remover colaborador">&times;</button></span>';
        }).join(' ');
      };
      btnColab.addEventListener('click', function () {
        abrirSeletorPessoa('Adicionar colaboradores', function (pessoas) {
          pessoas.forEach(function (p) {
            if (colabs.some(function (c) { return c.id === p.id; })) return;
            colabs.push({ id: p.id, usuario: p.usuario });
          });
          renderColabs();
        });
      });
      colabChips.addEventListener('click', function (e) {
        var b = e.target.closest('[data-tirar]');
        if (!b) return;
        colabs = colabs.filter(function (c) { return c.id !== b.getAttribute('data-tirar'); });
        renderColabs();
      });
      form.addEventListener('compositor:reset', function () { colabs = []; renderColabs(); });
    }

    // Enquete (como no WhatsApp): pergunta própria + opções numeradas (Enter pula pra
    // próxima), interruptor de várias respostas e PRÉVIA ao vivo de como vai ficar.
    var btnEnq = document.querySelector('[data-enquete-btn]');
    if (btnEnq && builder) {
      var lista = builder.querySelector('[data-enq-opcoes]');
      var btnAdd = builder.querySelector('[data-enq-add]');
      var perguntaEl = builder.querySelector('[data-enq-pergunta]');
      var multiplaEl = builder.querySelector('[data-enq-multipla]');
      var contEl = builder.querySelector('[data-enq-cont]');
      var previaEl = builder.querySelector('[data-enq-previa]');
      var MAX_OPCOES = 10;
      var placeholderOriginal = ta.getAttribute('placeholder');
      function novaOpcao(foco) {
        var n = lista.children.length;
        if (n >= MAX_OPCOES) return null;
        var linha = document.createElement('div');
        linha.className = 'enq-b-linha';
        linha.innerHTML = '<span class="enq-b-num">' + (n + 1) + '</span>'
          + '<input type="text" name="enquete_opcao[]" maxlength="100" placeholder="Opção ' + (n + 1) + '" autocomplete="off">'
          + '<button type="button" class="enq-b-tirar" data-enq-tirar aria-label="Remover opção" title="Remover">&times;</button>';
        lista.appendChild(linha);
        renumerar();
        if (foco) linha.querySelector('input').focus();
        return linha;
      }
      function renumerar() {
        Array.prototype.forEach.call(lista.children, function (l, idx) {
          l.querySelector('.enq-b-num').textContent = idx + 1;
          l.querySelector('input').placeholder = 'Opção ' + (idx + 1);
        });
        btnAdd.hidden = lista.children.length >= MAX_OPCOES;
        if (contEl) contEl.textContent = lista.children.length + '/' + MAX_OPCOES;
      }
      // Prévia: usa o mesmo desenho do card (opções sem votos ainda)
      function renderPrevia() {
        if (!previaEl || !window.__htmlEnquete) return;
        var opcoes = Array.prototype.map.call(lista.querySelectorAll('input'), function (i, idx) {
          return { id_opcao: idx, texto: i.value.trim() || ('Opção ' + (idx + 1)), vazia: !i.value.trim(), votos: 0, votei: false, votantes: [], pct: 0 };
        });
        previaEl.innerHTML = window.__htmlEnquete({
          pergunta: perguntaEl.value.trim() || 'Sua pergunta aparece aqui', multipla: !!(multiplaEl && multiplaEl.checked), opcoes: opcoes, total: 0,
        }, { previa: true });
      }
      function abrirEnquete() {
        builder.hidden = false; btnEnq.classList.add('ativo');
        if (!lista.children.length) { novaOpcao(false); novaOpcao(false); }
        ta.setAttribute('placeholder', 'Legenda (opcional)');
        renderPrevia();
        perguntaEl.focus();
        atualizar();
      }
      function fecharEnquete() {
        builder.hidden = true; btnEnq.classList.remove('ativo');
        lista.innerHTML = ''; perguntaEl.value = '';
        if (multiplaEl) multiplaEl.checked = false;
        ta.setAttribute('placeholder', placeholderOriginal);
        atualizar();
      }
      btnEnq.addEventListener('click', function () { if (builder.hidden) abrirEnquete(); else fecharEnquete(); });
      builder.querySelector('[data-enquete-fechar]').addEventListener('click', fecharEnquete);
      form.addEventListener('compositor:reset', function () { if (!builder.hidden) fecharEnquete(); });
      btnAdd.addEventListener('click', function () { novaOpcao(true); renderPrevia(); atualizar(); });
      builder.addEventListener('input', renderPrevia);
      builder.addEventListener('change', renderPrevia);
      lista.addEventListener('click', function (e) {
        var b = e.target.closest('[data-enq-tirar]'); if (!b) return;
        if (lista.children.length <= 2) { b.parentNode.querySelector('input').value = ''; renderPrevia(); atualizar(); return; }
        b.parentNode.remove(); renumerar(); renderPrevia(); atualizar();
      });
      perguntaEl.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var primeiro = lista.querySelector('input'); if (primeiro) primeiro.focus();
      });
      lista.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var inputs = lista.querySelectorAll('input');
        var idx = Array.prototype.indexOf.call(inputs, e.target);
        if (idx < inputs.length - 1) inputs[idx + 1].focus();
        else if (e.target.value.trim()) novaOpcao(true);
      });
    }
  })();

  /* ---------- Publicar sem recarregar: envia por XHR (com progresso no botão), o post
     novo desliza pro topo do mural e o compositor se limpa sozinho ---------- */
  (function () {
    var form = document.querySelector('.post-compositor');
    var feed = document.querySelector('.feed');
    if (!form || !feed) return;
    var btn = form.querySelector('button[type="submit"]');
    var ta = form.querySelector('[data-texto]');
    var rotulo = btn ? btn.textContent : 'Publicar';
    var enviando = false;

    function setProgresso(p) {
      if (!btn) return;
      btn.style.setProperty('--prog', Math.round(p * 100) + '%');
      btn.innerHTML = '<span>' + (p >= 1 ? 'Publicando…' : 'Enviando ' + Math.round(p * 100) + '%') + '</span>';
    }
    function terminar() {
      enviando = false;
      form.classList.remove('enviando');
      if (btn) { btn.classList.remove('enviando'); btn.style.removeProperty('--prog'); btn.textContent = rotulo; btn.disabled = false; }
    }
    function limparCompositor() {
      form.reset();
      if (ta) { ta.value = ''; ta.style.height = ''; }
      var prev = form.querySelector('[data-preview]'); if (prev) { prev.innerHTML = ''; prev.hidden = true; }
      form.dispatchEvent(new CustomEvent('compositor:reset'));
      form.dispatchEvent(new Event('input', { bubbles: true })); // reavalia o botão Publicar
    }

    form.addEventListener('submit', function (e) {
      if (enviando) { e.preventDefault(); return; }
      if (!window.XMLHttpRequest || !window.FormData) return; // deixa o envio normal acontecer
      e.preventDefault();
      enviando = true;
      form.classList.add('enviando');
      if (btn) { btn.classList.add('enviando'); btn.disabled = true; }
      setProgresso(0);

      var xhr = new XMLHttpRequest();
      xhr.open('POST', form.getAttribute('action') || '/feed');
      xhr.setRequestHeader('X-Requested-With', 'fetch');
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.upload.addEventListener('progress', function (ev) { if (ev.lengthComputable) setProgresso(ev.loaded / ev.total); });
      xhr.addEventListener('load', function () {
        var d = null;
        try { d = JSON.parse(xhr.responseText); } catch (x) {}
        if (!d || !d.ok) {
          terminar();
          toast((d && d.erro) || 'Não foi possível publicar.');
          return;
        }
        // Entra no topo do mural, animado
        var vazio = feed.querySelector('.card-centro'); if (vazio) vazio.remove();
        var tmp = document.createElement('div'); tmp.innerHTML = d.html.trim();
        var card = tmp.firstElementChild;
        if (card) {
          card.classList.add('novo');
          feed.insertBefore(card, feed.firstChild);
          document.dispatchEvent(new CustomEvent('feed:novo', { detail: d.id_post }));
          setTimeout(function () { card.classList.remove('novo'); }, 2200);
        }
        limparCompositor();
        form.classList.add('publicado');
        setTimeout(function () { form.classList.remove('publicado'); }, 600);
        terminar();
        toast(d.msg || 'Publicado.');
        // No celular, garante que o post novo apareça na tela
        if (card && window.matchMedia('(max-width: 899px)').matches) {
          setTimeout(function () { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80);
        }
      });
      xhr.addEventListener('error', function () { terminar(); toast('Falha de conexão ao publicar.'); });
      xhr.addEventListener('abort', terminar);
      xhr.send(new FormData(form));
    });
  })();

  /* ---------- Enquetes: votar sem recarregar (toggle; resposta única troca o voto),
     barras animadas, tag "votou em X" nos meus comentários e folha "Ver votos" ---------- */
  (function () {
    var metaCsrf = document.querySelector('meta[name="csrf-token"]');
    var CSRF = metaCsrf ? metaCsrf.getAttribute('content') : '';
    function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
    function inicial(n) { return (String(n || '?').trim().charAt(0) || '?').toUpperCase(); }

    // opts.souAutor → lápis para editar a pergunta; opts.previa → sem rodapé de votos
    function htmlEnquete(e, opts) {
      opts = opts || {};
      var h = '';
      if (e.pergunta) {
        h += '<div class="enq-titulo"><span class="enq-icone" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></span><h4 class="enq-pergunta" data-enq-pergunta-txt>' + esc(e.pergunta) + '</h4>'
          + (opts.souAutor ? '<button type="button" class="enq-editar" data-enq-editar title="Editar pergunta" aria-label="Editar pergunta"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>' : '')
          + '</div>';
      }
      h += '<div class="enq-cab">' + (e.multipla ? 'Escolha uma ou mais opções' : 'Escolha uma opção') + '</div>';
      e.opcoes.forEach(function (o) {
        var avs = (o.votantes || []).slice(0, 3).map(function (v) {
          return v.foto ? '<img src="' + esc(v.foto) + '" alt="">' : '<span>' + esc(inicial(v.nome)) + '</span>';
        }).join('');
        h += '<button type="button" class="enq-opcao' + (o.votei ? ' votei' : '') + (e.multipla ? ' multipla' : '') + '" data-opcao="' + o.id_opcao + '" style="--p:' + o.pct + '%" aria-pressed="' + !!o.votei + '">'
          + '<span class="enq-barra"></span>'
          + '<span class="enq-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>'
          + '<span class="enq-txt' + (o.vazia ? ' vazia' : '') + '">' + esc(o.texto) + '</span>'
          + (avs ? '<span class="enq-avs">' + avs + '</span>' : '')
          + '<span class="enq-n">' + o.votos + '</span></button>';
      });
      if (!opts.previa) h += '<div class="enq-rodape"><span class="enq-total">' + (e.total === 1 ? '1 voto' : e.total + ' votos') + '</span><button type="button" data-enq-votos>Ver votos</button></div>';
      else h += '<div class="enq-rodape"><span class="enq-total">0 votos</span><span class="enq-total">é assim que vai aparecer</span></div>';
      return h;
    }
    window.__htmlEnquete = htmlEnquete;
    function souAutorDe(box) { return box.getAttribute('data-autor') && box.getAttribute('data-autor') === box.getAttribute('data-me'); }

    // Autor edita a pergunta no próprio card: clica no lápis, digita, Enter salva / Esc cancela
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-enq-editar]');
      if (!b) return;
      var titulo = b.closest('.enq-titulo');
      var box = b.closest('.enquete');
      var h4 = titulo.querySelector('[data-enq-pergunta-txt]');
      if (!h4 || titulo.querySelector('.enq-pergunta-edit')) return;
      var atual = h4.textContent;
      var inp = document.createElement('input');
      inp.type = 'text'; inp.className = 'enq-pergunta-edit'; inp.maxLength = 200; inp.value = atual;
      h4.replaceWith(inp); b.hidden = true;
      inp.focus(); inp.select();
      var fechou = false;
      function restaurar(texto) {
        if (fechou) return; fechou = true;
        h4.textContent = texto; inp.replaceWith(h4); b.hidden = false;
      }
      function salvar() {
        var novo = inp.value.trim();
        if (!novo || novo === atual) { restaurar(atual); return; }
        fetch('/feed/' + box.getAttribute('data-enquete') + '/enquete/pergunta', {
          method: 'POST',
          headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ pergunta: novo }),
        })
          .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
          .then(function (d) { restaurar(d.pergunta); toast('Pergunta atualizada'); })
          .catch(function () { restaurar(atual); toast('Não foi possível salvar.'); });
      }
      inp.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); salvar(); }
        else if (ev.key === 'Escape') { ev.preventDefault(); restaurar(atual); }
      });
      inp.addEventListener('blur', function () { setTimeout(function () { if (!fechou) salvar(); }, 120); });
    });

    // Atualiza a tag "votou em" nos MEUS comentários daquele post
    function atualizarTags(art, me, votou) {
      if (!art || !me) return;
      art.querySelectorAll('.tw-coment[data-uid="' + me + '"]').forEach(function (c) {
        var tag = c.querySelector('[data-voto-tag]');
        if (votou) {
          if (!tag) {
            tag = document.createElement('span'); tag.className = 'tw-coment-voto'; tag.setAttribute('data-voto-tag', '');
            var nome = c.querySelector('.tw-coment-nome'); if (nome) nome.insertAdjacentElement('afterend', tag);
          }
          tag.textContent = 'votou em ' + votou; tag.title = 'Votou em: ' + votou;
        } else if (tag) tag.remove();
      });
    }

    document.addEventListener('click', function (e) {
      var op = e.target.closest('.enq-opcao');
      if (op) {
        var box = op.closest('.enquete');
        if (!box || box.classList.contains('enviando')) return;
        var idPost = box.getAttribute('data-enquete');
        box.classList.add('enviando');
        fetch('/feed/' + idPost + '/votar', {
          method: 'POST',
          headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ id_opcao: op.getAttribute('data-opcao') }),
        })
          .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
          .then(function (d) {
            if (!d || !d.ok) return Promise.reject();
            box.innerHTML = htmlEnquete(d.enquete, { souAutor: souAutorDe(box) });
            atualizarTags(box.closest('.tw-post'), d.me, d.votou);
          })
          .catch(function () { toast('Não foi possível votar.'); })
          .finally(function () { box.classList.remove('enviando'); });
        return;
      }
      var ver = e.target.closest('[data-enq-votos]');
      if (ver) {
        var caixa = ver.closest('.enquete');
        fetch('/feed/' + caixa.getAttribute('data-enquete') + '/enquete', { headers: { 'X-Requested-With': 'fetch' } })
          .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
          .then(function (d) { abrirVotos(d.enquete); })
          .catch(function () { toast('Não foi possível carregar os votos.'); });
      }
    });

    var modal = null;
    function abrirVotos(e) {
      if (!modal) {
        modal = document.createElement('div');
        modal.className = 'modal sheet-share'; modal.id = 'modal-votos'; modal.setAttribute('aria-hidden', 'true');
        modal.innerHTML = '<div class="modal-card share-card"><div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span>'
          + '<span class="sheet-titulo">Votos</span><button type="button" class="sheet-x" data-fechar-modal aria-label="Fechar">&times;</button></div>'
          + '<div class="votos-lista"></div></div>';
        document.body.appendChild(modal);
      }
      var lista = modal.querySelector('.votos-lista');
      lista.innerHTML = e.opcoes.map(function (o) {
        var pessoas = (o.votantes || []).map(function (v) {
          var av = v.foto ? '<img src="' + esc(v.foto) + '" alt="">' : esc(inicial(v.nome));
          return '<a class="share-item" href="/u/' + encodeURIComponent(v.usuario) + '"><span class="share-av">' + av + '</span>'
            + '<span class="share-txt"><span class="share-nome">' + esc(v.nome) + '</span><span class="share-user">@' + esc(v.usuario) + '</span></span></a>';
        }).join('');
        return '<div><div class="votos-op"><span>' + esc(o.texto) + '</span><small>' + o.votos + ' · ' + o.pct + '%</small></div>'
          + (pessoas || '<div class="votos-vazio">Ninguém ainda.</div>') + '</div>';
      }).join('');
      modal.hidden = false; modal.setAttribute('aria-hidden', 'false');
    }
  })();

  /* ---------- Feed ao vivo (SSE + reserva de 25s) + rolagem infinita + puxar para atualizar ----------
     Post novo de alguém: se você está no topo, entra sozinho (animado); se já rolou,
     vira a pílula "novas publicações" que insere no topo SEM recarregar. Anéis de story
     atualizam junto. Rolagem infinita: a próxima página entra quando o fim aparece. ---------- */
  (function () {
    var stories = document.querySelector('.stories');
    var feed = document.querySelector('.feed');
    if (!stories || !feed) return; // só na página do mural
    var sentinela = document.querySelector('[data-feed-mais]');
    // Aba da cidade: os posts novos, a contagem e a próxima página vêm só daquela filial
    var fQ = feed.getAttribute('data-feed-filial') ? '&f=' + encodeURIComponent(feed.getAttribute('data-feed-filial')) : '';
    // Quem rola: no modo app (PWA) é o .conteudo; no navegador comum é a página.
    function rolador() {
      var c = document.querySelector('.conteudo');
      if (c && c.scrollHeight > c.clientHeight) {
        var ov = getComputedStyle(c).overflowY;
        if (ov === 'auto' || ov === 'scroll') return c;
      }
      return null;
    }
    function topoAtual() { var r = rolador(); return r ? r.scrollTop : (window.scrollY || document.documentElement.scrollTop || 0); }
    function irAoTopo(suave) {
      var r = rolador() || window;
      try { r.scrollTo({ top: 0, behavior: suave ? 'smooth' : 'auto' }); } catch (e) { if (r === window) window.scrollTo(0, 0); else r.scrollTop = 0; }
    }
    var maiorId = 0;
    document.querySelectorAll('.tw-post[data-id]').forEach(function (p) {
      maiorId = Math.max(maiorId, parseInt(p.getAttribute('data-id'), 10) || 0);
    });
    // Post publicado por mim sem recarregar: não é "novidade" a avisar
    document.addEventListener('feed:novo', function (e) { maiorId = Math.max(maiorId, e.detail | 0); });
    var aviso = null, buscando = false, pendentes = 0;

    function inserirHtml(html) {
      var tmp = document.createElement('div'); tmp.innerHTML = String(html || '').trim();
      var cards = Array.prototype.slice.call(tmp.children).reverse(); // o mais antigo entra primeiro: o mais novo fica no topo
      var vazio = feed.querySelector('.card-centro'); if (vazio) vazio.remove();
      var n = 0;
      cards.forEach(function (card) {
        var id = card.getAttribute('data-id');
        if (id && feed.querySelector('.tw-post[data-id="' + id + '"]')) return;
        card.classList.add('novo');
        feed.insertBefore(card, feed.firstChild);
        setTimeout(function () { card.classList.remove('novo'); }, 2200);
        n++;
      });
      return n;
    }
    function esconderAviso() { if (aviso) aviso.hidden = true; pendentes = 0; }
    function mostrarAviso(n) {
      if (!aviso) {
        aviso = document.createElement('button');
        aviso.type = 'button';
        aviso.className = 'feed-novas';
        aviso.addEventListener('click', function () { puxarNovos(true); });
        document.body.appendChild(aviso);
      }
      pendentes = n;
      aviso.textContent = '↑ ' + (n === 1 ? '1 nova publicação' : n + ' novas publicações');
      aviso.hidden = false;
    }
    // Busca os posts novos e põe no topo. forcar = clique na pílula (sempre insere e sobe)
    function puxarNovos(forcar) {
      if (buscando) return Promise.resolve();
      buscando = true;
      return fetch('/feed/novos?depois=' + maiorId + fQ, { headers: { 'Accept': 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (d) {
          if (!d.ids || !d.ids.length) { esconderAviso(); return; }
          var noTopo = topoAtual() < 260;
          if (forcar || noTopo) {
            inserirHtml(d.html);
            maiorId = Math.max(maiorId, d.maiorId | 0);
            esconderAviso();
            if (forcar) irAoTopo(true);
          } else {
            mostrarAviso(d.ids.length);
          }
        })
        .catch(function () {})
        .finally(function () { buscando = false; });
    }

    function aplicarAneis(d) {
      try {
        var mapa = {};
        (d.aneis || []).forEach(function (a) { mapa[a.id_usuario] = a; });
        var meu = document.querySelector('.story-ring.eu-story');
        if (meu && d.euTenho) {
          meu.classList.remove('sem'); meu.classList.add('tem');
          var meuId = meu.getAttribute('data-meu-id');
          if (meuId && meu.hasAttribute('data-add-story')) {
            meu.setAttribute('data-ver-stories', meuId);
            meu.removeAttribute('data-add-story');
          }
        }
        document.querySelectorAll('.stories .story[data-usuario-id]').forEach(function (el) {
          var id = parseInt(el.getAttribute('data-usuario-id'), 10);
          var anel = el.querySelector('.story-ring');
          if (!id || !anel || !mapa[id]) return;
          anel.classList.remove('sem');
          anel.classList.toggle('tem', !mapa[id].tudoVisto);
          anel.classList.toggle('visto', !!mapa[id].tudoVisto);
          if (!el.hasAttribute('data-ver-stories')) el.setAttribute('data-ver-stories', id);
        });
        if (window.__reordenarFilaStories) window.__reordenarFilaStories();
      } catch (e) {}
    }

    function checar() {
      if (document.hidden) return;
      fetch('/feed/novidades?depois=' + maiorId + fQ, { headers: { 'Accept': 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (d) {
          aplicarAneis(d);
          if (d.novosPosts > 0) puxarNovos(false);
        })
        .catch(function () {});
    }
    window.setInterval(checar, 25000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) checar(); });
    // Tempo real: alguém publicou → busca na hora (um pequeno atraso para o banco gravar as fotos)
    document.addEventListener('sse:post-novo', function () { setTimeout(function () { puxarNovos(false); }, 400); });

    /* ---- Rolagem infinita ---- */
    if (sentinela && 'IntersectionObserver' in window) {
      var carregando = false;
      function carregarMais() {
        if (carregando || sentinela.hasAttribute('data-fim')) return;
        var ultimo = parseInt(sentinela.getAttribute('data-ultimo'), 10) || 0;
        if (!ultimo) { sentinela.setAttribute('data-fim', '1'); return; }
        carregando = true;
        sentinela.classList.add('carregando');
        fetch('/feed/mais?antes=' + ultimo + fQ, { headers: { 'Accept': 'application/json' } })
          .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
          .then(function (d) {
            var tmp = document.createElement('div'); tmp.innerHTML = String(d.html || '').trim();
            Array.prototype.slice.call(tmp.children).forEach(function (card) {
              var id = card.getAttribute('data-id');
              if (id && feed.querySelector('.tw-post[data-id="' + id + '"]')) return;
              feed.appendChild(card);
            });
            sentinela.setAttribute('data-ultimo', d.ultimoId || ultimo);
            if (!d.temMais) sentinela.setAttribute('data-fim', '1');
          })
          .catch(function () {})
          .finally(function () { carregando = false; sentinela.classList.remove('carregando'); if (!sentinela.hasAttribute('data-fim') && estaVisivel(sentinela)) carregarMais(); });
      }
      function estaVisivel(el) { var r = el.getBoundingClientRect(); return r.top < window.innerHeight + 200; }
      new IntersectionObserver(function (entries) {
        if (entries.some(function (en) { return en.isIntersecting; })) carregarMais();
      }, { rootMargin: '600px 0px' }).observe(sentinela);
    }

    /* ---- Puxar para atualizar (toque) e toque na casinha ----
       Só começa com o feed no topo de verdade (scrollTop 0 de quem rola) e a partir de um
       dedo parado: rolar o feed nunca mostra o indicador. Casinha/logo com o feed rolado:
       sobe ao topo; já no topo: atualiza — igual ao Instagram. ---- */
    var ptr = document.querySelector('[data-ptr]');
    var LIMITE = 72, atualizando = false;
    function atualizarFeed() {
      if (atualizando) return Promise.resolve();
      atualizando = true;
      if (ptr) { ptr.classList.add('girando', 'pronto'); ptr.style.opacity = '1'; ptr.style.transform = 'translateY(' + LIMITE + 'px)'; }
      try { if (navigator.vibrate) navigator.vibrate(12); } catch (x) {}
      var t0 = Date.now();
      return Promise.all([
        puxarNovos(true),
        fetch('/feed/novidades?depois=' + maiorId + fQ, { headers: { 'Accept': 'application/json' } }).then(function (r) { return r.json(); }).then(aplicarAneis).catch(function () {}),
      ]).finally(function () {
        // o giro fica visível pelo menos meio segundo, senão parece que nada aconteceu
        setTimeout(function () {
          if (ptr) { ptr.classList.remove('girando', 'pronto'); ptr.style.transform = ''; ptr.style.opacity = ''; }
          atualizando = false;
        }, Math.max(250, 600 - (Date.now() - t0)));
      });
    }
    window.__atualizarFeed = atualizarFeed;

    if (ptr && window.matchMedia('(pointer: coarse)').matches) {
      var y0 = -1, puxando = false, dist = 0;
      function travado() { return document.body.classList.contains('sem-scroll') || document.body.classList.contains('travado'); }
      document.addEventListener('touchstart', function (e) {
        y0 = -1;
        if (atualizando || travado() || e.touches.length !== 1 || topoAtual() > 0) return;
        y0 = e.touches[0].clientY; dist = 0; puxando = false;
      }, { passive: true });
      document.addEventListener('touchmove', function (e) {
        if (y0 < 0) return;
        if (topoAtual() > 0) { // o feed rolou: não é um puxão, é rolagem
          y0 = -1;
          if (puxando) { puxando = false; ptr.style.transform = ''; ptr.style.opacity = ''; ptr.classList.remove('pronto'); }
          return;
        }
        dist = e.touches[0].clientY - y0;
        if (dist > 14) {
          puxando = true;
          var d = Math.min(LIMITE * 1.4, (dist - 14) * 0.55);
          ptr.style.transform = 'translateY(' + d + 'px)';
          ptr.style.opacity = String(Math.min(1, d / LIMITE));
          ptr.classList.toggle('pronto', d >= LIMITE);
        }
      }, { passive: true });
      function soltar() {
        if (!puxando) { y0 = -1; return; }
        var pronto = ptr.classList.contains('pronto');
        puxando = false; y0 = -1;
        if (!pronto) { ptr.style.transform = ''; ptr.style.opacity = ''; ptr.classList.remove('pronto'); return; }
        atualizarFeed();
      }
      document.addEventListener('touchend', soltar, { passive: true });
      document.addEventListener('touchcancel', soltar, { passive: true });
    }

    // Casinha (barra inferior), logo (topo do celular) e "Início" (menu lateral), já no feed
    document.querySelectorAll('.barra-inferior a[href="/feed"], .topo-marca[href="/feed"], .side-link[href="/feed"]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        if (location.pathname !== '/feed') return;
        e.preventDefault();
        if (topoAtual() > 4) irAoTopo(true); else atualizarFeed();
      });
    });
  })();

  /* ---------- Direct ao vivo (SSE) ----------
     Mensagem nova chega na hora na conversa aberta (bolha pronta do servidor) e na
     lista (badge + prévia + sobe pro topo). "digitando…" no cabeçalho e na lista,
     "Visto" debaixo da última mensagem minha, bolinha verde de quem está online.
     Envio SEM recarregar: XHR com progresso para mídia, bolha otimista para texto.
     Polling leve de reserva (60 s) só sincroniza o que o SSE possa ter perdido. ---------- */
  (function () {
    var direct = document.querySelector('.direct');
    if (!direct) return;
    var lista = direct.querySelector('.direct-lista');
    var sec = direct.querySelector('.direct-conversa');
    var msgs = document.getElementById('dmMsgs');
    var form = direct.querySelector('.dm-composer');
    var canal = sec ? (sec.getAttribute('data-conv-canal') || '') : '';
    var convId = sec ? (parseInt(sec.getAttribute('data-conv-id'), 10) || 0) : 0;
    var metaC = document.querySelector('meta[name="csrf-token"]');
    var CSRF = metaC ? metaC.getAttribute('content') : '';
    var HEAD = { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Accept': 'application/json' };
    var sub = sec ? sec.querySelector('[data-dm-sub]') : null;
    var pilula = sec ? sec.querySelector('[data-dm-novas]') : null;
    var prog = form ? form.querySelector('[data-dm-prog]') : null;
    var ta = form ? form.querySelector('textarea') : null;

    function urlCanal(acao) { return (canal === 'u' || canal === 'g') ? '/mensagens/' + canal + '/' + convId + '/' + acao : '/mensagens/' + canal + '/' + acao; }
    function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
    function acharConv(href) { return lista ? lista.querySelector('.conv[href="' + href + '"]') : null; }
    function convDe(d) { // item da lista a que o evento se refere
      if (!lista) return null;
      if (d.canal === 'g') return lista.querySelector('.conv[data-conv-g="' + d.grupo + '"]');
      if (d.canal === 'u') return lista.querySelector('.conv[data-conv-u="' + (d.eco ? d.para : d.de) + '"]');
      return acharConv('/mensagens/' + d.canal);
    }
    // O evento é da conversa aberta nesta aba?
    function ehEsta(d) {
      if (!canal || !d || d.canal !== canal) return false;
      if (canal === 'g') return Number(d.grupo) === convId;
      if (canal === 'u') return Number(d.eco ? d.para : d.de) === convId;
      return true;
    }

    /* ---- lista: badge, prévia, ordem ---- */
    function aplicarBadge(conv, n) {
      if (!conv) return;
      var badge = conv.querySelector('.conv-badge');
      n = conv.classList.contains('ativa') ? 0 : (n || 0); // conversa aberta não acusa não lida
      if (n > 0) {
        if (!badge) { badge = document.createElement('span'); badge.className = 'conv-badge'; conv.appendChild(badge); }
        badge.textContent = n;
        conv.classList.add('tem-novas');
      } else {
        if (badge) badge.remove();
        conv.classList.remove('tem-novas');
      }
    }
    function incBadge(conv) {
      if (!conv) return;
      var badge = conv.querySelector('.conv-badge');
      aplicarBadge(conv, (badge ? parseInt(badge.textContent, 10) || 0 : 0) + 1);
    }
    function setPrevia(conv, texto, minha, em) {
      var s = conv && conv.querySelector('.conv-sub');
      if (!s || texto == null) return;
      s.textContent = (minha ? 'Você: ' : '') + texto;
      s.removeAttribute('data-digitando');
      s.classList.remove('digitando');
      setHora(conv, em || new Date().toISOString());
    }
    // "· 3 min" ao lado da prévia (fica fora da .conv-sub, que é reescrita ao vivo)
    function horaCurta(iso) {
      var seg = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
      if (!(seg >= 0)) seg = 0;
      if (seg < 60) return 'agora';
      if (seg < 3600) return Math.floor(seg / 60) + ' min';
      if (seg < 86400) return Math.floor(seg / 3600) + ' h';
      if (seg < 604800) return Math.floor(seg / 86400) + ' d';
      return Math.floor(seg / 604800) + ' sem';
    }
    function setHora(conv, iso) {
      if (!conv || !iso) return;
      var h = conv.querySelector('.conv-hora');
      if (!h) {
        var linha = conv.querySelector('.conv-linha2'); if (!linha) return;
        h = document.createElement('span'); h.className = 'conv-hora'; linha.appendChild(h);
      }
      h.setAttribute('data-conv-hora', iso);
      h.textContent = '· ' + horaCurta(iso);
    }
    // a hora "anda" sozinha (agora → 1 min → …)
    setInterval(function () {
      if (!lista || document.hidden) return;
      lista.querySelectorAll('.conv-hora[data-conv-hora]').forEach(function (h) { h.textContent = '· ' + horaCurta(h.getAttribute('data-conv-hora')); });
    }, 60000);
    function subir(conv) { // conversa com mensagem nova vai pro topo da seção (como no Instagram)
      if (!conv || conv.classList.contains('fixado')) return;
      var primeiro = lista.querySelector('.conv:not(.fixado)');
      if (primeiro && primeiro !== conv) primeiro.parentNode.insertBefore(conv, primeiro);
    }
    function totalGlobal() {
      var total = 0;
      if (lista) lista.querySelectorAll('.conv-badge').forEach(function (b) { total += parseInt(b.textContent, 10) || 0; });
      document.querySelectorAll('.js-msg-badge').forEach(function (b) { b.textContent = total; b.style.display = total > 0 ? '' : 'none'; });
      if (total > 0 && !document.querySelector('.js-msg-badge')) {
        var link = document.querySelector('.side-link[href="/mensagens"]');
        if (link) { var s = document.createElement('span'); s.className = 'nav-badge js-msg-badge'; s.textContent = total; link.appendChild(s); }
      }
    }

    /* ---- "digitando…" ---- */
    var tCab = 0, tLista = {};
    function restaurarSub() {
      if (!sub) return;
      sub.classList.remove('digitando');
      sub.innerHTML = sub.getAttribute('data-online') === '1' ? '<span class="dm-ativo">ativo agora</span>' : esc(sub.getAttribute('data-rotulo') || '');
    }
    function digitandoCab(nome) {
      if (!sub) return;
      sub.classList.add('digitando');
      sub.innerHTML = (nome ? esc(nome) + ' ' : '') + 'digitando<i class="dm-pontos"><i></i><i></i><i></i></i>';
      clearTimeout(tCab); tCab = setTimeout(restaurarSub, 3800);
    }
    function digitandoLista(conv, nome) {
      var s = conv && conv.querySelector('.conv-sub');
      if (!s) return;
      var chave = conv.getAttribute('href');
      if (!s.hasAttribute('data-digitando')) { s.setAttribute('data-antes', s.textContent); s.setAttribute('data-digitando', '1'); }
      s.innerHTML = (nome ? esc(nome) + ' ' : '') + 'digitando<i class="dm-pontos"><i></i><i></i><i></i></i>';
      s.classList.add('digitando');
      clearTimeout(tLista[chave]);
      tLista[chave] = setTimeout(function () {
        if (!s.hasAttribute('data-digitando')) return;
        s.textContent = s.getAttribute('data-antes') || ''; s.removeAttribute('data-digitando'); s.classList.remove('digitando');
      }, 3800);
    }
    var ultEmit = 0;
    if (ta && canal) ta.addEventListener('input', function () {
      if (!ta.value.trim()) return;
      var ag = Date.now();
      if (ag - ultEmit < 2500) return;
      ultEmit = ag;
      fetch(urlCanal('digitando'), { method: 'POST', headers: HEAD }).catch(function () {});
    });

    /* ---- presença ---- */
    function setOnline(id, on) {
      document.querySelectorAll('[data-online-de="' + id + '"]').forEach(function (d) { d.hidden = !on; });
      if (sub && canal === 'u' && Number(id) === convId) {
        if (on) sub.setAttribute('data-online', '1'); else sub.removeAttribute('data-online');
        if (!sub.classList.contains('digitando')) restaurarSub();
      }
    }

    /* ---- conversa aberta: anexar bolha, visto, pílula ---- */
    function pertoDoFim() { return !msgs || msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 140; }
    function rolarFim(suave) { if (msgs) { if (suave && msgs.scrollTo) msgs.scrollTo({ top: msgs.scrollHeight, behavior: 'smooth' }); else msgs.scrollTop = msgs.scrollHeight; } }
    function removerVistos() { if (msgs) msgs.querySelectorAll('[data-visto]').forEach(function (v) { v.remove(); }); }
    function marcarVisto() {
      if (!msgs) return;
      var minhas = msgs.querySelectorAll('.dm-bolha.minha');
      var ult = minhas[minhas.length - 1];
      if (!ult || ult.querySelector('.dm-apagada')) return;
      removerVistos();
      var meta = ult.querySelector('.dm-bolha-meta');
      if (!meta) return;
      var v = document.createElement('span'); v.className = 'dm-visto'; v.setAttribute('data-visto', ''); v.textContent = 'Visto';
      meta.appendChild(v);
    }
    // Separador "Hoje" antes da primeira mensagem do dia (a conversa pode ter ficado aberta desde ontem)
    function garantirDiaDeHoje() {
      if (!msgs) return;
      var hoje = new Date().toLocaleDateString('en-CA');
      var seps = msgs.querySelectorAll('.dm-dia');
      var ult = seps[seps.length - 1];
      if (ult && ult.getAttribute('data-dia') === hoje) return;
      var d = document.createElement('div');
      d.className = 'dm-dia'; d.setAttribute('data-dia', hoje);
      d.innerHTML = '<span>Hoje</span>';
      msgs.appendChild(d);
    }
    function anexar(html, minha) {
      if (!msgs || !html) return null;
      var tmp = document.createElement('div'); tmp.innerHTML = String(html).trim();
      var b = tmp.firstElementChild;
      if (!b) return null;
      var id = b.getAttribute('data-id');
      if (id && msgs.querySelector('.dm-bolha[data-id="' + id + '"]')) return null;
      var vazio = msgs.querySelector('.dm-inicio'); if (vazio) vazio.remove();
      var perto = pertoDoFim();
      b.classList.add('chegando');
      garantirDiaDeHoje();
      msgs.appendChild(b);
      if (minha) removerVistos();
      if (perto || minha) rolarFim(!minha); else if (pilula) pilula.hidden = false;
      document.dispatchEvent(new CustomEvent('dm:nova', { detail: b }));
      setTimeout(function () { b.classList.remove('chegando'); }, 450);
      return b;
    }
    if (pilula) pilula.addEventListener('click', function () { pilula.hidden = true; rolarFim(true); });
    if (msgs) msgs.addEventListener('scroll', function () { if (pilula && pertoDoFim()) pilula.hidden = true; });
    var lerPendente = false;
    function marcarLidasAgora() {
      if (!canal) return;
      if (document.hidden) { lerPendente = true; return; }
      lerPendente = false;
      fetch(urlCanal('lidas'), { method: 'POST', headers: HEAD }).catch(function () {});
      var conv = canal === 'u' ? (lista && lista.querySelector('.conv[data-conv-u="' + convId + '"]'))
        : canal === 'g' ? (lista && lista.querySelector('.conv[data-conv-g="' + convId + '"]')) : acharConv('/mensagens/' + canal);
      if (conv) aplicarBadge(conv, 0);
      totalGlobal();
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden && lerPendente) marcarLidasAgora(); });

    /* ---- eventos SSE ---- */
    document.addEventListener('sse:dm', function (e) {
      var d = e.detail; if (!d) return;
      if (ehEsta(d)) {
        if (d.eco) { anexar(d.html, true); return; } // mandei de outra aba
        anexar(d.html, false);
        marcarLidasAgora();
        var c0 = convDe(d); if (c0) { setPrevia(c0, d.previa, false); subir(c0); }
        return;
      }
      var conv = convDe(d);
      if (conv) {
        if (!d.eco && !d.sistema) incBadge(conv);
        setPrevia(conv, d.previa, !!d.eco);
        subir(conv);
      }
      totalGlobal();
    });
    document.addEventListener('sse:dm-lida', function (e) {
      var d = e.detail; if (!d || !canal || d.canal !== canal) return;
      if (canal === 'u' && Number(d.por) !== convId) return;
      marcarVisto();
    });
    document.addEventListener('sse:digitando', function (e) {
      var d = e.detail; if (!d) return;
      if (ehEsta(d)) digitandoCab(d.nome);
      var conv = convDe(d);
      if (conv && !conv.classList.contains('ativa')) digitandoLista(conv, d.nome);
    });
    document.addEventListener('sse:presenca', function (e) { var d = e.detail; if (d) setOnline(d.id_usuario, !!d.online); });
    // Grupos: entrei num grupo novo (item entra na lista), saí (some), renomearam (troca o nome)
    document.addEventListener('sse:grupo', function (e) {
      var d = e.detail; if (!d || !lista) return;
      var conv = lista.querySelector('.conv[data-conv-g="' + d.id_grupo + '"]');
      var aberto = canal === 'g' && Number(d.id_grupo) === convId;
      if (d.acao === 'saiu') { if (conv) conv.remove(); if (aberto) location.href = '/mensagens'; return; }
      if (d.acao === 'foto') {
        if (aberto) { location.reload(); return; }
        if (conv && d.foto) { var av0 = conv.querySelector('.conv-av'); if (av0) av0.innerHTML = '<img src="' + esc(d.foto) + '" alt="">'; }
        return;
      }
      if (d.acao === 'nome') {
        if (conv) { var n = conv.querySelector('.conv-nome-txt'); if (n) n.textContent = d.nome; }
        if (aberto && sec) { var cn = sec.querySelector('.dm-cab-nome'); if (cn) cn.textContent = d.nome; var gi = document.querySelector('[data-g-nome]'); if (gi) gi.value = d.nome; }
        return;
      }
      if (d.acao === 'novo' && !conv) {
        fetch('/mensagens/g/' + d.id_grupo + '/item', { headers: { 'Accept': 'application/json' } })
          .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
          .then(function (j) {
            if (!j.html) return;
            var tmp = document.createElement('div'); tmp.innerHTML = j.html.trim();
            var el = tmp.firstElementChild; if (!el) return;
            var primeiro = lista.querySelector('.conv:not(.fixado)');
            if (primeiro) primeiro.parentNode.insertBefore(el, primeiro);
            else { var sc = lista.querySelector('.direct-scroll'); if (sc) sc.appendChild(el); }
            totalGlobal();
          }).catch(function () {});
      }
    });

    /* ---- reserva: sincroniza badges/prévias/online (60 s e ao voltar pra aba) ---- */
    var buscando = false;
    function sincronizar() {
      if (document.hidden || buscando || !lista) return;
      buscando = true;
      fetch('/mensagens/estado', { headers: { 'Accept': 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (d) {
          aplicarBadge(acharConv('/mensagens/anjo'), d.anjo);
          aplicarBadge(acharConv('/mensagens/protegido'), d.protegido);
          lista.querySelectorAll('.conv[data-conv-u]').forEach(function (conv) {
            var id = conv.getAttribute('data-conv-u');
            aplicarBadge(conv, d.porContato[id]);
            var prev = d.previas && d.previas[id];
            var s = conv.querySelector('.conv-sub');
            if (prev && s && !s.hasAttribute('data-digitando')) { s.textContent = (prev.minha ? 'Você: ' : '') + prev.texto; if (prev.em) setHora(conv, prev.em); }
          });
          if (d.grupos) lista.querySelectorAll('.conv[data-conv-g]').forEach(function (conv) {
            var g = d.grupos[conv.getAttribute('data-conv-g')]; if (!g) return;
            aplicarBadge(conv, g.n);
            var s = conv.querySelector('.conv-sub');
            if (g.previa && s && !s.hasAttribute('data-digitando')) { s.textContent = g.previa; if (g.em) setHora(conv, g.em); }
          });
          if (d.online) {
            var on = {}; d.online.forEach(function (id) { on[id] = true; });
            document.querySelectorAll('[data-online-de]').forEach(function (dot) { var id = dot.getAttribute('data-online-de'); setOnline(id, !!on[id]); });
          }
          totalGlobal();
        })
        .catch(function () {})
        .finally(function () { buscando = false; });
    }
    window.setInterval(sincronizar, 60000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) sincronizar(); });
    document.addEventListener('sse:reconectou', sincronizar);

    /* ---- enviar sem recarregar ---- */
    if (!form || !msgs) return;
    var enviando = false;
    function bolhaOtimista(texto) {
      var b = document.createElement('div');
      b.className = 'dm-bolha minha enviando';
      b.innerHTML = '<div class="dm-bolha-txt"></div><div class="dm-bolha-meta"><span class="dm-hora">enviando…</span></div>';
      b.querySelector('.dm-bolha-txt').textContent = texto;
      var vazio = msgs.querySelector('.dm-inicio'); if (vazio) vazio.remove();
      garantirDiaDeHoje();
      msgs.appendChild(b);
      rolarFim(false);
      return b;
    }
    function limparCompositor() {
      if (ta) { ta.value = ''; ta.style.height = ''; }
      form.querySelectorAll('input[type="file"]').forEach(function (i) { i.value = ''; });
      var prev = form.querySelector('[data-preview]'); if (prev) { prev.innerHTML = ''; prev.hidden = true; }
      var cancelResp = form.querySelector('[data-resp-cancelar]'); if (cancelResp) cancelResp.click();
      if (ta) ta.dispatchEvent(new Event('input', { bubbles: true }));
      form.querySelectorAll('input[type="file"]').forEach(function (i) { i.dispatchEvent(new Event('change', { bubbles: true })); });
      if (ta && !window.matchMedia('(pointer: coarse)').matches) ta.focus();
    }
    form.addEventListener('submit', function (e) {
      if (!window.FormData || !window.XMLHttpRequest) return; // navegador antigo: envio normal
      e.preventDefault();
      if (enviando) return;
      var fd = new FormData(form);
      var temMidia = ['imagem', 'audio', 'video'].some(function (c) { var f = fd.get(c); return f && f.size; });
      var texto = ta ? ta.value.trim() : '';
      if (!temMidia && !texto) return;
      enviando = true;
      form.classList.add('enviando');
      var otim = (!temMidia && texto) ? bolhaOtimista(texto) : null;
      if (otim) document.dispatchEvent(new CustomEvent('dm:enviada', { detail: otim }));
      if (otim) { ta.value = ''; ta.style.height = ''; ta.dispatchEvent(new Event('input', { bubbles: true })); }
      var xhr = new XMLHttpRequest();
      xhr.open('POST', form.getAttribute('action'));
      xhr.setRequestHeader('X-Requested-With', 'fetch');
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.setRequestHeader('X-CSRF-Token', CSRF);
      if (temMidia && prog) {
        prog.hidden = false; prog.firstElementChild.style.width = '4%';
        xhr.upload.addEventListener('progress', function (ev) { if (ev.lengthComputable) prog.firstElementChild.style.width = Math.max(4, Math.round(ev.loaded / ev.total * 100)) + '%'; });
      }
      function fim() { enviando = false; form.classList.remove('enviando'); if (prog) { prog.hidden = true; prog.firstElementChild.style.width = '0'; } }
      xhr.addEventListener('load', function () {
        var d = null; try { d = JSON.parse(xhr.responseText); } catch (x) {}
        fim();
        if (!d || !d.ok) {
          if (otim) { otim.classList.remove('enviando'); otim.classList.add('falhou'); otim.querySelector('.dm-hora').textContent = 'não enviada'; }
          toast((d && d.erro) || 'Não foi possível enviar.');
          return;
        }
        if (otim) otim.remove();
        var nova = anexar(d.html, true);
        if (!otim && nova) document.dispatchEvent(new CustomEvent('dm:enviada', { detail: nova }));
        limparCompositor();
      });
      xhr.addEventListener('error', function () {
        fim();
        if (otim) { otim.classList.remove('enviando'); otim.classList.add('falhou'); otim.querySelector('.dm-hora').textContent = 'sem conexão'; }
        toast('Falha de conexão ao enviar.');
      });
      xhr.send(fd);
    });
  })();

  /* ---------- Direct: arrastar a conversa para a esquerda → Silenciar / Apagar (como no Instagram);
     no PC, clique com o botão direito na conversa abre as mesmas opções. ---------- */
  (function () {
    var scroll = document.querySelector('.direct-scroll');
    if (!scroll) return;
    var metaA = document.querySelector('meta[name="csrf-token"]');
    var CSRF_A = metaA ? metaA.getAttribute('content') : '';
    var LARG = 152;
    var acoes = document.createElement('div');
    acoes.className = 'conv-acoes'; acoes.hidden = true;
    acoes.innerHTML = '<button type="button" class="conv-acao conv-acao-mudo" data-conv-acao="silenciar"></button>'
      + '<button type="button" class="conv-acao conv-acao-apagar" data-conv-acao="apagar">Apagar</button>';
    scroll.appendChild(acoes);
    var aberta = null;
    function info(conv) {
      if (conv.hasAttribute('data-conv-u')) return { canal: 'u', id: conv.getAttribute('data-conv-u') };
      if (conv.hasAttribute('data-conv-g')) return { canal: 'g', id: conv.getAttribute('data-conv-g') };
      return null;
    }
    function mudo(conv) { var m = conv.querySelector('[data-conv-mudo]'); return !!(m && !m.hidden); }
    function posicionar(conv) {
      acoes.style.top = conv.offsetTop + 'px'; acoes.style.height = conv.offsetHeight + 'px';
      acoes.querySelector('[data-conv-acao="silenciar"]').textContent = mudo(conv) ? 'Ativar som' : 'Silenciar';
      acoes.hidden = false;
    }
    function fechar(animar) {
      if (!aberta) return;
      var c = aberta; aberta = null;
      c.style.transition = animar === false ? '' : 'transform 0.2s ease';
      c.style.transform = '';
      setTimeout(function () { c.style.transition = ''; c.classList.remove('deslizando'); if (!aberta) acoes.hidden = true; }, 210);
    }
    function abrir(conv) {
      if (aberta && aberta !== conv) fechar();
      aberta = conv; posicionar(conv);
      conv.classList.add('deslizando');
      conv.style.transition = 'transform 0.2s ease';
      conv.style.transform = 'translateX(' + (-LARG) + 'px)';
    }
    // arrasto com o dedo
    var sw = null;
    scroll.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      var conv = e.target.closest('.conv');
      if (!conv || !info(conv) || e.target.closest('.conv-acoes')) return;
      sw = { conv: conv, x0: e.clientX, y0: e.clientY, dx: 0, decidido: false, base: aberta === conv ? -LARG : 0 };
    }, { passive: true });
    scroll.addEventListener('pointermove', function (e) {
      if (!sw) return;
      var dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
      if (!sw.decidido) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        sw.decidido = true;
        if (Math.abs(dx) < Math.abs(dy) * 1.3) { sw = null; return; }
        if (aberta && aberta !== sw.conv) fechar();
        posicionar(sw.conv); sw.conv.classList.add('deslizando'); sw.conv.style.transition = 'none';
      }
      sw.dx = Math.max(-LARG - 40, Math.min(0, sw.base + dx));
      sw.conv.style.transform = 'translateX(' + sw.dx + 'px)';
    }, { passive: true });
    function soltar() {
      if (!sw) return;
      var s = sw; sw = null;
      if (!s.decidido) return;
      s.conv.__arrastou = true; setTimeout(function () { s.conv.__arrastou = false; }, 350);
      if (s.dx < -LARG / 2) abrir(s.conv); else { aberta = s.conv; fechar(); }
    }
    scroll.addEventListener('pointerup', soltar);
    scroll.addEventListener('pointercancel', function () { if (sw && sw.decidido) { sw.dx = 0; } soltar(); });
    // clique: com a conversa aberta, fecha em vez de navegar; depois de arrastar, não navega
    scroll.addEventListener('click', function (e) {
      var conv = e.target.closest('.conv');
      if (conv && (conv.__arrastou || aberta === conv)) { e.preventDefault(); e.stopPropagation(); if (aberta === conv && !conv.__arrastou) fechar(); return; }
      if (aberta && !e.target.closest('.conv-acoes')) { e.preventDefault(); fechar(); }
    }, true);
    scroll.addEventListener('scroll', function () { if (aberta) fechar(); }, { passive: true });

    // ações
    function postar(url) {
      return fetch(url, { method: 'POST', headers: { 'X-CSRF-Token': CSRF_A, 'X-Requested-With': 'fetch', 'Accept': 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); });
    }
    function silenciar(conv) {
      var i = info(conv); if (!i) return;
      postar('/mensagens/' + i.canal + '/' + i.id + '/silenciar').then(function (d) {
        var m = conv.querySelector('[data-conv-mudo]'); if (m) m.hidden = !d.silenciada;
        toast(d.silenciada ? 'Conversa silenciada' : 'Som da conversa ativado');
      }).catch(function () { toast('Não foi possível silenciar.'); });
    }
    var conf = null, alvoConf = null;
    function confirmarApagar(conv) {
      alvoConf = conv;
      if (!conf) {
        conf = document.createElement('div');
        conf.className = 'modal'; conf.hidden = true; conf.setAttribute('aria-hidden', 'true');
        conf.innerHTML = '<div class="modal-card conf-card"><h3 class="conf-titulo">Apagar conversa?</h3>'
          + '<p class="texto-suave conf-sub">As mensagens somem só para você. A outra pessoa continua vendo tudo.</p>'
          + '<div class="modal-acoes"><button type="button" class="btn btn-secundario btn-sm" data-fechar-modal>Cancelar</button>'
          + '<button type="button" class="btn btn-primario btn-sm conf-perigo" data-conv-apagar-ok>Apagar</button></div></div>';
        document.body.appendChild(conf);
        conf.addEventListener('click', function (e) {
          if (!e.target.closest('[data-conv-apagar-ok]') || !alvoConf) return;
          fecharModal(conf);
          var c = alvoConf, i = info(c); alvoConf = null;
          postar('/mensagens/' + i.canal + '/' + i.id + '/limpar').then(function (d) {
            var s = c.querySelector('.conv-sub'), h = c.querySelector('.conv-hora'), b = c.querySelector('.conv-badge');
            if (s && d.rotulo) s.textContent = d.rotulo;
            if (h) h.remove(); if (b) b.remove(); c.classList.remove('tem-novas');
            // conversa aberta ao lado (PC): esvazia na hora
            if (c.classList.contains('ativa')) { var msgs = document.getElementById('dmMsgs'); if (msgs) msgs.querySelectorAll('.dm-bolha, .dm-sistema, .dm-dia').forEach(function (x) { x.remove(); }); }
            toast('Conversa apagada');
          }).catch(function () { toast('Não foi possível apagar.'); });
        });
      }
      abrirModal(conf);
    }
    acoes.addEventListener('click', function (e) {
      var b = e.target.closest('[data-conv-acao]'); if (!b || !aberta) return;
      var conv = aberta;
      fechar();
      if (b.getAttribute('data-conv-acao') === 'silenciar') silenciar(conv); else confirmarApagar(conv);
    });
    // PC: botão direito na conversa → as mesmas opções
    scroll.addEventListener('contextmenu', function (e) {
      var conv = e.target.closest('.conv');
      if (!conv || !info(conv)) return;
      e.preventDefault();
      abrir(conv);
    });
  })();

  /* ---------- Pesquisa do Direct: filtra a lista na hora (nome, @usuário, grupo), sem recarregar ---------- */
  (function () {
    var inp = document.querySelector('[data-direct-busca]');
    var scroll = document.querySelector('.direct-scroll');
    if (!inp || !scroll) return;
    var x = document.querySelector('[data-direct-busca-x]');
    var notas = document.querySelector('.notas');
    var vazio = null;
    function norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
    function filtrar() {
      var q = norm(inp.value.trim());
      if (x) x.hidden = !q;
      var n = 0;
      scroll.querySelectorAll('.conv').forEach(function (c) {
        var nome = c.querySelector('.conv-nome');
        var txt = norm((c.getAttribute('data-busca') || '') + ' ' + (nome ? nome.textContent : ''));
        var ok = !q || txt.indexOf(q) >= 0;
        c.hidden = !ok; if (ok) n++;
      });
      scroll.querySelectorAll('.direct-secao').forEach(function (sec) { sec.hidden = !!q; });
      if (notas) notas.hidden = !!q;
      if (!vazio) { vazio = document.createElement('div'); vazio.className = 'direct-vazio-lista'; vazio.hidden = true; scroll.appendChild(vazio); }
      vazio.textContent = 'Nenhuma conversa com "' + inp.value.trim() + '".';
      vazio.hidden = !q || n > 0;
      scroll.scrollTop = 0;
    }
    inp.addEventListener('input', filtrar);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Escape') { inp.value = ''; filtrar(); inp.blur(); } });
    if (x) x.addEventListener('click', function () { inp.value = ''; filtrar(); inp.focus(); });
    // Item novo que entra ao vivo (grupo/mensagem) respeita o filtro atual
    new MutationObserver(function () { if (inp.value.trim()) filtrar(); }).observe(scroll, { childList: true });
  })();

  /* ---------- Grupos do Direct: criar, adicionar gente, renomear, sair ---------- */
  (function () {
    var direct = document.querySelector('.direct');
    if (!direct) return;
    var metaC = document.querySelector('meta[name="csrf-token"]');
    var HEAD = { 'X-CSRF-Token': metaC ? metaC.getAttribute('content') : '', 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'Content-Type': 'application/json' };
    function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
    function post(url, corpo) {
      return fetch(url, { method: 'POST', headers: HEAD, body: JSON.stringify(corpo || {}) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error((j && j.erro) || 'Não foi possível concluir.'); return j; }); });
    }
    function fecharFolha(m) { if (m) { m.hidden = true; m.setAttribute('aria-hidden', 'true'); } }

    /* novo grupo */
    var ng = document.getElementById('modal-novo-grupo');
    if (ng) {
      var nome = ng.querySelector('[data-ng-nome]'), chips = ng.querySelector('[data-ng-chips]'), criar = ng.querySelector('[data-ng-criar]');
      var escolhidos = [];
      function render() {
        chips.innerHTML = escolhidos.length
          ? escolhidos.map(function (p) { return '<span class="colab-chip"><strong>' + esc(p.nome) + '</strong><button type="button" class="colab-tirar" data-ng-tirar="' + esc(String(p.id)) + '" aria-label="Remover">&times;</button></span>'; }).join(' ')
          : '<span class="texto-suave">Ninguém escolhido ainda.</span>';
        criar.disabled = !escolhidos.length || !nome.value.trim();
      }
      nome.addEventListener('input', render);
      chips.addEventListener('click', function (e) {
        var b = e.target.closest('[data-ng-tirar]'); if (!b) return;
        escolhidos = escolhidos.filter(function (p) { return String(p.id) !== b.getAttribute('data-ng-tirar'); });
        render();
      });
      ng.querySelector('[data-ng-escolher]').addEventListener('click', function () {
        if (!window.__abrirSeletorPessoa) return;
        window.__abrirSeletorPessoa('Participantes do grupo', function (pessoas) {
          pessoas.forEach(function (p) { if (!escolhidos.some(function (x) { return String(x.id) === String(p.id); })) escolhidos.push(p); });
          render();
        });
      });
      criar.addEventListener('click', function () {
        criar.disabled = true;
        post('/mensagens/grupos', { nome: nome.value.trim(), membros: escolhidos.map(function (p) { return Number(p.id); }) })
          .then(function (j) { location.href = j.url; })
          .catch(function (e) { toast(e.message); criar.disabled = false; });
      });
      render();
    }

    /* grupo aberto: renomear, adicionar, sair */
    var sec = direct.querySelector('.direct-conversa[data-conv-canal="g"]');
    var mg = document.getElementById('modal-grupo');
    if (sec && mg) {
      var id = sec.getAttribute('data-conv-id');
      mg.querySelector('[data-g-renomear]').addEventListener('click', function () {
        var n = mg.querySelector('[data-g-nome]').value.trim(); if (!n) return;
        post('/mensagens/g/' + id + '/nome', { nome: n }).then(function () { location.reload(); }).catch(function (e) { toast(e.message); });
      });
      mg.querySelector('[data-g-adicionar]').addEventListener('click', function () {
        if (!window.__abrirSeletorPessoa) return;
        fecharFolha(mg);
        window.__abrirSeletorPessoa('Adicionar ao grupo', function (pessoas) {
          post('/mensagens/g/' + id + '/membros', { membros: pessoas.map(function (p) { return Number(p.id); }) })
            .then(function () { location.reload(); }).catch(function (e) { toast(e.message); });
        });
      });
      /* foto do grupo */
      var fotoIn = mg.querySelector('[data-g-foto-input]');
      var trocar = mg.querySelector('[data-g-foto-trocar]');
      if (trocar && fotoIn) {
        trocar.addEventListener('click', function () { fotoIn.click(); });
        fotoIn.addEventListener('change', function () {
          var f = fotoIn.files && fotoIn.files[0]; if (!f) return;
          var fd = new FormData(); fd.append('foto', f);
          var rotulo = trocar.textContent;
          trocar.textContent = 'Enviando…'; trocar.disabled = true;
          fetch('/mensagens/g/' + id + '/foto', { method: 'POST', headers: { 'X-CSRF-Token': HEAD['X-CSRF-Token'], 'X-Requested-With': 'fetch', 'Accept': 'application/json' }, body: fd })
            .then(function (r) { return r.json().catch(function () { return {}; }); })
            .then(function (j) { if (!j.ok) throw new Error(j.erro || 'Não foi possível enviar a foto.'); location.reload(); })
            .catch(function (e) { toast(e.message); trocar.textContent = rotulo; trocar.disabled = false; fotoIn.value = ''; });
        });
      }
      var tirarFoto = mg.querySelector('[data-g-foto-remover]');
      if (tirarFoto) tirarFoto.addEventListener('click', function () {
        post('/mensagens/g/' + id + '/foto/remover').then(function () { location.reload(); }).catch(function (e) { toast(e.message); });
      });
      /* remover participante (só quem criou) */
      mg.addEventListener('click', function (e) {
        var b = e.target.closest('[data-g-remover]'); if (!b) return;
        e.preventDefault(); e.stopPropagation();
        if (b.getAttribute('data-confirmando') !== '1') { b.setAttribute('data-confirmando', '1'); b.classList.add('confirmando'); b.textContent = 'tirar?'; setTimeout(function () { b.removeAttribute('data-confirmando'); b.classList.remove('confirmando'); b.innerHTML = '&times;'; }, 3500); return; }
        post('/mensagens/g/' + id + '/membros/remover', { id: Number(b.getAttribute('data-g-remover')) }).then(function () { location.reload(); }).catch(function (x) { toast(x.message); });
      });
      mg.querySelector('[data-g-sair]').addEventListener('click', function () {
        var b = this;
        if (b.getAttribute('data-confirmando') !== '1') { b.setAttribute('data-confirmando', '1'); b.textContent = 'Toque de novo para sair'; setTimeout(function () { b.removeAttribute('data-confirmando'); b.textContent = 'Sair do grupo'; }, 3500); return; }
        post('/mensagens/g/' + id + '/sair').then(function (j) { location.href = j.url; }).catch(function (e) { toast(e.message); });
      });
    }
  })();

  /* ---------- Perfil (padrão Instagram) ----------
     Abas: cada aba vira um "painel" guardado no DOM — voltar a uma aba é instantâneo e
     mantém curtidas/comentários feitos nela. As outras abas são pré-carregadas em segundo
     plano. Arrastar o conteúdo para o lado troca de aba; o indicador desliza junto.
     ---------- */
  (function () {
    var cont = document.querySelector('[data-aba-conteudo]');
    var tabs = document.querySelector('.pf-tabs');
    if (!cont || !tabs) return;
    var abas = Array.prototype.slice.call(tabs.querySelectorAll('a.tw-tab'));
    var hrefs = abas.map(function (t) { return t.getAttribute('href'); });
    var paineis = {}, buscando = {}, atual = null;
    var H = { headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json' } };

    // painel inicial: vale pela aba ativa (a URL pode vir com maiúsculas diferentes)
    var ativa = tabs.querySelector('a.tw-tab.ativo') || abas[0];
    var p0 = cont.querySelector('[data-pf-painel]');
    atual = ativa.getAttribute('href');
    if (p0) { p0.setAttribute('data-pf-painel', atual); paineis[atual] = p0; }

    function indice(href) { var i = hrefs.indexOf(href); return i < 0 ? 0 : i; }
    function marcar(href) {
      abas.forEach(function (t) { t.classList.toggle('ativo', t.getAttribute('href') === href); });
      tabs.style.setProperty('--i', indice(href));
    }
    function buscar(href) {
      if (paineis[href]) return Promise.resolve(paineis[href]);
      if (buscando[href]) return buscando[href];
      buscando[href] = fetch(href, H)
        .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('http')); })
        .then(function (d) {
          if (!d || typeof d.html !== 'string') throw new Error('vazio');
          var p = document.createElement('div');
          p.className = 'pf-painel'; p.hidden = true;
          p.setAttribute('data-pf-painel', href);
          p.innerHTML = d.html;
          cont.appendChild(p);
          paineis[href] = p;
          return p;
        })
        .finally(function () { delete buscando[href]; });
      return buscando[href];
    }
    function mostrar(href, empurrar) {
      if (href === atual && paineis[href] && !paineis[href].hidden) return;
      var dir = indice(href) > indice(atual) ? 1 : -1;
      marcar(href);
      var temCache = !!paineis[href];
      if (!temCache) cont.classList.add('trocando');
      buscar(href).then(function (p) {
        if (tabs.querySelector('a.tw-tab.ativo').getAttribute('href') !== href) return; // trocou de novo no meio
        Object.keys(paineis).forEach(function (k) { paineis[k].hidden = k !== href; });
        p.classList.remove('entra-dir', 'entra-esq'); void p.offsetWidth;
        p.classList.add(dir > 0 ? 'entra-dir' : 'entra-esq');
        cont.classList.remove('trocando');
        atual = href;
        if (empurrar) { try { history.pushState({ abaPerfil: href }, '', href); } catch (e) {} }
        var r = tabs.getBoundingClientRect();
        var topo = parseFloat(getComputedStyle(tabs).top) || 0;
        if (r.top < topo - 1) tabs.scrollIntoView({ block: 'start' });
      }).catch(function () { location.href = href; }); // qualquer problema: navega normal
    }

    tabs.addEventListener('click', function (e) {
      var t = e.target.closest('a.tw-tab');
      if (!t || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      e.preventDefault();
      mostrar(t.getAttribute('href'), true);
    });
    // Números do cabeçalho: "publicações" e "reposts" levam à aba
    document.addEventListener('click', function (e) {
      var s = e.target.closest('[data-pf-aba]');
      if (!s || e.metaKey || e.ctrlKey) return;
      var href = s.getAttribute('href');
      if (hrefs.indexOf(href) < 0) return;
      e.preventDefault();
      mostrar(href, true);
      tabs.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    // Pré-carga das outras abas quando o aparelho estiver livre
    (window.requestIdleCallback || function (f) { setTimeout(f, 1200); })(function () {
      hrefs.forEach(function (h, i) { setTimeout(function () { buscar(h).catch(function () {}); }, i * 250); });
    });

    // Arrastar para o lado troca de aba (fora da lista aberta e dos carrosséis)
    var x0 = null, y0 = 0, t0 = 0;
    cont.addEventListener('touchstart', function (e) {
      x0 = null;
      if (e.touches.length !== 1 || e.target.closest('.ig-carrossel, .ig-video, input, textarea, .galeria, .enquete')) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
    }, { passive: true });
    cont.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - t0 > 700) return;
      var i = indice(atual) + (dx < 0 ? 1 : -1);
      if (i >= 0 && i < hrefs.length) mostrar(hrefs[i], true);
    }, { passive: true });

    try { history.replaceState({ abaPerfil: atual }, '', location.href); } catch (e) {}
    window.addEventListener('popstate', function (e) {
      var st = e.state || {};
      if (st.abaPerfil && hrefs.indexOf(st.abaPerfil) >= 0 && st.abaPerfil !== atual) mostrar(st.abaPerfil, false);
    });
  })();

  /* ---------- Perfil: compartilhar (folha do sistema no celular; senão copia o link) ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-pf-compartilhar]');
    if (!b) return;
    var url = location.origin + b.getAttribute('data-url');
    var nome = b.getAttribute('data-nome') || '';
    if (navigator.share) {
      navigator.share({ title: nome + ' no Anjo Secreto', url: url }).catch(function () {});
      return;
    }
    var feito = function () { if (window.toast) window.toast('Link do perfil copiado'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(feito, feito);
    else { var i = document.createElement('input'); i.value = url; document.body.appendChild(i); i.select(); try { document.execCommand('copy'); } catch (x) {} i.remove(); feito(); }
  });

  /* ---------- Avatar do perfil: TOQUE abre o story (se houver) ou amplia a foto;
     SEGURAR "espia" a foto de perfil ampliada (solta, fecha) — como no Instagram ---------- */
  (function () {
    var av = document.querySelector('[data-avatar-perfil]');
    if (!av) return;
    var peek = null, timer = 0, segurou = false;

    function abrirPeek() {
      var src = av.getAttribute('data-foto-ampla');
      if (!src) return;
      if (!peek) {
        peek = document.createElement('div');
        peek.className = 'foto-peek';
        peek.hidden = true;
        peek.innerHTML = '<button type="button" class="foto-peek-x" aria-label="Fechar">&times;</button>'
          + '<img alt="" draggable="false">';
        document.body.appendChild(peek);
        // fecha no X ou tocando no fundo escuro (a foto em si não fecha)
        peek.addEventListener('click', function (e) {
          if (e.target === peek || e.target.closest('.foto-peek-x')) fecharPeek();
        });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecharPeek(); });
      }
      peek.querySelector('img').src = src;
      peek.hidden = false;
    }
    function fecharPeek() { if (peek) peek.hidden = true; }

    av.addEventListener('pointerdown', function () {
      segurou = false;
      clearTimeout(timer);
      timer = setTimeout(function () { segurou = true; abrirPeek(); }, 420); // fica aberta; fecha no X
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
      av.addEventListener(ev, function () { clearTimeout(timer); });
    });
    av.addEventListener('contextmenu', function (e) { e.preventDefault(); }); // segurar no celular sem menu nativo

    // Toque rápido: com story, o delegate de data-ver-stories abre o viewer;
    // sem story, amplia a foto. Depois de SEGURAR, o clique residual é engolido.
    av.addEventListener('click', function (e) {
      if (segurou) { segurou = false; e.preventDefault(); e.stopPropagation(); return; }
      if (!av.hasAttribute('data-ver-stories')) abrirPeek();
    }, true);
  })();

  /* ---------- Filas horizontais (notas, stories): arrastar com o MOUSE rola ----------
     (no toque a rolagem já é nativa; um arrasto não dispara o clique do item) */
  (function () {
    document.querySelectorAll('.notas, .stories').forEach(function (fila) {
      var ativo = false, moveu = false, x0 = 0, s0 = 0;
      // sem o "drag nativo" de link/imagem, que engolia o gesto do mouse
      fila.addEventListener('dragstart', function (e) { e.preventDefault(); });
      // TOQUE: scroll NATIVO (com inércia/momentum — fluido como o Instagram).
      // MOUSE: arrasto via pointer events (desktop não tem scroll horizontal natural).
      fila.addEventListener('pointerdown', function (e) {
        if (e.pointerType !== 'mouse') return;
        ativo = true; moveu = false; x0 = e.clientX; s0 = fila.scrollLeft;
      });
      fila.addEventListener('pointermove', function (e) {
        if (!ativo) return;
        var dx = e.clientX - x0;
        if (!moveu && Math.abs(dx) > 6) {
          moveu = true;
          try { fila.setPointerCapture(e.pointerId); } catch (x) {}
        }
        if (moveu) fila.scrollLeft = s0 - dx;
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
        fila.addEventListener(ev, function () { ativo = false; });
      });
      fila.addEventListener('click', function (e) {
        if (moveu) { e.preventDefault(); e.stopPropagation(); moveu = false; }
      }, true);
    });
  })();

  /* ---------- Toast (aviso curto flutuante) ---------- */
  var toastTimer = null;
  window.toast = toast;
  function toast(msg) {
    var t = document.getElementById('toast-ui');
    if (!t) { t = document.createElement('div'); t.id = 'toast-ui'; t.className = 'toast-ui'; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('mostra');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('mostra'); }, 2200);
  }

  /* ---------- Seletor de pessoas (folha genérica: colaboradores, marcar no story)
     PESQUISA no topo + MULTI-SELEÇÃO com check dourado e "Confirmar (N)" embaixo —
     marca várias de uma vez, sem confirmar uma por uma. O callback recebe a LISTA. ---------- */
  var selPessoaModal = null, selPessoaCb = null, selPessoaSeq = 0, selPessoaTimer = null, selPessoaFechar = null;
  var selPessoaSel = {}; // id → pessoa selecionada
  window.__abrirSeletorPessoa = abrirSeletorPessoa;
  function abrirSeletorPessoa(titulo, cb, aoFechar) {
    selPessoaCb = cb;
    selPessoaFechar = aoFechar || null;
    selPessoaSel = {};
    function escSP(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
    function atualizarRodape() {
      var n = Object.keys(selPessoaSel).length;
      var rod = selPessoaModal.querySelector('.selp-rodape');
      var btn = selPessoaModal.querySelector('.selp-confirmar');
      rod.hidden = n === 0;
      btn.textContent = 'Confirmar (' + n + ')';
    }
    function renderizar(pessoas, lista) {
      if (!pessoas.length) { lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Ninguém encontrado.</div>'; return; }
      lista.innerHTML = pessoas.map(function (p) {
        var av = p.foto_perfil ? '<img src="' + escSP(p.foto_perfil) + '" alt="">' : escSP((p.nome || '?').trim().charAt(0).toUpperCase());
        var sel = selPessoaSel[p.id_usuario] ? ' sel' : '';
        return '<button type="button" class="share-item' + sel + '" data-selp="' + escSP(String(p.id_usuario || '')) + '" data-selp-user="' + escSP(p.usuario) + '" data-selp-nome="' + escSP(p.nome) + '">'
          + '<span class="share-av">' + av + '</span>'
          + '<span class="share-txt"><span class="share-nome">' + escSP(p.nome) + '</span>'
          + '<span class="share-user">@' + escSP(p.usuario) + '</span></span>'
          + '<span class="share-check" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>'
          + '</button>';
      }).join('');
    }
    function buscar(q, lista) {
      var minha = ++selPessoaSeq;
      fetch('/buscar?q=' + encodeURIComponent(q || ''), { headers: { 'Accept': 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (pessoas) { if (minha === selPessoaSeq) renderizar(pessoas, lista); })
        .catch(function () { if (minha === selPessoaSeq) lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Não foi possível carregar.</div>'; });
    }
    if (!selPessoaModal) {
      selPessoaModal = document.createElement('div');
      selPessoaModal.className = 'modal sheet-share stview-fwd-modal';
      selPessoaModal.hidden = true;
      selPessoaModal.setAttribute('aria-hidden', 'true');
      selPessoaModal.innerHTML = '<div class="modal-card share-card">'
        + '<div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span>'
        + '<span class="sheet-titulo"></span>'
        + '<button type="button" class="sheet-x" data-fechar-modal aria-label="Fechar">&times;</button></div>'
        + '<div class="selp-busca"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>'
        + '<input type="text" class="selp-input" placeholder="Pesquisar…" autocomplete="off" maxlength="60"></div>'
        + '<div class="share-lista selp-lista"></div>'
        + '<div class="share-rodape selp-rodape" hidden><button type="button" class="btn btn-primario share-enviar selp-confirmar">Confirmar</button></div>'
        + '</div>';
      document.body.appendChild(selPessoaModal);
      selPessoaModal.addEventListener('click', function (e) {
        if (e.target.closest('[data-fechar-modal]') || e.target === selPessoaModal) {
          if (selPessoaFechar) { var f = selPessoaFechar; selPessoaFechar = null; f(); }
          return;
        }
        if (e.target.closest('.selp-confirmar')) {
          var escolhidos = Object.keys(selPessoaSel).map(function (k) { return selPessoaSel[k]; });
          if (!escolhidos.length) return;
          selPessoaModal.setAttribute('hidden', '');
          selPessoaModal.setAttribute('aria-hidden', 'true');
          selPessoaFechar = null;
          if (selPessoaCb) selPessoaCb(escolhidos);
          return;
        }
        var b = e.target.closest('[data-selp]');
        if (!b) return;
        // toque marca/desmarca (check dourado); o Confirmar embaixo fecha tudo de uma vez
        var id = b.getAttribute('data-selp');
        if (selPessoaSel[id]) {
          delete selPessoaSel[id];
          b.classList.remove('sel');
        } else {
          selPessoaSel[id] = { id: id, usuario: b.getAttribute('data-selp-user'), nome: b.getAttribute('data-selp-nome') };
          b.classList.add('sel');
        }
        atualizarRodape();
      });
      // Teclado do celular: a folha sobe junto e a lista encolhe — ninguém fica escondido
      if (window.visualViewport) {
        var ajustarSelp = function () {
          if (!selPessoaModal || selPessoaModal.hidden) return;
          var card = selPessoaModal.querySelector('.modal-card');
          var vv = window.visualViewport;
          var dif = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
          card.style.transform = dif ? 'translateY(-' + dif + 'px)' : '';
          card.style.maxHeight = dif ? Math.max(220, vv.height - 32) + 'px' : '';
        };
        window.visualViewport.addEventListener('resize', ajustarSelp);
        window.visualViewport.addEventListener('scroll', ajustarSelp);
      }
      selPessoaModal.querySelector('.selp-input').addEventListener('input', function () {
        var inp = this;
        clearTimeout(selPessoaTimer);
        selPessoaTimer = setTimeout(function () {
          buscar(inp.value.trim(), selPessoaModal.querySelector('.selp-lista'));
        }, 200);
      });
    }
    selPessoaModal.querySelector('.sheet-titulo').textContent = titulo;
    var cardSel = selPessoaModal.querySelector('.modal-card');
    cardSel.style.transform = ''; cardSel.style.maxHeight = '';
    selPessoaModal.querySelector('.selp-rodape').hidden = true;
    var inp = selPessoaModal.querySelector('.selp-input');
    inp.value = '';
    var lista = selPessoaModal.querySelector('.selp-lista');
    lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Carregando…</div>';
    selPessoaModal.hidden = false;
    selPessoaModal.setAttribute('aria-hidden', 'false');
    buscar('', lista);
  }

  /* ---------- Tema (sidebar + topo mobile) ---------- */
  function alternarTema() {
    var atual = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    var novo = atual === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', novo);
    try { localStorage.setItem('tema', novo); } catch (e) {}
  }
  ['btn-tema', 'btn-tema-mob'].forEach(function (id) {
    var b = document.getElementById(id);
    if (b) b.addEventListener('click', alternarTema);
  });
  document.querySelectorAll('[data-tema-toggle]').forEach(function (b) { b.addEventListener('click', alternarTema); });

  /* ---------- Menu lateral (off-canvas no mobile) ---------- */
  var sidebar = document.getElementById('sidebar');
  var overlay = document.getElementById('overlay');
  var btnMenu = document.getElementById('btn-menu');
  function fecharMenu() {
    if (sidebar) sidebar.classList.remove('aberta');
    if (overlay) overlay.classList.remove('aberta');
  }
  if (btnMenu && sidebar) {
    btnMenu.addEventListener('click', function () {
      sidebar.classList.toggle('aberta');
      if (overlay) overlay.classList.toggle('aberta');
    });
  }
  if (overlay) overlay.addEventListener('click', fecharMenu);

  /* ---------- Fechar alertas / confirmar (CSP-safe) ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-fechar]');
    if (b) { var a = b.closest('.alerta'); if (a) a.remove(); }
  });
  // Confirmação bonita (substitui o confirm nativo do navegador): um cardzinho com
  // Cancelar/Confirmar. Ações destrutivas (apagar/remover/…) ganham botão vermelho.
  // No form: data-confirmar (título), data-confirmar-sub (linha de baixo), data-confirmar-ok
  // (texto do botão). Por código: window.__confirmar(titulo, { sub, ok, perigo }) → Promise<boolean>.
  (function () {
    var confModal = null, confAcao = null;
    document.addEventListener('submit', function (e) {
      var f = e.target.closest('[data-confirmar]');
      if (!f) return;
      if (f.dataset.confirmado === '1') { f.dataset.confirmado = ''; return; } // já passou pelo card
      e.preventDefault();
      mostrar(f.getAttribute('data-confirmar') || 'Confirmar?', {
        sub: f.getAttribute('data-confirmar-sub'),
        ok: f.getAttribute('data-confirmar-ok'),
      }, function () {
        f.dataset.confirmado = '1';
        if (f.requestSubmit) f.requestSubmit(); else f.submit();
      });
    });
    window.__confirmar = function (titulo, op) {
      return new Promise(function (resolve) {
        mostrar(titulo, op || {}, function () { resolve(true); }, function () { resolve(false); });
      });
    };
    var confCancelar = null;
    function mostrar(msg, op, aoConfirmar, aoCancelar) {
      if (confCancelar) { var c = confCancelar; confCancelar = null; c(); }
      confAcao = aoConfirmar;
      confCancelar = aoCancelar || null;
      if (!confModal) {
        confModal = document.createElement('div');
        confModal.className = 'modal';
        confModal.hidden = true;
        confModal.setAttribute('aria-hidden', 'true');
        confModal.innerHTML = '<div class="modal-card conf-card">'
          + '<h3 class="conf-titulo"></h3>'
          + '<p class="texto-suave conf-sub">Essa ação não pode ser desfeita.</p>'
          + '<div class="modal-acoes">'
          + '<button type="button" class="btn btn-secundario btn-sm" data-fechar-modal>Cancelar</button>'
          + '<button type="button" class="btn btn-primario btn-sm conf-ok">Confirmar</button>'
          + '</div></div>';
        document.body.appendChild(confModal);
        confModal.addEventListener('click', function (ev) {
          var sim = ev.target.closest('.conf-ok');
          // Cancelar = botão Cancelar ou toque fora do card (o fechamento em si é do handler geral)
          if (!sim && !ev.target.closest('[data-fechar-modal]') && ev.target !== confModal) return;
          confModal.setAttribute('hidden', '');
          confModal.setAttribute('aria-hidden', 'true');
          var acao = confAcao, cancelar = confCancelar;
          confAcao = null; confCancelar = null;
          if (sim) { if (acao) acao(); } else if (cancelar) cancelar();
        });
      }
      confModal.querySelector('.conf-titulo').textContent = msg;
      var sub = confModal.querySelector('.conf-sub');
      sub.textContent = op.sub || 'Essa ação não pode ser desfeita.';
      var ok = confModal.querySelector('.conf-ok');
      var destrutivo = op.perigo != null ? !!op.perigo : /apagar|remover|excluir|recusar|inativar|encerrar/i.test(msg);
      ok.classList.toggle('conf-perigo', destrutivo);
      ok.textContent = op.ok || (/encerrar/i.test(msg) ? 'Sim, encerrar' : destrutivo ? 'Sim, remover' : 'Confirmar');
      confModal.hidden = false;
      confModal.setAttribute('aria-hidden', 'false');
    }
  })();

  /* ---------- Copiar texto (ex.: senha provisória na tela de usuário) ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copiar-texto]');
    if (!b) return;
    var texto = b.getAttribute('data-copiar-texto') || '';
    var aviso = b.getAttribute('data-copiar-aviso') || 'Copiado!';
    function feito() { toast(aviso); }
    function fallback() {
      var t = document.createElement('textarea'); t.value = texto; t.setAttribute('readonly', '');
      t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); feito(); } catch (x) { toast('Não foi possível copiar. Anote: ' + texto); }
      document.body.removeChild(t);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(feito).catch(fallback);
    else fallback();
  });

  /* ---------- Compositor "aberto" (Instagram/Twitter): ao escrever, escolher foto ou abrir enquete,
     aparecem as linhas Marcar pessoas / Localização / Presente. Volta a fechar depois de publicar. ---------- */
  (function () {
    var comp = document.querySelector('form.post-compositor');
    if (!comp) return;
    var ta = comp.querySelector('textarea[name="texto"]');
    function abrir() { comp.classList.add('aberto'); }
    function temConteudo() {
      if (ta && ta.value.trim()) return true;
      var arq = Array.prototype.some.call(comp.querySelectorAll('input[type="file"]'), function (i) { return i.files && i.files.length; });
      if (arq) return true;
      var enq = comp.querySelector('[data-enquete-builder]');
      return !!(enq && !enq.hidden);
    }
    if (ta) { ta.addEventListener('focus', abrir); ta.addEventListener('input', abrir); ta.addEventListener('pointerdown', abrir); }
    comp.addEventListener('change', function (e) { if (e.target.type === 'file') abrir(); });
    comp.addEventListener('click', function (e) { if (e.target.closest('[data-enquete-btn], [data-camera], [data-foto-btn]')) abrir(); });
    comp.addEventListener('reset', function () { setTimeout(function () { comp.classList.remove('aberto'); }, 0); });
    if (temConteudo()) abrir();
    // Atalho da galeria (compositor fechado): mesmo botão de foto do rodapé
    var rapida = comp.querySelector('[data-foto-rapida]');
    // Só abre a galeria: o compositor abre DEPOIS que a foto é escolhida (evento change);
    // se a pessoa cancelar a galeria, nada muda na tela (como no Instagram)
    if (rapida) rapida.addEventListener('click', function (e) {
      e.stopPropagation();
      var input = comp.querySelector('[data-foto]');
      if (!input) return;
      input.removeAttribute('capture');
      rapida.blur();
      input.click();
    });
    // Tocou e saiu sem escrever nem escolher nada: volta a ser uma linha só
    function temOpcoes() {
      var colab = comp.querySelector('[data-colab-id]'), local = comp.querySelector('[data-local-input]'), pres = comp.querySelector('[data-presente-input]'), doa = comp.querySelector('[data-doacao-input]');
      return !!((colab && colab.value) || (local && local.value) || (pres && pres.value) || (doa && doa.value));
    }
    comp.addEventListener('focusout', function () {
      setTimeout(function () {
        if (comp.contains(document.activeElement)) return;
        if (document.querySelector('.modal:not([hidden]), .cam-modal:not([hidden]), .cropper:not([hidden])')) return; // folha de marcar/local/câmera aberta
        if (!temConteudo() && !temOpcoes()) comp.classList.remove('aberto');
      }, 180);
    });
  })();

  /* ---------- Nota (Instagram Notes): prévia ao vivo, contador e sugestões ---------- */
  (function () {
    var form = document.querySelector('[data-nota-form]');
    if (!form) return;
    var inp = form.querySelector('[data-nota-input]');
    var prev = form.querySelector('[data-nota-previa]');
    var cont = form.querySelector('[data-nota-cont]');
    var enviar = form.querySelector('[data-nota-enviar]');
    var VAZIO = 'Compartilhe o que está pensando…';
    function atualizar() {
      var t = inp.value.replace(/\s+/g, ' ').trim();
      prev.textContent = t || VAZIO;
      prev.classList.toggle('vazia', !t);
      cont.textContent = inp.value.length + '/60';
      if (enviar) enviar.disabled = !t;
    }
    inp.addEventListener('input', atualizar);
    form.addEventListener('click', function (e) {
      var b = e.target.closest('[data-nota-sug]'); if (!b) return;
      inp.value = b.getAttribute('data-nota-sug'); atualizar(); inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    });
    var modal = document.getElementById('modal-nota');
    if (modal) new MutationObserver(function () {
      if (!modal.hidden && !window.matchMedia('(pointer: coarse)').matches) setTimeout(function () { inp.focus(); }, 60);
    }).observe(modal, { attributes: true, attributeFilter: ['hidden'] });
    atualizar();
  })();

  /* ---------- Modais (genérico: abrir/fechar por id) ---------- */
  function abrirModal(m) { if (m) { m.removeAttribute('hidden'); m.setAttribute('aria-hidden', 'false'); } }
  function fecharModal(m) { if (m) { m.setAttribute('hidden', ''); m.setAttribute('aria-hidden', 'true'); } }
  document.addEventListener('click', function (e) {
    var abrir = e.target.closest('[data-abrir-modal]');
    if (abrir) {
      abrirModal(document.getElementById(abrir.getAttribute('data-abrir-modal')));
      var fechaJunto = abrir.getAttribute('data-fechar-modal'); // mesmo botão abre um modal e fecha outro (menu → preferências)
      if (fechaJunto) fecharModal(document.getElementById(fechaJunto));
      return;
    }
    var fechar = e.target.closest('[data-fechar-modal]');
    if (fechar) {
      var id = fechar.getAttribute('data-fechar-modal');
      fecharModal(id ? document.getElementById(id) : fechar.closest('.modal'));
      return;
    }
    if (e.target.classList && e.target.classList.contains('modal')) fecharModal(e.target);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var abertos = document.querySelectorAll('.modal:not([hidden])');
      abertos.forEach(fecharModal);
    }
  });

  /* ---------- Sigilo: olhinho revela/oculta nome+foto do protegido (anti-espião) ---------- */
  (function () {
    // Todos os sigilos (lista + cabeçalho da conversa) andam JUNTOS:
    // revela um → revela todos; oculta um → oculta todos.
    function alternar(origem) {
      var revelar = origem ? !origem.classList.contains('revelado') : true;
      document.querySelectorAll('[data-sigilo]').forEach(function (b) { b.classList.toggle('revelado', revelar); });
    }
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-sigilo-toggle]');
      if (!t) return;
      e.preventDefault(); e.stopPropagation(); // não abre a conversa ao clicar no olho
      alternar(t.closest('[data-sigilo]'));
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = e.target && e.target.closest ? e.target.closest('[data-sigilo-toggle]') : null;
      if (!t) return;
      e.preventDefault();
      alternar(t.closest('[data-sigilo]'));
    });
  })();

  /* ---------- Central de notificações ----------
     Tempo real por SSE (com polling de reserva), toasts ricos deslizantes no topo
     (arrastáveis, com barra de tempo), som (WebAudio) e vibração, badge no sino,
     no título da aba e no ícone do app (PWA), página com abas/seções/remover/
     carregar mais, preferências por usuário e push via service worker. */
  (function () {
    var metaCsrf = document.querySelector('meta[name="csrf-token"]');
    var CSRF = metaCsrf ? metaCsrf.getAttribute('content') : '';
    var HEAD = { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Content-Type': 'application/json' };
    function post(url, body) {
      return fetch(url, { method: 'POST', headers: HEAD, body: JSON.stringify(body || {}) }).then(function (r) { return r.json(); });
    }
    function getJson(url) { return fetch(url, { headers: { 'X-Requested-With': 'fetch' } }).then(function (r) { return r.json(); }); }
    function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
    function inicial(nome) { return (String(nome || '').trim()[0] || '?').toUpperCase(); }

    var sino = document.querySelector('[data-abrir-notif]');
    var pagina = document.querySelector('[data-notif-pagina]');
    var painel = document.getElementById('painelNotif');
    if (!sino && !pagina) return; // só p/ usuário logado (participante)

    /* ---- Preferências (cache local para resposta imediata; o servidor manda) ---- */
    var PADRAO = { som: true, vibrar: true, banner: true, navegador: true, push: true, mensagens: true, social: true, aniversario: true, sistema: true };
    var prefs = Object.assign({}, PADRAO);
    try { var pc = JSON.parse(localStorage.getItem('notifPrefs') || 'null'); if (pc) Object.assign(prefs, pc); } catch (e) {}
    function guardarPrefs() { try { localStorage.setItem('notifPrefs', JSON.stringify(prefs)); } catch (e) {} }

    /* ---- Badge: sino, sidebar, título da aba e ícone do app ---- */
    var tituloBase = document.title.replace(/^\(\d+\)\s*/, '');
    var contagem = 0;
    var b0 = document.querySelector('.js-notif-badge');
    if (b0) contagem = parseInt(b0.textContent, 10) || 0;
    function setContagem(n) {
      contagem = Math.max(0, n | 0);
      document.querySelectorAll('.js-notif-badge').forEach(function (el) { if (contagem > 0) el.textContent = contagem; else el.remove(); });
      if (contagem > 0 && !document.querySelector('.js-notif-badge')) {
        var side = document.querySelector('.side-sino');
        if (side) { var s = document.createElement('span'); s.className = 'nav-badge js-notif-badge'; s.textContent = contagem; side.appendChild(s); }
        var topo = document.querySelector('.btn-sino');
        if (topo) { var t = document.createElement('span'); t.className = 'sino-badge js-notif-badge'; t.textContent = contagem; topo.appendChild(t); }
      }
      document.title = contagem > 0 ? '(' + contagem + ') ' + tituloBase : tituloBase;
      try { if (navigator.setAppBadge) { if (contagem > 0) navigator.setAppBadge(contagem); else navigator.clearAppBadge(); } } catch (e) {}
    }
    setContagem(contagem);
    function balancarSino() {
      document.querySelectorAll('.btn-sino, .side-sino').forEach(function (el) { el.classList.remove('tocando'); void el.offsetWidth; el.classList.add('tocando'); });
    }

    /* ---- HTML de um item (espelho do partial notifItem) ---- */
    function htmlAvatar(n) {
      var ic = n.icSvg || '';
      if (!n.temAtor) return '<span class="notif-av so-emoji"><span class="notif-tipo-grande cat-' + esc(n.categoria) + '">' + ic + '</span></span>';
      var av1 = n.ator_foto ? '<img src="' + esc(n.ator_foto) + '" alt="">' : esc(inicial(n.ator_nome));
      var dupla = !!n.ator2_nome;
      var h = '<span class="notif-av' + (dupla ? ' dupla' : '') + '">';
      if (dupla) h += '<span class="notif-av2">' + (n.ator2_foto ? '<img src="' + esc(n.ator2_foto) + '" alt="">' : esc(inicial(n.ator2_nome))) + '</span>';
      h += '<span class="notif-av1">' + av1 + '</span><span class="notif-emoji notif-tipo cat-' + esc(n.categoria) + '">' + ic + '</span></span>';
      return h;
    }
    function hrefDe(n) {
      var ids = (n.ids || [n.id]).join(',');
      return '/notificacoes/' + n.id + '/abrir' + (n.vezes ? '?ids=' + ids : '');
    }
    function htmlItem(n, tempo) {
      var ids = (n.ids || [n.id]).join(',');
      return '<div class="notif-item' + (n.lida ? '' : ' nova') + ' tipo-' + esc(n.tipo) + '" data-notif-id="' + n.id + '" data-notif-ids="' + ids + '">'
        + '<a class="notif-corpo" href="' + hrefDe(n) + '">' + htmlAvatar(n)
        + '<div class="notif-txt"><span class="notif-linha"><strong>' + esc(n.titulo) + '</strong> ' + esc(n.texto) + '</span>'
        + (n.detalhe ? '<span class="notif-detalhe">' + esc(n.detalhe) + '</span>' : '')
        + '<span class="notif-tempo">' + esc(tempo || 'agora') + '</span></div>'
        + (n.imagem ? '<span class="notif-thumb"><img src="' + esc(n.imagem) + '" alt=""></span>' : '')
        + (n.lida ? '' : '<span class="notif-dot"></span>') + '</a>'
        + '<button type="button" class="notif-x" data-notif-excluir aria-label="Remover notificação" title="Remover">'
        + '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button></div>';
    }
    function tempoRelJs(iso) {
      var d = new Date(iso);
      var seg = Math.floor((Date.now() - d.getTime()) / 1000);
      if (seg < 45) return 'agora';
      if (seg < 3600) return 'há ' + Math.floor(seg / 60) + ' min';
      if (seg < 86400) return 'há ' + Math.floor(seg / 3600) + ' h';
      if (seg < 604800) return 'há ' + Math.floor(seg / 86400) + ' d';
      return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2);
    }
    // Nova notificação entra no topo do painel do sino e da seção "Hoje" da página.
    function prependPainel(n) {
      var lista = document.querySelector('#painelNotif [data-notif-painel]');
      if (!lista) return;
      lista.querySelectorAll('.notif-pane').forEach(function (pane) {
        var f = pane.getAttribute('data-filtro');
        if (f !== 'todas' && f !== 'nao-lidas' && f !== n.categoria) return;
        inserirHoje(pane, n);
      });
    }
    function inserirNaPagina(n) {
      if (!pagina) return;
      var filtro = pagina.getAttribute('data-filtro') || 'todas';
      if (filtro !== 'todas' && filtro !== 'nao-lidas' && filtro !== n.categoria) return;
      var vazio = pagina.querySelector('[data-notif-vazio]'); if (vazio) vazio.hidden = true;
      var sec = pagina.querySelector('.notif-secao[data-secao="Hoje"]');
      if (!sec) {
        sec = document.createElement('section'); sec.className = 'notif-secao'; sec.setAttribute('data-secao', 'Hoje');
        sec.innerHTML = '<h3 class="notif-secao-titulo">Hoje</h3>';
        pagina.insertBefore(sec, pagina.firstChild);
      }
      sec.querySelector('.notif-secao-titulo').insertAdjacentHTML('afterend', htmlItem(n, 'agora'));
    }

    /* ---- Som (WebAudio, sem arquivo) e vibração ---- */
    var audioCtx = null;
    function prepararAudio() {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) { try { audioCtx = new AC(); } catch (e) { return; } }
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
    }
    ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { document.addEventListener(ev, prepararAudio, { passive: true }); });
    function tocarSom() {
      if (!audioCtx || audioCtx.state !== 'running') return;
      try {
        var t0 = audioCtx.currentTime;
        [[880, 0], [1174.66, 0.11]].forEach(function (nota) {
          var o = audioCtx.createOscillator(); var g = audioCtx.createGain();
          o.type = 'sine'; o.frequency.value = nota[0];
          g.gain.setValueAtTime(0.0001, t0 + nota[1]);
          g.gain.exponentialRampToValueAtTime(0.16, t0 + nota[1] + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + nota[1] + 0.34);
          o.connect(g); g.connect(audioCtx.destination);
          o.start(t0 + nota[1]); o.stop(t0 + nota[1] + 0.36);
        });
      } catch (e) {}
    }
    function vibrar() { try { if (navigator.vibrate) navigator.vibrate([50, 40, 80]); } catch (e) {} }

    /* ---- Toasts ricos: pilha no topo, barra de tempo, pausa no hover, arrastar p/ dispensar ---- */
    var pilha = null;
    var DURACAO = 6500;
    function fecharToast(el, rapido) {
      if (!el || el.classList.contains('saindo')) return;
      el.classList.add('saindo');
      setTimeout(function () { el.remove(); }, rapido ? 120 : 260);
    }
    function toastRico(n) {
      if (!pilha) { pilha = document.createElement('div'); pilha.className = 'ntoasts'; document.body.appendChild(pilha); }
      while (pilha.querySelectorAll('.ntoast:not(.saindo)').length >= 3) fecharToast(pilha.querySelector('.ntoast:not(.saindo)'), true);
      var el = document.createElement('div');
      el.className = 'ntoast';
      el.setAttribute('role', 'status');
      el.innerHTML = '<a class="ntoast-corpo" href="' + hrefDe(n) + '">' + htmlAvatar(n)
        + '<div class="ntoast-txt"><div class="ntoast-cab"><span class="ntoast-app">Anjo Secreto</span><span class="ntoast-tempo">agora</span></div>'
        + '<div class="ntoast-linha"><strong>' + esc(n.titulo) + '</strong> ' + esc(n.texto) + '</div>'
        + (n.detalhe ? '<div class="ntoast-detalhe">' + esc(n.detalhe) + '</div>' : '') + '</div>'
        + (n.imagem ? '<span class="notif-thumb"><img src="' + esc(n.imagem) + '" alt=""></span>' : '')
        + '</a><button type="button" class="ntoast-x" aria-label="Fechar">&times;</button>'
        + '<span class="ntoast-barra"><i></i></span>';
      pilha.appendChild(el);

      var barra = el.querySelector('.ntoast-barra i');
      var timer = null, restante = DURACAO, inicio = 0;
      function correr() {
        inicio = Date.now();
        barra.style.transitionDuration = restante + 'ms';
        barra.style.transform = 'scaleX(0)';
        timer = setTimeout(function () { fecharToast(el); }, restante);
      }
      function pausar() {
        if (!timer) return;
        clearTimeout(timer); timer = null;
        restante = Math.max(1200, restante - (Date.now() - inicio));
        var w = el.getBoundingClientRect().width || 1;
        var frac = barra.getBoundingClientRect().width / w;
        barra.style.transitionDuration = '0ms';
        barra.style.transform = 'scaleX(' + frac + ')';
      }
      requestAnimationFrame(function () { requestAnimationFrame(correr); });
      el.addEventListener('mouseenter', pausar);
      el.addEventListener('mouseleave', function () { if (!timer) correr(); });
      el.querySelector('.ntoast-x').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); fecharToast(el); });
      // Navegação manual (o pointer capture do arrasto engole o click do link)
      el.addEventListener('click', function (e) { e.preventDefault(); });

      var px = 0, py = 0, dx = 0, dy = 0, arrastando = false, moveu = false;
      el.addEventListener('pointerdown', function (e) {
        if (e.target.closest('.ntoast-x') || e.button > 0) return;
        arrastando = true; moveu = false; px = e.clientX; py = e.clientY; dx = dy = 0;
        pausar();
        try { el.setPointerCapture(e.pointerId); } catch (x) {}
        el.style.transition = 'none';
      });
      el.addEventListener('pointermove', function (e) {
        if (!arrastando) return;
        dx = e.clientX - px; dy = Math.min(0, e.clientY - py);
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moveu = true;
        el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
        el.style.opacity = String(Math.max(0.25, 1 - (Math.abs(dx) + Math.abs(dy)) / 220));
      });
      function soltar() {
        if (!arrastando) return;
        arrastando = false;
        if (Math.abs(dx) > 90 || dy < -50) { fecharToast(el, true); return; }
        el.style.transition = 'transform 0.3s var(--ease-spring), opacity 0.2s';
        el.style.transform = ''; el.style.opacity = '';
        if (!moveu) { fecharToast(el, true); window.location.href = hrefDe(n); return; }
        correr();
      }
      el.addEventListener('pointerup', soltar);
      el.addEventListener('pointercancel', soltar);
    }

    /* ---- Aviso do navegador (aba em segundo plano). Com push ativo neste aparelho,
       o service worker já cuida — evita duplicar. ---- */
    function pushAtivoAqui() { try { return !!localStorage.getItem('notifPushEndpoint'); } catch (e) { return false; } }
    function avisoNavegador(n) {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      if (pushAtivoAqui()) return;
      var titulo = n.titulo;
      var corpo = n.detalhe ? n.texto + ' · ' + n.detalhe : n.texto;
      var opts = { body: corpo, icon: n.ator_foto || '/img/icon-512.png', badge: '/img/icon-512.png', tag: 'anjo-' + n.id, data: { url: hrefDe(n) } };
      if (n.imagem) opts.image = n.imagem;
      try {
        if (navigator.serviceWorker && navigator.serviceWorker.controller) {
          navigator.serviceWorker.ready.then(function (reg) { reg.showNotification(titulo, opts); });
          return;
        }
        var nt = new Notification(titulo, opts);
        nt.onclick = function () { try { window.focus(); } catch (x) {} window.location.href = opts.data.url; nt.close(); };
      } catch (e) {}
    }

    /* ---- Receber uma notificação nova (SSE ou polling) ---- */
    var vistos = {};
    function receber(n, dados) {
      if (!n || vistos[n.id]) return;
      vistos[n.id] = 1;
      dados = dados || {};
      prependPainel(n);
      inserirNaPagina(n);
      setContagem(dados.count != null ? dados.count : contagem + 1);
      if (dados.silenciada) return;
      // Já está na conversa/post em questão: só atualiza o badge, sem alarde.
      if (n.link && window.location.pathname === n.link) return;
      var p = Object.assign({}, prefs, dados.prefs || {});
      balancarSino();
      if (p.banner) toastRico(n);
      if (p.som) tocarSom();
      if (p.vibrar) vibrar();
      if (document.hidden && p.navegador) avisoNavegador(n);
    }

    /* ---- Conexão: SSE em tempo real; polling de reserva se o SSE falhar ---- */
    var ultimaNotif = 0;
    document.querySelectorAll('[data-notif-id]').forEach(function (el) { ultimaNotif = Math.max(ultimaNotif, parseInt(el.getAttribute('data-notif-id'), 10) || 0); });
    var es = null, falhasSSE = 0, pollTimer = null;
    function conectar() {
      if (!window.EventSource || es) return;
      try { es = new EventSource('/notificacoes/stream'); } catch (e) { es = null; iniciarPolling(); return; }
      es.addEventListener('notificacao', function (ev) {
        try { var d = JSON.parse(ev.data); if (d.n && d.n.id > ultimaNotif) ultimaNotif = d.n.id; receber(d.n, d); } catch (e) {}
      });
      es.addEventListener('contagem', function (ev) { try { setContagem(JSON.parse(ev.data).count); } catch (e) {} });
      // Barramento: outros módulos (Direct, feed) escutam os eventos como 'sse:<nome>' no document
      ['dm', 'dm-lida', 'dm-tema', 'digitando', 'presenca', 'post-novo', 'post-video', 'grupo', 'adm-cadastro', 'arrecadacao'].forEach(function (nome) {
        es.addEventListener(nome, function (ev) {
          var d = null; try { d = JSON.parse(ev.data); } catch (e) {}
          document.dispatchEvent(new CustomEvent('sse:' + nome, { detail: d }));
        });
      });
      es.onopen = function () { falhasSSE = 0; if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } window.__sseOn = true; document.dispatchEvent(new CustomEvent('sse:reconectou')); };
      es.onerror = function () { falhasSSE++; if (falhasSSE >= 4) { try { es.close(); } catch (e) {} es = null; iniciarPolling(); } };
    }
    function checar() {
      if (document.hidden) return;
      getJson('/notificacoes/novas?ultima=' + ultimaNotif).then(function (d) {
        setContagem(d.count);
        if (ultimaNotif > 0 && d.novas && d.novas.length) d.novas.slice().reverse().forEach(function (n) { receber(n, { count: d.count }); });
        if (d.ultima) ultimaNotif = Math.max(ultimaNotif, d.ultima);
      }).catch(function () {});
    }
    function iniciarPolling() { if (pollTimer) return; pollTimer = setInterval(checar, 30000); }
    if (window.EventSource) conectar(); else iniciarPolling();
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (!es && window.EventSource) { falhasSSE = 0; conectar(); }
      checar();
    });

    /* ---- Sino: abrir marca tudo como lido; ao fechar, tira o destaque ---- */
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-abrir-notif]');
      if (!b) return;
      if ('Notification' in window && Notification.permission === 'default' && prefs.navegador) {
        try { Notification.requestPermission().then(sincronizarPush); } catch (x) {}
      }
      if (contagem <= 0) return;
      post('/notificacoes/ler-todas').catch(function () {});
      setContagem(0);
    });
    if (painel) {
      new MutationObserver(function () {
        if (!painel.hidden) return;
        painel.querySelectorAll('.notif-item.nova').forEach(function (el) { el.classList.remove('nova'); var d = el.querySelector('.notif-dot'); if (d) d.remove(); });
      }).observe(painel, { attributes: true, attributeFilter: ['hidden'] });
    }

    /* ---- Ações: remover, limpar tudo, carregar mais, abrir preferências pelo sino ---- */
    function verificarVazio() {
      if (pagina) {
        pagina.querySelectorAll('.notif-secao').forEach(function (s) { if (!s.querySelector('.notif-item') && !s.hasAttribute('data-notif-mais-lista')) s.remove(); });
        var maisLista = pagina.querySelector('[data-notif-mais-lista]');
        if (maisLista && !maisLista.querySelector('.notif-item')) maisLista.hidden = true;
        var vazio = pagina.querySelector('[data-notif-vazio]');
        if (vazio) vazio.hidden = !!pagina.querySelector('.notif-item');
        if (!pagina.querySelector('.notif-item')) { var lim = document.querySelector('[data-notif-limpar]'); if (lim) lim.remove(); }
      }
      document.querySelectorAll('#painelNotif .notif-pane').forEach(function (pane) {
        pane.querySelectorAll('.notif-secao').forEach(function (s) { if (!s.querySelector('.notif-item')) s.remove(); });
        if (!pane.querySelector('.notif-item') && !pane.querySelector('.notif-vazio')) pane.innerHTML = htmlVazio(pane.getAttribute('data-filtro'));
      });
    }
    function carregarMais(btn) {
      btn.disabled = true; btn.textContent = 'Carregando…';
      var ultima = pagina.getAttribute('data-ultima') || '0', filtro = pagina.getAttribute('data-filtro') || 'todas';
      getJson('/notificacoes/lista?filtro=' + encodeURIComponent(filtro) + '&antes=' + encodeURIComponent(ultima)).then(function (d) {
        var alvo = pagina.querySelector('[data-notif-mais-lista]');
        if (d.itens && d.itens.length) {
          alvo.hidden = false;
          d.itens.forEach(function (n) { alvo.insertAdjacentHTML('beforeend', htmlItem(n, tempoRelJs(n.criado_em))); });
          pagina.setAttribute('data-ultima', d.ultimaId);
        }
        if (d.temMais) { btn.disabled = false; btn.textContent = 'Carregar mais'; pagina.appendChild(btn); } else btn.remove();
      }).catch(function () { btn.disabled = false; btn.textContent = 'Carregar mais'; });
    }
    document.addEventListener('click', function (e) {
      var x = e.target.closest('[data-notif-excluir]');
      if (x) {
        e.preventDefault(); e.stopPropagation();
        var item = x.closest('.notif-item');
        var id = item.getAttribute('data-notif-id'), ids = item.getAttribute('data-notif-ids');
        // O mesmo item pode estar no painel E na página: some dos dois.
        document.querySelectorAll('.notif-item[data-notif-id="' + id + '"]').forEach(function (el) {
          el.classList.add('saindo');
          setTimeout(function () { el.remove(); verificarVazio(); }, 220);
        });
        post('/notificacoes/' + id + '/excluir', { ids: ids }).then(function (d) { if (d && d.count != null) setContagem(d.count); }).catch(function () {});
        return;
      }
      var lim = e.target.closest('[data-notif-limpar]');
      if (lim) {
        if (lim.getAttribute('data-confirma') !== '1' && lim.hasAttribute('data-confirma-icone')) {
          lim.setAttribute('data-confirma', '1'); lim.classList.add('confirmando');
          toast('Toque de novo para limpar tudo');
          setTimeout(function () { lim.removeAttribute('data-confirma'); lim.classList.remove('confirmando'); }, 4000);
          return;
        }
        if (lim.getAttribute('data-confirma') !== '1') {
          lim.setAttribute('data-confirma', '1');
          lim.setAttribute('data-txt', lim.textContent);
          lim.textContent = 'Confirmar: limpar tudo?';
          setTimeout(function () { if (lim.getAttribute('data-confirma') === '1') { lim.removeAttribute('data-confirma'); lim.textContent = lim.getAttribute('data-txt'); } }, 4000);
          return;
        }
        lim.disabled = true;
        post('/notificacoes/limpar').then(function () {
          document.querySelectorAll('.notif-item').forEach(function (el) { el.remove(); });
          var m = document.querySelector('[data-notif-mais]'); if (m) m.remove();
          setContagem(0); verificarVazio(); lim.remove();
          toast('Notificações limpas');
        }).catch(function () { lim.disabled = false; });
        return;
      }
      var mais = e.target.closest('[data-notif-mais]');
      if (mais && pagina) { carregarMais(mais); return; }
      // Engrenagem dentro do painel do sino: fecha o painel ao abrir as preferências
      var eng = e.target.closest('#painelNotif [data-abrir-modal="notifPrefs"]');
      if (eng && painel) { painel.setAttribute('hidden', ''); painel.setAttribute('aria-hidden', 'true'); }
    });

    /* ---- Seções por dia (espelho do servidor), vazio com ícone, inserir no "Hoje" ---- */
    var SVG_SINO = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>';
    function diaJs(d) { return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
    function secionarJs(itens) {
      var agora = new Date(), hoje = diaJs(agora), ontem = diaJs(new Date(agora.getTime() - 86400000)), semana = agora.getTime() - 7 * 86400000;
      var g = { 'Hoje': [], 'Ontem': [], 'Esta semana': [], 'Anteriores': [] };
      (itens || []).forEach(function (n) {
        var d = new Date(n.criado_em), dia = diaJs(d);
        if (dia === hoje) g['Hoje'].push(n); else if (dia === ontem) g['Ontem'].push(n);
        else if (d.getTime() > semana) g['Esta semana'].push(n); else g['Anteriores'].push(n);
      });
      return Object.keys(g).filter(function (k) { return g[k].length; }).map(function (k) { return { rotulo: k, itens: g[k] }; });
    }
    function htmlSecao(rotulo, itens) {
      return '<section class="notif-secao" data-secao="' + rotulo + '"><h3 class="notif-secao-titulo">' + rotulo + '</h3>'
        + itens.map(function (n) { return htmlItem(n, tempoRelJs(n.criado_em)); }).join('') + '</section>';
    }
    function htmlSecoes(itens) { return secionarJs(itens).map(function (s) { return htmlSecao(s.rotulo, s.itens); }).join(''); }
    function textoVazio(filtro) {
      if (filtro === 'nao-lidas') return 'Você está em dia!<br>Nenhuma notificação não lida.';
      if (filtro === 'todas') return 'Nenhuma notificação por enquanto.<br>Quando alguém curtir, comentar ou te mandar mensagem, aparece aqui.';
      return 'Nada por aqui ainda.';
    }
    function htmlVazio(filtro) { return '<div class="notif-vazio">' + SVG_SINO + '<div>' + textoVazio(filtro) + '</div></div>'; }
    function anexarItens(pane, itens) {
      secionarJs(itens).forEach(function (s) {
        var sec = pane.querySelector('.notif-secao[data-secao="' + s.rotulo + '"]');
        if (!sec) { pane.insertAdjacentHTML('beforeend', htmlSecao(s.rotulo, [])); sec = pane.lastElementChild; }
        sec.insertAdjacentHTML('beforeend', s.itens.map(function (n) { return htmlItem(n, tempoRelJs(n.criado_em)); }).join(''));
      });
    }
    function inserirHoje(pane, n) {
      if (pane.querySelector('.notif-item[data-notif-id="' + n.id + '"]')) return;
      var vazio = pane.querySelector('.notif-vazio'); if (vazio) vazio.remove();
      var sec = pane.querySelector('.notif-secao[data-secao="Hoje"]');
      if (!sec) { pane.insertAdjacentHTML('afterbegin', htmlSecao('Hoje', [])); sec = pane.firstElementChild; }
      sec.querySelector('.notif-secao-titulo').insertAdjacentHTML('afterend', htmlItem(n, 'agora'));
    }

    /* ---- Painel do coração: tela cheia no celular, filtros sem recarregar, rolagem infinita,
       o voltar do celular fecha ---- */
    var painelLista = painel ? painel.querySelector('[data-notif-painel]') : null;
    var chips = painel ? painel.querySelector('[data-notif-chips]') : null;
    if (painel && painelLista && chips) {
      var panes = {}, novasAoAbrir = {};
      var p0 = painelLista.querySelector('.notif-pane'); if (p0) panes.todas = p0;
      var paneDe = function (filtro) {
        if (!panes[filtro]) {
          var p = document.createElement('div'); p.className = 'notif-pane'; p.setAttribute('data-filtro', filtro); p.hidden = true;
          painelLista.appendChild(p); panes[filtro] = p;
        }
        return panes[filtro];
      };
      var carregarPane = function (filtro, mais) {
        var pane = paneDe(filtro);
        if (pane.__carregando || (mais && !pane.__temMais)) return;
        pane.__carregando = true;
        if (!mais && !pane.__pronto) painelLista.classList.add('carregando');
        var url = '/notificacoes/lista?filtro=' + encodeURIComponent(filtro) + (mais ? '&antes=' + encodeURIComponent(pane.__ultima || 0) : '');
        getJson(url).then(function (d) {
          var itens = d.itens || [];
          if (!mais) { pane.innerHTML = itens.length ? htmlSecoes(itens) : htmlVazio(filtro); pane.__pronto = true; }
          else anexarItens(pane, itens);
          // o que era novo quando o painel abriu continua destacado até fechar
          Object.keys(novasAoAbrir).forEach(function (id) { var el = pane.querySelector('.notif-item[data-notif-id="' + id + '"]'); if (el) el.classList.add('nova'); });
          pane.__ultima = d.ultimaId; pane.__temMais = !!d.temMais;
        }).catch(function () {}).then(function () { pane.__carregando = false; painelLista.classList.remove('carregando'); });
      };
      var mostrarPane = function (filtro) {
        Object.keys(panes).forEach(function (k) { panes[k].hidden = k !== filtro; });
        var p = paneDe(filtro); p.hidden = false;
        chips.querySelectorAll('.notif-chip').forEach(function (c) { c.classList.toggle('ativo', c.getAttribute('data-filtro') === filtro); });
        painelLista.scrollTop = 0;
        if (!p.__pronto) carregarPane(filtro, false);
      };
      chips.addEventListener('click', function (e) { var c = e.target.closest('.notif-chip'); if (c) mostrarPane(c.getAttribute('data-filtro')); });
      painelLista.addEventListener('scroll', function () {
        if (painelLista.scrollTop + painelLista.clientHeight < painelLista.scrollHeight - 300) return;
        var at = chips.querySelector('.notif-chip.ativo');
        carregarPane(at ? at.getAttribute('data-filtro') : 'todas', true);
      }, { passive: true });
      var mobilePn = window.matchMedia('(max-width: 899px)');
      new MutationObserver(function () {
        if (!painel.hidden) {
          novasAoAbrir = {};
          painel.querySelectorAll('.notif-item.nova').forEach(function (el) { novasAoAbrir[el.getAttribute('data-notif-id')] = 1; });
          if (!panes.todas.__pronto) carregarPane('todas', false);
          if (mobilePn.matches && !(history.state && history.state.notifPainel)) { try { history.pushState({ notifPainel: 1 }, ''); } catch (x) {} }
        } else if (history.state && history.state.notifPainel) {
          try { history.back(); } catch (x) {}
        }
      }).observe(painel, { attributes: true, attributeFilter: ['hidden'] });
      window.addEventListener('popstate', function (e) {
        if (!painel.hidden && !(e.state && e.state.notifPainel)) { painel.setAttribute('hidden', ''); painel.setAttribute('aria-hidden', 'true'); }
      });
    }

    /* ---- Página: filtros sem recarregar + "carregar mais" sozinho ao chegar no fim ---- */
    if (pagina) {
      var ioMais = ('IntersectionObserver' in window) ? new IntersectionObserver(function (ents) {
        ents.forEach(function (en) { if (en.isIntersecting && !en.target.disabled && document.body.contains(en.target)) carregarMais(en.target); });
      }, { rootMargin: '300px 0px' }) : null;
      var observarMais = function () { var b = pagina.querySelector('[data-notif-mais]'); if (b && ioMais) ioMais.observe(b); };
      observarMais();
      document.addEventListener('click', function (e) {
        var a = e.target.closest('.notif-tabs a.notif-tab');
        if (!a || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        if (a.classList.contains('ativo')) return;
        var filtro = new URL(a.href, location.origin).searchParams.get('filtro') || 'todas';
        document.querySelectorAll('.notif-tabs .notif-tab').forEach(function (t) { t.classList.toggle('ativo', t === a); });
        pagina.classList.add('trocando');
        getJson('/notificacoes/lista?filtro=' + encodeURIComponent(filtro)).then(function (d) {
          var itens = d.itens || [];
          pagina.innerHTML = htmlSecoes(itens)
            + '<div class="notif-vazio" data-notif-vazio' + (itens.length ? ' hidden' : '') + '>' + SVG_SINO + '<div>' + textoVazio(filtro) + '</div></div>'
            + '<div class="notif-secao notif-secao-mais" hidden data-notif-mais-lista><h3 class="notif-secao-titulo">Mais antigas</h3></div>'
            + (d.temMais ? '<button type="button" class="notif-mais" data-notif-mais>Carregar mais</button>' : '');
          pagina.setAttribute('data-filtro', filtro);
          pagina.setAttribute('data-ultima', d.ultimaId || 0);
          try { history.replaceState(history.state, '', '/notificacoes' + (filtro === 'todas' ? '' : '?filtro=' + filtro)); } catch (x) {}
          observarMais();
        }).catch(function () { location.href = a.href; }).then(function () { pagina.classList.remove('trocando'); });
      });
    }
    // Voltar da página: para onde a pessoa estava (se veio de dentro do app)
    document.addEventListener('click', function (e) {
      var v = e.target.closest('[data-notif-voltar]');
      if (!v || e.metaKey || e.ctrlKey) return;
      if (history.length > 1 && document.referrer.indexOf(location.origin) === 0) { e.preventDefault(); history.back(); }
    });

    /* ---- Arrastar para a esquerda remove (toque), como nos apps ---- */
    var sw = null;
    document.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      var item = e.target.closest('.notif-item');
      if (!item || e.target.closest('.notif-x')) return;
      sw = { it: item, x0: e.clientX, y0: e.clientY, dx: 0, decidido: false, corpo: item.querySelector('.notif-corpo') };
    }, { passive: true });
    document.addEventListener('pointermove', function (e) {
      if (!sw) return;
      var dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
      if (!sw.decidido) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        sw.decidido = true;
        if (!(Math.abs(dx) > Math.abs(dy) * 1.3 && dx < 0)) { sw = null; return; }
        sw.it.classList.add('arrastando');
      }
      sw.dx = Math.min(0, dx);
      sw.corpo.style.transform = 'translateX(' + sw.dx + 'px)';
      sw.it.classList.toggle('vai-remover', sw.dx < -90);
    }, { passive: true });
    function soltarSw() {
      if (!sw) return;
      var s = sw; sw = null;
      if (!s.decidido) return;
      s.it.__arrastou = true; setTimeout(function () { s.it.__arrastou = false; }, 400);
      if (s.dx < -90) {
        s.corpo.style.transition = 'transform 0.18s ease'; s.corpo.style.transform = 'translateX(-100%)';
        var x = s.it.querySelector('[data-notif-excluir]'); if (x) setTimeout(function () { x.click(); }, 120);
      } else {
        s.corpo.style.transition = 'transform 0.2s ease'; s.corpo.style.transform = '';
        setTimeout(function () { s.corpo.style.transition = ''; s.it.classList.remove('arrastando', 'vai-remover'); }, 220);
      }
    }
    document.addEventListener('pointerup', soltarSw);
    document.addEventListener('pointercancel', function () { if (sw && sw.decidido) { sw.dx = 0; } soltarSw(); });
    document.addEventListener('click', function (e) {
      var item = e.target.closest('.notif-item');
      if (item && item.__arrastou && !e.target.closest('[data-notif-excluir]')) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    /* ---- Preferências (modal) + push (service worker) ---- */
    var prefsModal = document.querySelector('[data-notif-prefs]');
    var estadoEl = prefsModal && prefsModal.querySelector('[data-push-estado]');
    var btnAtivar = prefsModal && prefsModal.querySelector('[data-push-ativar]');
    var btnDesativar = prefsModal && prefsModal.querySelector('[data-push-desativar]');
    var chavePush = null, pushDisponivel = false;

    function suportePush() { return !!(window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window); }
    function estado(txt, classe) { if (!estadoEl) return; estadoEl.textContent = txt; estadoEl.className = 'prefs-estado' + (classe ? ' ' + classe : ''); }
    function aplicarPrefsUI() {
      if (!prefsModal) return;
      prefsModal.querySelectorAll('[data-pref]').forEach(function (i) { i.checked = prefs[i.getAttribute('data-pref')] !== false; });
    }
    function carregarPrefs() {
      return getJson('/notificacoes/preferencias').then(function (d) {
        if (d.prefs) { Object.assign(prefs, d.prefs); guardarPrefs(); aplicarPrefsUI(); }
        pushDisponivel = !!(d.push && d.push.disponivel);
        chavePush = d.push ? d.push.chave : null;
      }).catch(function () {});
    }
    function b64ToU8(b64) {
      var pad = '='.repeat((4 - b64.length % 4) % 4);
      var s = (b64 + pad).replace(/-/g, '+').replace(/_/g, '/');
      var raw = atob(s); var arr = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
      return arr;
    }
    function atualizarEstadoPush() {
      if (!prefsModal) return;
      btnAtivar.hidden = true; btnDesativar.hidden = true;
      if (!('Notification' in window)) {
        return estado('Este navegador não mostra notificações. No iPhone, adicione o app à Tela de Início (Compartilhar › Tela de Início) e abra por lá.', 'erro');
      }
      if (Notification.permission === 'denied') {
        return estado('Bloqueadas nas configurações do navegador. Libere em "Configurações do site › Notificações" e volte aqui.', 'erro');
      }
      if (!suportePush()) {
        if (Notification.permission === 'granted') {
          return estado('Avisos ativos enquanto o app estiver aberto (cartão na tela, som, vibração e aviso do navegador em segundo plano). Para receber com o app fechado, o sistema precisa estar em HTTPS.', 'ok');
        }
        btnAtivar.hidden = false; btnAtivar.textContent = 'Permitir avisos do navegador';
        return estado('Sem HTTPS, este aparelho avisa enquanto o app estiver aberto (cartão na tela, som e vibração). Permita os avisos do navegador para ser avisado também em segundo plano.');
      }
      if (!pushDisponivel) return estado('Push indisponível no servidor no momento.', 'erro');
      navigator.serviceWorker.getRegistration('/').then(function (reg) { return reg ? reg.pushManager.getSubscription() : null; }).then(function (sub) {
        if (sub) {
          estado('Ativas neste aparelho ✓ Você recebe mesmo com o app fechado.', 'ok');
          btnDesativar.hidden = false;
          try { localStorage.setItem('notifPushEndpoint', sub.endpoint); } catch (e) {}
        } else {
          estado('Receba avisos neste aparelho mesmo com o app fechado.');
          btnAtivar.hidden = false; btnAtivar.textContent = 'Ativar notificações';
        }
      }).catch(function () { estado('Não foi possível verificar o estado do push.', 'erro'); });
    }
    // A inscrição do aparelho foi feita com a MESMA chave VAPID do servidor? (se as chaves
    // foram regeneradas, a antiga não entrega mais nada — tem que reinscrever)
    function chaveBate(sub) {
      try {
        var k = sub && sub.options && sub.options.applicationServerKey;
        if (!k || !chavePush) return true;
        var a = new Uint8Array(k), b = b64ToU8(chavePush);
        if (a.length !== b.length) return false;
        for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
      } catch (e) { return true; }
    }
    function inscreverPush() {
      if (!chavePush) return Promise.resolve(false);
      return navigator.serviceWorker.register('/sw.js').then(function () { return navigator.serviceWorker.ready; }).then(function (reg) {
        return reg.pushManager.getSubscription().then(function (sub) {
          var nova = function () { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(chavePush) }); };
          if (sub && !chaveBate(sub)) return sub.unsubscribe().then(nova, nova);
          return sub || nova();
        });
      }).then(function (sub) {
        return post('/notificacoes/push/inscrever', { subscription: sub.toJSON() }).then(function (d) {
          if (d.ok) { try { localStorage.setItem('notifPushEndpoint', sub.endpoint); } catch (e) {} }
          return !!d.ok;
        });
      }).catch(function (e) { console.warn('[push]', e); return false; });
    }
    function ativarPush() {
      prepararAudio();
      if (!('Notification' in window)) return;
      var pedir = function () {
        try { return Promise.resolve(Notification.requestPermission()); } catch (e) { return new Promise(function (res) { Notification.requestPermission(res); }); }
      };
      pedir().then(function (perm) {
        if (perm !== 'granted') { atualizarEstadoPush(); return; }
        if (!suportePush()) { atualizarEstadoPush(); toast('Avisos do navegador ativados'); return; }
        var pronto = chavePush ? Promise.resolve() : carregarPrefs();
        return pronto.then(inscreverPush).then(function (ok) {
          atualizarEstadoPush();
          toast(ok ? 'Notificações ativadas neste aparelho' : 'Não foi possível ativar o push');
        });
      }).catch(function () { atualizarEstadoPush(); });
    }
    function desativarPush() {
      navigator.serviceWorker.getRegistration('/').then(function (reg) { return reg ? reg.pushManager.getSubscription() : null; }).then(function (sub) {
        if (!sub) return;
        var endpoint = sub.endpoint;
        return sub.unsubscribe().then(function () { return post('/notificacoes/push/cancelar', { endpoint: endpoint }); });
      }).then(function () {
        try { localStorage.removeItem('notifPushEndpoint'); } catch (e) {}
        atualizarEstadoPush(); toast('Push desativado neste aparelho');
      }).catch(function () { atualizarEstadoPush(); });
    }
    // Ao carregar (1x por sessão): mantém a inscrição deste aparelho viva no servidor.
    function sincronizarPush() {
      if (!suportePush() || Notification.permission !== 'granted' || !prefs.push) return;
      try { if (sessionStorage.getItem('pushSync')) return; sessionStorage.setItem('pushSync', '1'); } catch (e) {}
      navigator.serviceWorker.register('/sw.js').then(function () { return navigator.serviceWorker.ready; })
        .then(function (reg) { return reg.pushManager.getSubscription(); })
        .then(function (sub) {
          return carregarPrefs().then(function () {
            if (sub && chaveBate(sub)) return post('/notificacoes/push/inscrever', { subscription: sub.toJSON() }).then(function () { try { localStorage.setItem('notifPushEndpoint', sub.endpoint); } catch (e) {} });
            return inscreverPush(); // sem inscrição ou chave trocada: (re)inscreve
          });
        }).catch(function () {});
    }
    sincronizarPush();

    if (prefsModal) {
      aplicarPrefsUI();
      var modalPrefs = prefsModal.closest('.modal');
      new MutationObserver(function () { if (!modalPrefs.hidden) carregarPrefs().then(atualizarEstadoPush); })
        .observe(modalPrefs, { attributes: true, attributeFilter: ['hidden'] });
      prefsModal.addEventListener('change', function (e) {
        var i = e.target.closest('[data-pref]'); if (!i) return;
        var k = i.getAttribute('data-pref');
        prefs[k] = i.checked; guardarPrefs();
        post('/notificacoes/preferencias', prefs).catch(function () {});
        if (k === 'som' && i.checked) { prepararAudio(); setTimeout(tocarSom, 60); }
        if (k === 'vibrar' && i.checked) vibrar();
      });
      prefsModal.querySelector('[data-notif-testar]').addEventListener('click', function (ev) {
        var btn = ev.currentTarget; btn.disabled = true; prepararAudio();
        post('/notificacoes/testar').then(function () { toast('Teste enviado.'); }).catch(function () { toast('Não foi possível enviar'); })
          .then(function () { setTimeout(function () { btn.disabled = false; }, 1500); });
      });
      btnAtivar.addEventListener('click', ativarPush);
      btnDesativar.addEventListener('click', desativarPush);
    }
  })();

  /* ---------- Aniversário: modal 1x por dia + "Presentear" ---------- */
  (function () {
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-toggle-gostos]');
      if (!t) return;
      var g = t.closest('.aniv-pessoa').querySelector('.aniv-gostos');
      if (g) g.hidden = !g.hidden;
    });
    var av = document.getElementById('modalAniversario');
    if (!av) return;
    var chave = 'anivVisto_' + (av.getAttribute('data-dia') || '');
    var visto = false;
    try { visto = !!sessionStorage.getItem(chave); } catch (e) {}
    if (!visto) {
      aposTour(function () {
        window.setTimeout(function () {
          if (window.__roletaAtiva) return; // a roleta tem prioridade; o aniversário aparece na próxima
          abrirModal(av);
          try { sessionStorage.setItem(chave, '1'); } catch (e) {}
        }, 1400);
      });
    }
  })();

  /* ---------- Roleta: modal que revela o protegido girando os nomes ---------- */
  (function () {
    var modal = document.getElementById('modalRoleta');
    if (!modal) return;
    var palco = modal.querySelector('[data-roleta-palco]');
    var resultado = modal.querySelector('[data-roleta-resultado]');
    var display = modal.querySelector('[data-roleta-display]');
    if (!palco || !resultado || !display) return;

    // "Já vi" fica no banco (o servidor nem manda a roleta para quem já viu, em qualquer aparelho).
    // Quem já tinha visto neste navegador (marca antiga, ou o aviso ao servidor falhou sem internet)
    // só avisa o servidor, sem rever.
    var chave = 'roletaVista_' + modal.getAttribute('data-camp');
    var metaCsrfRol = document.querySelector('meta[name="csrf-token"]');
    var CSRF_ROL = metaCsrfRol ? metaCsrfRol.getAttribute('content') : '';
    var avisada = false;
    function marcarVista() {
      if (avisada) return; avisada = true;
      try { localStorage.setItem(chave, '1'); } catch (e) {}
      fetch('/participante/roleta/vista', { method: 'POST', keepalive: true, headers: { 'X-CSRF-Token': CSRF_ROL, 'X-Requested-With': 'fetch' } }).catch(function () {});
    }
    var jaViu = false;
    try { jaViu = !!localStorage.getItem(chave); } catch (e) {}
    if (jaViu) { marcarVista(); return; }

    var alvo = (modal.getAttribute('data-alvo') || '').trim();
    if (!alvo) return;
    var nomes = ((modal.querySelector('[data-roleta-nomes]') || {}).textContent || '')
      .split('|').map(function (s) { return s.trim(); }).filter(Boolean);

    window.__roletaAtiva = true; // dá prioridade sobre o modal de aniversário

    // Só marca como "vista" quando a pessoa INTERAGE (fecha, X, clica fora, Esc, ou vai ver
    // o que o protegido gosta). Se fechar o navegador sem clicar, aparece de novo.
    modal.addEventListener('click', function (e) {
      if (e.target.closest('[data-fechar-modal]') || e.target.closest('.aniv-acoes a') || e.target === modal) marcarVista();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) marcarVista(); });

    function revelar() { palco.hidden = true; resultado.hidden = false; resultado.classList.add('roleta-revela'); }

    function girar() {
      if (nomes.length < 2) {
        display.textContent = alvo; display.classList.add('roleta-batido');
        window.setTimeout(revelar, 850); return;
      }
      var tempo = 0, dur = 2600, intervalo = 55;
      function passo() {
        display.textContent = nomes[Math.floor(Math.random() * nomes.length)];
        tempo += intervalo;
        if (tempo < dur) {
          var p = tempo / dur;
          intervalo = 55 + p * p * 300; // vai desacelerando
          window.setTimeout(passo, intervalo);
        } else {
          display.textContent = alvo;
          display.classList.add('roleta-batido');
          window.setTimeout(revelar, 850);
        }
      }
      window.setTimeout(passo, 400);
    }

    aposTour(function () { window.setTimeout(function () { abrirModal(modal); girar(); }, 700); });
  })();

  /* ---------- Cropper genérico: círculo (avatar) ou quadrado (galeria) ----------
     Um único palco de recorte compartilhado; quem abre passa um callback que
     recebe o blob recortado (ou null se cancelou). */
  var Cropper = (function () {
    var cropper = document.getElementById('cropper');
    var palco = document.getElementById('cropperPalco');
    var cimg = document.getElementById('cropperImg');
    var zoom = document.getElementById('cropperZoom');
    var mascara = document.querySelector('.cropper-circulo');
    var titulo = document.querySelector('.cropper-titulo');
    if (!cropper || !palco || !cimg || !zoom) return null;

    var D = 280, natW = 0, natH = 0, base = 1, s = 1, tx = 0, ty = 0;
    var arrastando = false, px = 0, py = 0, urlAtual = null, aoFechar = null;

    function aplicar() { cimg.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')'; }
    function limitar() {
      var w = natW * s, h = natH * s;
      tx = Math.min(0, Math.max(D - w, tx));
      ty = Math.min(0, Math.max(D - h, ty));
    }
    function definirZoom(z) {
      var novo = base * z, cx = D / 2, cy = D / 2;
      var sx = (cx - tx) / s, sy = (cy - ty) / s;
      s = novo; tx = cx - sx * s; ty = cy - sy * s;
      limitar(); aplicar();
    }
    function abrir(file, opcoes, onDone) {
      opcoes = opcoes || {};
      aoFechar = onDone || null;
      if (mascara) mascara.classList.toggle('quadrado', opcoes.formato === 'quadrado');
      if (titulo) titulo.textContent = opcoes.titulo || 'Ajuste sua foto';
      if (urlAtual) URL.revokeObjectURL(urlAtual);
      urlAtual = URL.createObjectURL(file);
      cimg.onload = function () {
        natW = cimg.naturalWidth; natH = cimg.naturalHeight;
        base = Math.max(D / natW, D / natH);
        zoom.value = 1; s = base;
        tx = (D - natW * s) / 2; ty = (D - natH * s) / 2;
        limitar(); aplicar();
        cropper.hidden = false;
      };
      cimg.src = urlAtual;
    }
    function terminar(blob) {
      cropper.hidden = true;
      var cb = aoFechar; aoFechar = null;
      if (cb) cb(blob);
    }

    palco.addEventListener('pointerdown', function (e) { arrastando = true; px = e.clientX; py = e.clientY; try { palco.setPointerCapture(e.pointerId); } catch (x) {} });
    palco.addEventListener('pointermove', function (e) { if (!arrastando) return; tx += e.clientX - px; ty += e.clientY - py; px = e.clientX; py = e.clientY; limitar(); aplicar(); });
    palco.addEventListener('pointerup', function () { arrastando = false; });
    palco.addEventListener('pointercancel', function () { arrastando = false; });
    palco.addEventListener('wheel', function (e) {
      e.preventDefault();
      var z = parseFloat(zoom.value) + (e.deltaY < 0 ? 0.12 : -0.12);
      z = Math.min(3, Math.max(1, z)); zoom.value = z.toFixed(2); definirZoom(z);
    }, { passive: false });
    zoom.addEventListener('input', function () { definirZoom(parseFloat(this.value)); });

    document.getElementById('cropperCancelar').addEventListener('click', function () { terminar(null); });
    document.getElementById('cropperConfirmar').addEventListener('click', function () {
      var out = 400;
      var canvas = document.createElement('canvas'); canvas.width = out; canvas.height = out;
      var ctx = canvas.getContext('2d');
      var sx = (0 - tx) / s, sy = (0 - ty) / s, sSize = D / s;
      ctx.drawImage(cimg, sx, sy, sSize, sSize, 0, 0, out, out);
      canvas.toBlob(function (blob) { terminar(blob); }, 'image/jpeg', 0.9);
    });

    return { abrir: abrir };
  })();

  /* ---------- Foto de perfil: recorte circular ----------
     Na tela Editar perfil ([data-ed-form]) a foto recortada já é enviada na hora e todas as
     fotos minhas na página trocam juntas. Nas outras telas, vai junto com o formulário. */
  (function () {
    var inpFoto = document.getElementById('foto_perfil');
    if (!inpFoto) return;
    var edForm = inpFoto.closest('[data-ed-form]');

    function preview(blobOuFile) {
      var alvo = document.getElementById(inpFoto.getAttribute('data-preview'));
      if (!alvo) return;
      alvo.innerHTML = '';
      var img = document.createElement('img');
      img.src = URL.createObjectURL(blobOuFile);
      alvo.appendChild(img);
    }
    function enviarNaHora(blob) {
      var csrf = edForm.querySelector('input[name="_csrf"]');
      var fd = new FormData();
      fd.append('_csrf', csrf ? csrf.value : '');
      fd.append('so_foto', '1');
      fd.append('foto_perfil', new File([blob], 'foto.jpg', { type: 'image/jpeg' }));
      var av = edForm.querySelector('.ed-av');
      if (av) av.classList.add('enviando');
      fetch('/conta', { method: 'POST', body: fd, headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json' } })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
        .then(function (d) {
          if (!d || !d.ok) { if (window.toast) window.toast((d && d.erro) || 'Não foi possível trocar a foto.'); return; }
          if (window.__trocarMinhaFoto) window.__trocarMinhaFoto(d.foto_perfil);
          if (window.toast) window.toast('Foto de perfil atualizada');
        })
        .catch(function () { if (window.toast) window.toast('Sem conexão. Tente de novo.'); })
        .finally(function () { if (av) av.classList.remove('enviando'); inpFoto.value = ''; });
    }

    inpFoto.addEventListener('change', function () {
      var f = this.files && this.files[0];
      if (!f) return;
      if (!Cropper) { if (edForm) enviarNaHora(f); else preview(f); return; } // sem cropper
      Cropper.abrir(f, { formato: 'circulo', titulo: 'Ajuste sua foto' }, function (blob) {
        if (!blob) { inpFoto.value = ''; return; }
        if (edForm) { preview(blob); enviarNaHora(blob); return; }
        try {
          var dt = new DataTransfer();
          dt.items.add(new File([blob], 'foto.jpg', { type: 'image/jpeg' }));
          inpFoto.files = dt.files;
        } catch (x) { /* navegador sem DataTransfer: envia a original */ }
        preview(blob);
      });
    });
  })();

  /* ---------- Painel do anjo: "O que gosta" rola suave até a seção (sem pular) ---------- */
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-pn-rolar]');
    if (!a) return;
    var alvo = document.querySelector(a.getAttribute('href'));
    if (!alvo) return;
    e.preventDefault();
    alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ---------- Formulário fluido ([data-fluido]): grava por fetch sem recarregar ----------
     "Salvar" ([data-fluido-salvar], dentro do form ou no topo com form="id") só acende quando
     algo mudou; voltar ([data-fluido-voltar]) com alteração pergunta antes de descartar.
     Resposta JSON: { ok, msg, redirect, festejar }. ---------- */
  (function () {
    var forms = document.querySelectorAll('form[data-fluido]');
    if (!forms.length) return;
    var modalDesc = null, destino = null, algumSujo = function () { return false; };
    function serial(f) {
      var fd = new FormData(f), partes = [];
      fd.forEach(function (v, k) { if (k !== '_csrf' && typeof v === 'string') partes.push(k + '=' + v.trim()); });
      return partes.join('\u0001');
    }
    var lista = [];
    forms.forEach(function (form) {
      var botoes = Array.prototype.slice.call(form.querySelectorAll('[data-fluido-salvar]'));
      if (form.id) botoes = botoes.concat(Array.prototype.slice.call(document.querySelectorAll('[data-fluido-salvar][form="' + form.id + '"]')));
      var salvo = serial(form), salvando = false;
      var item = { sujo: function () { return serial(form) !== salvo; } };
      lista.push(item);
      function atualizar() { var ok = item.sujo() && !salvando; botoes.forEach(function (b) { b.disabled = !ok; }); }
      ['input', 'change', 'click', 'keyup'].forEach(function (ev) { form.addEventListener(ev, function () { setTimeout(atualizar, 0); }); });
      new MutationObserver(function () { setTimeout(atualizar, 0); }).observe(form, { subtree: true, childList: true, attributes: true, attributeFilter: ['value'] });
      form.querySelectorAll('textarea[data-cresce]').forEach(function (t) {
        function crescer() { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 180) + 'px'; }
        t.addEventListener('input', crescer); crescer();
      });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (salvando || !item.sujo()) return;
        salvando = true; atualizar();
        botoes.forEach(function (b) { b.classList.add('salvando'); });
        // multipart só quando o form é multipart (rota com upload); senão, urlencoded como um envio normal
        var multi = (form.getAttribute('enctype') || '').indexOf('multipart') === 0;
        var corpo = multi ? new FormData(form) : new URLSearchParams(new FormData(form));
        var csrfF = form.querySelector('input[name="_csrf"]');
        var cab = { 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'X-CSRF-Token': csrfF ? csrfF.value : '' };
        fetch(form.action, { method: 'POST', body: corpo, headers: cab })
          .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
          .then(function (d) {
            if (!d || !d.ok) { if (window.toast) window.toast((d && d.erro) || 'Não foi possível salvar.'); return; }
            salvo = serial(form);
            if (d.redirect) { location.href = d.redirect; return; }
            if (window.toast) window.toast(d.msg || 'Salvo');
            if (d.festejar && window.__festejar) window.__festejar();
            form.dispatchEvent(new CustomEvent('fluido:salvo', { detail: d }));
          })
          .catch(function () { if (window.toast) window.toast('Sem conexão. Tente de novo.'); })
          .finally(function () { salvando = false; botoes.forEach(function (b) { b.classList.remove('salvando'); }); atualizar(); });
      });
      atualizar();
    });
    algumSujo = function () { return lista.some(function (i) { return i.sujo(); }); };

    document.addEventListener('click', function (e) {
      var v = e.target.closest('[data-fluido-voltar], .pf-aba');
      if (v && algumSujo()) {
        e.preventDefault();
        destino = v.getAttribute('href');
        if (!modalDesc) {
          modalDesc = document.createElement('div');
          modalDesc.className = 'modal'; modalDesc.hidden = true; modalDesc.setAttribute('aria-hidden', 'true');
          modalDesc.innerHTML = '<div class="modal-card conf-card"><h3 class="conf-titulo">Descartar alterações?</h3>'
            + '<p class="texto-suave conf-sub">O que você mudou ainda não foi salvo.</p>'
            + '<div class="modal-acoes"><button type="button" class="btn btn-secundario btn-sm" data-fechar-modal>Continuar editando</button>'
            + '<button type="button" class="btn btn-primario btn-sm conf-perigo" data-fluido-descartar>Descartar</button></div></div>';
          document.body.appendChild(modalDesc);
          modalDesc.addEventListener('click', function (ev) {
            if (ev.target.closest('[data-fluido-descartar]')) { algumSujo = function () { return false; }; location.href = destino || '/participante'; }
          });
        }
        abrirModal(modalDesc);
        return;
      }
      // Voltar sem alterações: volta para onde a pessoa estava (se veio de dentro do app)
      if (v && v.hasAttribute('data-fluido-voltar') && !e.metaKey && !e.ctrlKey && history.length > 1 && document.referrer.indexOf(location.origin) === 0 && document.referrer.indexOf('/participante/preferencias') < 0) {
        e.preventDefault(); history.back();
      }
    });
  })();

  /* ---------- Preferências do Anjo: progresso ao vivo + fotos de ideias na hora ---------- */
  (function () {
    var form = document.querySelector('[data-pr-form]');
    var caixa = document.querySelector('[data-pr-fotos]');
    var CSRF = form ? ((form.querySelector('input[name="_csrf"]') || {}).value || '') : '';
    if (form) {
      var txt = document.querySelector('[data-pr-prog-txt]'), barra = document.querySelector('[data-pr-prog-barra]');
      var campos = form.querySelectorAll('input[type="text"], textarea');
      function progresso() {
        var n = 0;
        campos.forEach(function (c) { if (c.value.trim()) n++; });
        if (txt) txt.textContent = n + ' de ' + campos.length + ' preenchidos';
        if (barra) barra.style.width = Math.round(n / campos.length * 100) + '%';
      }
      form.addEventListener('input', progresso);
      progresso();
      // Enter num campo de uma linha pula para o próximo (como num formulário de app)
      form.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
        e.preventDefault();
        var arr = Array.prototype.slice.call(campos), i = arr.indexOf(e.target);
        if (arr[i + 1]) arr[i + 1].focus(); else e.target.blur();
      });
    }
    if (!caixa) return;
    var inp = document.querySelector('[data-pr-fotos-input]');
    var add = caixa.querySelector('[data-pr-foto-add]');
    var cont = document.querySelector('[data-pr-fotos-cont]');
    var MAX = parseInt(caixa.getAttribute('data-max'), 10) || 6;
    var H = { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Accept': 'application/json' };
    function total() { return caixa.querySelectorAll('.pr-foto').length; }
    function contar() {
      if (cont) cont.textContent = caixa.querySelectorAll('.pr-foto:not(.subindo)').length + '/' + MAX;
      add.hidden = total() >= MAX;
    }
    function montar(f) {
      var d = document.createElement('div');
      d.className = 'pr-foto'; d.setAttribute('data-pr-foto', f.id_foto);
      d.innerHTML = '<div class="pr-foto-img"><img alt="" decoding="async"><button type="button" class="pr-foto-x" data-pr-foto-remover aria-label="Remover foto">&times;</button></div>'
        + '<input type="text" class="pr-foto-leg" data-pr-legenda maxlength="120" placeholder="O que é essa foto?" enterkeyhint="done">';
      d.querySelector('img').src = f.caminho;
      return d;
    }
    function enviar(blob) {
      var temp = document.createElement('div');
      temp.className = 'pr-foto subindo';
      temp.innerHTML = '<div class="pr-foto-img"><img alt=""></div><div class="pr-foto-leg pr-foto-leg-fake"></div>';
      temp.querySelector('img').src = URL.createObjectURL(blob);
      caixa.insertBefore(temp, add); contar();
      var fd = new FormData();
      fd.append('_csrf', CSRF); fd.append('so_fotos', '1');
      fd.append('fotos', new File([blob], 'ideia-' + Date.now() + '.jpg', { type: blob.type || 'image/jpeg' }));
      return fetch('/participante/perfil', { method: 'POST', body: fd, headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json' } })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
        .then(function (d) {
          if (!d || !d.ok || !d.fotos || !d.fotos.length) {
            temp.remove();
            if (window.toast) window.toast((d && d.erro) || (d && d.ignoradas ? 'Limite de ' + MAX + ' fotos' : 'Não foi possível enviar a foto.'));
            return;
          }
          var nova = montar(d.fotos[0]);
          caixa.replaceChild(nova, temp);
          var leg = nova.querySelector('[data-pr-legenda]');
          if (leg && !caixa.querySelector('.subindo')) leg.focus({ preventScroll: true });
        })
        .catch(function () { temp.remove(); if (window.toast) window.toast('Sem conexão. Tente de novo.'); })
        .finally(contar);
    }
    add.addEventListener('click', function () { if (total() < MAX) inp.click(); });
    inp.addEventListener('change', function () {
      var novos = Array.prototype.slice.call(inp.files || []).slice(0, Math.max(0, MAX - total()));
      inp.value = '';
      (function proximo(i) {
        if (i >= novos.length) return;
        if (!Cropper) { enviar(novos[i]); proximo(i + 1); return; }
        Cropper.abrir(novos[i], { formato: 'quadrado', titulo: novos.length > 1 ? 'Ajuste a foto ' + (i + 1) + ' de ' + novos.length : 'Ajuste a foto' }, function (blob) {
          if (blob) enviar(blob);
          proximo(i + 1);
        });
      })(0);
    });
    // Legenda: salva ao sair do campo (ou Enter), com um "salvo" discreto
    caixa.addEventListener('focusin', function (e) { var l = e.target.closest('[data-pr-legenda]'); if (l) l.__antes = l.value; });
    function salvarLegenda(l) {
      var foto = l.closest('[data-pr-foto]');
      clearTimeout(l.__t);
      if (l.__antes === undefined) l.__antes = l.defaultValue;
      if (!foto || l.value === l.__antes) return;
      var valor = l.value; l.__antes = valor;
      fetch('/participante/perfil/fotos/' + foto.getAttribute('data-pr-foto') + '/legenda', {
        method: 'POST', headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, H),
        body: '_csrf=' + encodeURIComponent(CSRF) + '&legenda=' + encodeURIComponent(valor),
      }).then(function (r) {
        if (!r.ok) throw new Error();
        foto.classList.remove('salvo'); void foto.offsetWidth; foto.classList.add('salvo');
      }).catch(function () { l.__antes = null; if (window.toast) window.toast('Não foi possível salvar a legenda.'); });
    }
    caixa.addEventListener('focusout', function (e) { var l = e.target.closest('[data-pr-legenda]'); if (l) salvarLegenda(l); });
    // e também sozinha, um instante depois de parar de digitar
    caixa.addEventListener('input', function (e) {
      var l = e.target.closest('[data-pr-legenda]'); if (!l) return;
      if (l.__antes === undefined) l.__antes = l.defaultValue;
      clearTimeout(l.__t); l.__t = setTimeout(function () { salvarLegenda(l); }, 900);
    });
    caixa.addEventListener('keydown', function (e) { var l = e.target.closest('[data-pr-legenda]'); if (l && e.key === 'Enter') { e.preventDefault(); l.blur(); } });
    // Remover: confirma e some na hora
    var conf = null, alvo = null;
    caixa.addEventListener('click', function (e) {
      var x = e.target.closest('[data-pr-foto-remover]');
      if (!x) return;
      alvo = x.closest('[data-pr-foto]');
      if (!conf) {
        conf = document.createElement('div');
        conf.className = 'modal'; conf.hidden = true; conf.setAttribute('aria-hidden', 'true');
        conf.innerHTML = '<div class="modal-card conf-card"><h3 class="conf-titulo">Remover esta foto?</h3>'
          + '<p class="texto-suave conf-sub">Ela sai das suas preferências e o seu anjo deixa de ver.</p>'
          + '<div class="modal-acoes"><button type="button" class="btn btn-secundario btn-sm" data-fechar-modal>Cancelar</button>'
          + '<button type="button" class="btn btn-primario btn-sm conf-perigo" data-pr-conf-ok>Sim, remover</button></div></div>';
        document.body.appendChild(conf);
        conf.addEventListener('click', function (ev) {
          if (!ev.target.closest('[data-pr-conf-ok]') || !alvo) return;
          fecharModal(conf);
          var f = alvo; alvo = null;
          f.classList.add('saindo');
          fetch('/participante/perfil/fotos/' + f.getAttribute('data-pr-foto') + '/remover', {
            method: 'POST', headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, H),
            body: '_csrf=' + encodeURIComponent(CSRF),
          }).then(function (r) {
            if (!r.ok) throw new Error();
            setTimeout(function () { f.remove(); contar(); }, 180);
          }).catch(function () { f.classList.remove('saindo'); if (window.toast) window.toast('Não foi possível remover.'); });
        });
      }
      abrirModal(conf);
    });
    contar();
  })();

  /* ---------- Editar perfil: salvar sem recarregar, Salvar só quando mudou, sair sem perder ---------- */
  (function () {
    var form = document.querySelector('[data-ed-form]');
    if (!form) return;
    var botoes = document.querySelectorAll('[data-ed-salvar]');
    var nome = form.querySelector('[data-ed-nome]');
    var bio = form.querySelector('[data-ed-bio]');
    var cont = form.querySelector('[data-ed-cont]');
    var erroNome = form.querySelector('[data-ed-erro-nome]');
    var dn = form.querySelector('#data_nascimento');
    var inpFoto = form.querySelector('#foto_perfil');
    var modalFoto = document.getElementById('modal-ed-foto');
    var modalDesc = document.getElementById('modal-ed-descartar');
    var CSRF = (form.querySelector('input[name="_csrf"]') || {}).value || '';
    var salvando = false, destino = null;

    function estado() { return [nome.value.trim(), bio.value.trim(), dn ? dn.value : ''].join('\u0001'); }
    var salvo = estado();
    function sujo() { return estado() !== salvo; }
    function nomeOk() { return nome.value.trim().length >= 2; }
    function atualizar() {
      var ok = sujo() && nomeOk() && !salvando;
      botoes.forEach(function (b) { b.disabled = !ok; });
      if (erroNome) erroNome.hidden = nomeOk();
      nome.classList.toggle('invalido', !nomeOk());
    }
    function crescer() { bio.style.height = 'auto'; bio.style.height = Math.min(bio.scrollHeight, 160) + 'px'; }
    function contar() { if (cont) cont.textContent = bio.value.length + '/150'; }
    form.addEventListener('input', function () { atualizar(); });
    form.addEventListener('change', function () { setTimeout(atualizar, 0); }); // selects do aniversário
    bio.addEventListener('input', function () { crescer(); contar(); });
    crescer(); contar(); atualizar();

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!sujo() || !nomeOk() || salvando) return;
      salvando = true; atualizar();
      botoes.forEach(function (b) { b.classList.add('salvando'); });
      var fd = new FormData(form);
      fd.delete('foto_perfil');
      fetch('/conta', { method: 'POST', body: fd, headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json' } })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
        .then(function (d) {
          if (!d || !d.ok) { if (window.toast) window.toast((d && d.erro) || 'Não foi possível salvar.'); return; }
          salvo = estado();
          // nome novo aparece na hora onde ele está na página (menu lateral)
          document.querySelectorAll('[data-meu-nome]').forEach(function (el) { el.textContent = d.nome; });
          if (window.toast) window.toast('Perfil atualizado');
        })
        .catch(function () { if (window.toast) window.toast('Sem conexão. Tente de novo.'); })
        .finally(function () { salvando = false; botoes.forEach(function (b) { b.classList.remove('salvando'); }); atualizar(); });
    });
    nome.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); nome.blur(); if (form.requestSubmit) form.requestSubmit(); } });

    // ----- Foto: folha (nova / remover) quando já tem foto; sem foto abre direto a galeria -----
    function temFoto() { return inpFoto && inpFoto.getAttribute('data-tem-foto') === '1'; }
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-ed-foto]')) {
        if (temFoto() && modalFoto) abrirModal(modalFoto); else if (inpFoto) inpFoto.click();
        return;
      }
      if (e.target.closest('[data-ed-foto-nova]')) { fecharModal(modalFoto); if (inpFoto) inpFoto.click(); return; }
      if (e.target.closest('[data-ed-foto-remover]')) {
        fecharModal(modalFoto);
        var av = form.querySelector('.ed-av'); if (av) av.classList.add('enviando');
        fetch('/conta/foto/remover', { method: 'POST', headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: '_csrf=' + encodeURIComponent(CSRF) })
          .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
          .then(function (d) {
            if (!d || !d.ok) { if (window.toast) window.toast('Não foi possível remover a foto.'); return; }
            if (window.__trocarMinhaFoto) window.__trocarMinhaFoto(null);
            if (window.toast) window.toast('Foto removida');
          })
          .finally(function () { if (av) av.classList.remove('enviando'); });
        return;
      }
      var volta = e.target.closest('[data-ed-voltar]');
      if (volta && sujo()) { e.preventDefault(); destino = volta.getAttribute('href'); abrirModal(modalDesc); return; }
      if (e.target.closest('[data-ed-descartar]')) { var ir = destino || '/feed'; salvo = estado(); location.href = ir; }
    });

    // Todas as fotos minhas na página trocam juntas (prévia, barra inferior, menu lateral)
    window.__trocarMinhaFoto = function (url) {
      var inicial = (nome.value.trim() || '?').charAt(0).toUpperCase();
      document.querySelectorAll('#avatarPreview, .bi-perfil-av, [data-meu-avatar]').forEach(function (el) {
        el.innerHTML = '';
        if (url) { var img = document.createElement('img'); img.src = url; img.alt = ''; el.appendChild(img); }
        else el.textContent = inicial;
      });
      if (inpFoto) inpFoto.setAttribute('data-tem-foto', url ? '1' : '');
      document.querySelectorAll('.ed-foto-link').forEach(function (b) { b.textContent = url ? 'Editar foto' : 'Adicionar foto'; });
    };
  })();

  /* ---------- Mural: curtir (AJAX) + preview da foto do post ---------- */
  (function () {
    var meta = document.querySelector('meta[name="csrf-token"]');
    var CSRF = meta ? meta.getAttribute('content') : '';
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-curtir]');
      if (!b) return;
      var id = b.getAttribute('data-curtir');
      b.disabled = true;
      fetch('/feed/' + id + '/curtir', { method: 'POST', headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch' } })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (window.__aplicarReacao) { window.__aplicarReacao(b, d); return; }
          b.classList.toggle('ativo', !!d.curtiu);
          b.setAttribute('aria-pressed', d.curtiu ? 'true' : 'false');
          // Atualiza a linha "N curtidas" (estilo Instagram) do post
          var art = b.closest('.tw-post');
          // contador ao lado do coração (abreviado; zero some)
          var contCor = b.querySelector('.post-curtidas');
          var nTot = Number(d.total) || 0;
          if (contCor) {
            contCor.textContent = !nTot ? ''
              : nTot < 1000 ? String(nTot)
              : ((nTot / 1000) % 1 === 0 || nTot >= 10000 ? Math.round(nTot / 1000) : (nTot / 1000).toFixed(1).replace('.', ',')) + ' mil';
          }
          var linha = art && art.querySelector('.ig-curtidas');
          if (linha) {
            var n = Number(d.total) || 0;
            linha.hidden = !n;
            var alvoLinha = linha.querySelector('[data-linha-curtidas]') || linha;
            alvoLinha.innerHTML = linhaCurtidasHtml(d.curtidores, d.curtidor, n);
          }
        })
        .catch(function () {})
        .then(function () { b.disabled = false; });
    });

    // Repostar (AJAX).
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-repost]');
      if (!b) return;
      var id = b.getAttribute('data-repost');
      b.disabled = true;
      fetch('/feed/' + id + '/repostar', { method: 'POST', headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch' } })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          b.classList.toggle('ativo', !!d.repostou);
          b.setAttribute('aria-pressed', d.repostou ? 'true' : 'false');
          var c = b.querySelector('.post-reposts');
          if (c) c.textContent = (Number(d.total) || 0) ? d.total : ''; // zero: some, como no Instagram
          if (d.repostou) toast('Repostado.');
        })
        .catch(function () {})
        .then(function () { b.disabled = false; });
    });

    /* ---- Imagem do post: 1 clique amplia (lightbox), 2 cliques curte (❤️) ---- */
    var CORACAO_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';
    function coracaoPop(container) {
      if (!container) return;
      var c = document.createElement('span');
      c.className = 'dbl-coracao';
      c.innerHTML = CORACAO_SVG;
      container.appendChild(c);
      setTimeout(function () { c.remove(); }, 850);
    }
    function curtirDaImagem(article, container) {
      coracaoPop(container);
      var btn = article && article.querySelector('[data-curtir]');
      if (btn && !btn.classList.contains('ativo')) btn.click(); // reusa o like existente (só curte, não descurte)
    }

    // Lightbox com zoom/pan/pinça (abre na mesma guia)
    var lb = null, lbImg = null;
    var lz = 1, ltx = 0, lty = 0;                 // zoom + translação
    var ptrs = {}, arr = false, apx = 0, apy = 0, moveu = 0;
    var pinch0 = 0, pinchZ0 = 1, lbUlt = 0;

    function aplicarZoom() {
      lbImg.style.transform = 'translate(' + ltx + 'px,' + lty + 'px) scale(' + lz + ')';
      lbImg.classList.toggle('ampliado', lz > 1.02);
    }
    function resetZoom() { lz = 1; ltx = 0; lty = 0; if (lbImg) aplicarZoom(); }
    function setZoom(nz, cx, cy) {
      nz = Math.max(1, Math.min(4, nz));
      var r = lbImg.getBoundingClientRect();
      var ox = cx - (r.left + r.width / 2);
      var oy = cy - (r.top + r.height / 2);
      var f = nz / lz;
      ltx -= ox * (f - 1); lty -= oy * (f - 1); lz = nz;
      if (lz <= 1.01) { ltx = 0; lty = 0; }
      aplicarZoom();
    }
    function montarLB() {
      if (lb) return;
      lb = document.createElement('div');
      lb.className = 'lightbox';
      lb.hidden = true;
      lb.innerHTML = '<button type="button" class="lightbox-x" aria-label="Fechar">&times;</button>'
        + '<div class="lightbox-dica">Role / pince para dar zoom · arraste para mover · toque 2× para ampliar</div>'
        + '<div class="lightbox-palco"><img alt="" draggable="false"></div>';
      document.body.appendChild(lb);
      lbImg = lb.querySelector('img');

      lb.addEventListener('click', function (e) {
        if (moveu > 6) return; // foi arraste, não clique
        if (e.target === lb || e.target.closest('.lightbox-x') || e.target.classList.contains('lightbox-palco')) fecharLB();
      });

      // duplo clique/toque → alterna zoom no ponto tocado
      lbImg.addEventListener('click', function (e) {
        if (moveu > 6) return;
        var agora = Date.now();
        if (agora - lbUlt < 320) { lbUlt = 0; setZoom(lz > 1.02 ? 1 : 2.5, e.clientX, e.clientY); }
        else lbUlt = agora;
      });

      lbImg.addEventListener('wheel', function (e) {
        e.preventDefault();
        setZoom(lz + (e.deltaY < 0 ? 0.35 : -0.35), e.clientX, e.clientY);
      }, { passive: false });

      lbImg.addEventListener('pointerdown', function (e) {
        ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
        try { lbImg.setPointerCapture(e.pointerId); } catch (x) {}
        var ids = Object.keys(ptrs);
        if (ids.length === 1) { arr = true; apx = e.clientX; apy = e.clientY; moveu = 0; }
        else if (ids.length === 2) {
          arr = false;
          var a = ptrs[ids[0]], b = ptrs[ids[1]];
          pinch0 = Math.hypot(a.x - b.x, a.y - b.y); pinchZ0 = lz;
        }
      });
      lbImg.addEventListener('pointermove', function (e) {
        if (!ptrs[e.pointerId]) return;
        ptrs[e.pointerId].x = e.clientX; ptrs[e.pointerId].y = e.clientY;
        var ids = Object.keys(ptrs);
        if (ids.length === 2) {
          var a = ptrs[ids[0]], b = ptrs[ids[1]];
          var d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinch0) setZoom(pinchZ0 * (d / pinch0), (a.x + b.x) / 2, (a.y + b.y) / 2);
        } else if (arr && lz > 1.02) {
          ltx += e.clientX - apx; lty += e.clientY - apy;
          moveu += Math.abs(e.clientX - apx) + Math.abs(e.clientY - apy);
          apx = e.clientX; apy = e.clientY; aplicarZoom();
        }
      });
      function up(e) {
        delete ptrs[e.pointerId];
        if (Object.keys(ptrs).length < 2) pinch0 = 0;
        if (Object.keys(ptrs).length === 0) arr = false;
      }
      lbImg.addEventListener('pointerup', up);
      lbImg.addEventListener('pointercancel', up);

      document.addEventListener('keydown', function (e) {
        if (lb.hidden) return;
        if (e.key === 'Escape') fecharLB();
        else if (e.key === '+' || e.key === '=') setZoom(lz + 0.4, window.innerWidth / 2, window.innerHeight / 2);
        else if (e.key === '-' || e.key === '_') setZoom(lz - 0.4, window.innerWidth / 2, window.innerHeight / 2);
      });
    }
    function abrirLB(src) {
      montarLB();
      lbImg.src = src; resetZoom(); lb.hidden = false;
      document.body.classList.add('sem-scroll');
    }
    function fecharLB() { if (lb) { lb.hidden = true; document.body.classList.remove('sem-scroll'); resetZoom(); } }
    // Fotos das doações da arrecadação (admin e painel): toque amplia no mesmo visualizador
    document.addEventListener('click', function (e) {
      var f = e.target.closest('[data-arr-ampliar]');
      if (f) abrirLB(f.getAttribute('data-arr-ampliar'));
    });
    document.addEventListener('keydown', function (e) {
      var f = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-arr-ampliar]');
      if (f) { e.preventDefault(); abrirLB(f.getAttribute('data-arr-ampliar')); }
    });

    // Detecção manual de clique simples x duplo — funciona no desktop E no toque (mobile),
    // usando só o evento 'click' (não depende de 'dblclick', instável no touch).
    var ultTempo = 0, ultAlvo = null, tLB = null, pincaAte = 0;
    document.addEventListener('click', function (e) {
      var midia = e.target.closest('.tw-post-midia');
      if (!midia) return;
      if (Date.now() - pincaAte < 400) return; // acabou de pinçar: não abre lightbox nem curte
      var agora = Date.now();
      if (ultAlvo === midia && (agora - ultTempo) < 320) {
        clearTimeout(tLB); tLB = null; ultTempo = 0; ultAlvo = null;
        var art = midia.closest('.tw-post');
        if (art) curtirDaImagem(art, midia);            // post → duplo clique curte
        else abrirLB(midia.getAttribute('data-img'));   // imagem de mensagem → duplo só amplia
        return;
      }
      ultTempo = agora; ultAlvo = midia;
      clearTimeout(tLB);
      tLB = setTimeout(function () {
        tLB = null; ultAlvo = null;
        abrirLB(midia.getAttribute('data-img'), midia.getAttribute('data-post-id')); // simples → amplia
      }, 300);
    });

    // Galeria "Fotos de ideias": clique amplia no lightbox (mesma guia, sem curtir).
    document.addEventListener('click', function (e) {
      var g = e.target.closest('.gg-img');
      if (!g) return;
      abrirLB(g.getAttribute('data-img'), null);
    });
    // Foto de comentário (na lista ou a miniatura da prévia do card): clique (ou Enter)
    // amplia no lightbox — não curte o post.
    document.addEventListener('click', function (e) {
      var c = e.target.closest('.tw-coment-img, .ig-prev-thumb');
      if (c) abrirLB(c.getAttribute('data-img'), null);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var c = e.target.closest && e.target.closest('.tw-coment-img, .ig-prev-thumb');
      if (c) { e.preventDefault(); abrirLB(c.getAttribute('data-img'), null); }
    });

    /* ---- Pinça direto na foto do feed (estilo Instagram): dois dedos ampliam
       a imagem por cima da página (fundo escurece) e ao soltar ela volta sozinha.
       A imagem real é clonada numa camada fixed — assim nenhum overflow/stacking
       do card corta o zoom. Sem engasgar:
       - os ouvintes ficam SÓ nas fotos (rolar o resto do feed não espera script)
       - a original só some depois que a cópia já está desenhada por cima (sem piscar)
       - no máximo um desenho por quadro (requestAnimationFrame)
       - a rolagem fica parada enquanto pinça ---- */
    (function () {
      var pAlvo = null, pClone = null, pVeu = null, pEscondida = false;
      var pD0 = 0, pCx0 = 0, pCy0 = 0, pRaf = 0, pUlt = null;

      function pDist(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }
      function pCentro(t) { return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 }; }

      function inicio(e) {
        if (e.touches.length !== 2 || pAlvo) return;
        var img = e.currentTarget.querySelector('img');
        if (!img || !img.complete) return;
        e.preventDefault();
        var r = img.getBoundingClientRect();
        pD0 = pDist(e.touches) || 1;
        var c = pCentro(e.touches); pCx0 = c.x; pCy0 = c.y;
        pVeu = document.createElement('div'); pVeu.className = 'pinca-veu';
        document.body.appendChild(pVeu);
        pClone = img.cloneNode();
        pClone.className = 'pinca-img';
        pClone.decoding = 'sync'; // a foto já está na memória: desenha no mesmo quadro
        pClone.style.left = r.left + 'px'; pClone.style.top = r.top + 'px';
        pClone.style.width = r.width + 'px'; pClone.style.height = r.height + 'px';
        pClone.style.transformOrigin = (pCx0 - r.left) + 'px ' + (pCy0 - r.top) + 'px';
        document.body.appendChild(pClone);
        document.documentElement.classList.add('pinca-ativa'); // congela a rolagem
        pAlvo = img; pEscondida = false; pUlt = null;
      }
      function desenhar() {
        pRaf = 0;
        if (!pAlvo || !pUlt) return;
        var esc = Math.max(1, Math.min(4, pUlt.d / pD0));
        pClone.style.transform = 'translate3d(' + (pUlt.c.x - pCx0) + 'px,' + (pUlt.c.y - pCy0) + 'px,0) scale(' + esc + ')';
        pVeu.style.opacity = Math.min(0.7, (esc - 1) * 0.9);
        // a cópia já está na tela por cima: agora sim a original sai (nada pisca)
        if (!pEscondida) { pAlvo.style.visibility = 'hidden'; pEscondida = true; }
      }
      function mover(e) {
        if (!pAlvo || e.touches.length < 2) return;
        if (e.cancelable) e.preventDefault();
        pUlt = { c: pCentro(e.touches), d: pDist(e.touches) };
        if (!pRaf) pRaf = requestAnimationFrame(desenhar);
      }
      function pSoltar() {
        if (!pAlvo) return;
        pincaAte = Date.now();
        if (pRaf) { cancelAnimationFrame(pRaf); pRaf = 0; }
        var img = pAlvo, cl = pClone, v = pVeu;
        pAlvo = null; pClone = null; pVeu = null; pUlt = null;
        document.documentElement.classList.remove('pinca-ativa');
        cl.style.transition = 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)';
        v.style.transition = 'opacity 0.28s ease';
        cl.style.transform = 'translate3d(0,0,0) scale(1)'; v.style.opacity = '0';
        setTimeout(function () { img.style.visibility = ''; cl.remove(); v.remove(); }, 300);
      }
      function fim(e) { if (pAlvo && e.touches.length < 2) pSoltar(); }

      function ligar(midia) {
        if (midia.__pinca) return;
        midia.__pinca = true;
        midia.addEventListener('touchstart', inicio, { passive: false });
        midia.addEventListener('touchmove', mover, { passive: false });
        midia.addEventListener('touchend', fim);
        midia.addEventListener('touchcancel', pSoltar);
      }
      document.querySelectorAll('.tw-post-midia').forEach(ligar);
      // posts que entram depois (rolagem infinita, post novo ao vivo, abas do perfil)
      new MutationObserver(function (muts) {
        muts.forEach(function (m) {
          m.addedNodes.forEach(function (n) {
            if (n.nodeType !== 1) return;
            if (n.classList.contains('tw-post-midia')) ligar(n);
            n.querySelectorAll && n.querySelectorAll('.tw-post-midia').forEach(ligar);
          });
        });
      }).observe(document.body, { childList: true, subtree: true });
    })();

    /* ---- "N curtidas" → folha com quem curtiu (estilo Instagram) ---- */
    var curtModal = null;
    function escCurt(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
    document.addEventListener('click', function (e) {
      var alvo = e.target.closest('[data-vercurtidas]');
      if (!alvo) return;
      if (!curtModal) {
        curtModal = document.createElement('div');
        curtModal.className = 'modal sheet-share';
        curtModal.hidden = true;
        curtModal.setAttribute('aria-hidden', 'true');
        curtModal.innerHTML = '<div class="modal-card share-card">'
          + '<div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span>'
          + '<span class="sheet-titulo">Curtidas</span>'
          + '<button type="button" class="sheet-x" data-fechar-modal aria-label="Fechar">&times;</button></div>'
          + '<div class="share-lista curtidas-lista"></div></div>';
        document.body.appendChild(curtModal);
      }
      var lista = curtModal.querySelector('.curtidas-lista');
      lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Carregando…</div>';
      curtModal.hidden = false; curtModal.setAttribute('aria-hidden', 'false');
      fetch('/feed/' + alvo.getAttribute('data-vercurtidas') + '/curtidas', { headers: { 'Accept': 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (pessoas) {
          if (!pessoas.length) { lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Ninguém curtiu ainda.</div>'; return; }
          lista.innerHTML = pessoas.map(function (p) {
            var av = p.foto_perfil ? '<img src="' + escCurt(p.foto_perfil) + '" alt="">' : escCurt((p.nome || '?').trim().charAt(0).toUpperCase());
            return '<a class="share-item" href="/u/' + encodeURIComponent(p.usuario) + '">'
              + '<span class="share-av">' + av + '</span>'
              + '<span class="share-txt"><span class="share-nome">' + escCurt(p.nome) + '</span>'
              + '<span class="share-user">@' + escCurt(p.usuario) + '</span></span></a>';
          }).join('');
        })
        .catch(function () { lista.innerHTML = '<div class="texto-suave" style="padding:10px 6px;">Não foi possível carregar.</div>'; });
    });

    // Compartilhar: abre a folha "enviar no Direct" (se existir na página) ou copia o link.
    var shareUrl = '';
    function copiarLink(url) {
      function feito() { toast('Link copiado.'); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(feito).catch(function () { toast(url); });
      } else {
        var t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); feito(); } catch (x) { toast(url); }
        t.remove();
      }
    }
    function fecharShare() {
      var m = document.getElementById('modal-share');
      if (m) { m.setAttribute('hidden', ''); m.setAttribute('aria-hidden', 'true'); }
    }
    function atualizarRodapeShare() {
      var m = document.getElementById('modal-share');
      if (!m) return;
      var sels = m.querySelectorAll('[data-share-dm].sel').length;
      var rod = m.querySelector('[data-share-rodape]');
      var btn = m.querySelector('[data-share-enviar]');
      if (rod) rod.hidden = !sels;
      if (btn) { btn.disabled = false; btn.textContent = sels > 1 ? 'Enviar (' + sels + ')' : 'Enviar'; }
    }
    document.addEventListener('click', function (e) {
      var s = e.target.closest('[data-share]');
      if (s) {
        shareUrl = location.origin + s.getAttribute('data-share');
        var sheet = document.getElementById('modal-share');
        if (sheet) {
          // abre limpa: nada selecionado, rodapé escondido
          sheet.querySelectorAll('[data-share-dm].sel').forEach(function (el) { el.classList.remove('sel'); });
          atualizarRodapeShare();
          sheet.removeAttribute('hidden');
          sheet.setAttribute('aria-hidden', 'false');
        } else copiarLink(shareUrl);
        return;
      }
      // Seleciona/desmarca destinatários (pode ser mais de um, como no Instagram)
      var dm = e.target.closest('[data-share-dm]');
      if (dm) {
        dm.classList.toggle('sel');
        atualizarRodapeShare();
        return;
      }
      // Enviar para TODOS os selecionados de uma vez
      var env = e.target.closest('[data-share-enviar]');
      if (env && shareUrl) {
        var m = document.getElementById('modal-share');
        var alvos = Array.prototype.slice.call(m.querySelectorAll('[data-share-dm].sel'));
        if (!alvos.length) return;
        env.disabled = true;
        env.textContent = 'Enviando…';
        Promise.all(alvos.map(function (el) {
          var corpo = new URLSearchParams();
          corpo.set('mensagem', shareUrl);
          return fetch('/mensagens/u/' + el.getAttribute('data-share-dm'), {
            method: 'POST',
            headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch' },
            body: corpo
          }).then(function (r) { if (!r.ok) throw new Error('falhou'); });
        }))
          .then(function () {
            toast(alvos.length > 1 ? 'Post enviado para ' + alvos.length + ' pessoas' : 'Post enviado no Direct');
            fecharShare();
          })
          .catch(function () {
            atualizarRodapeShare();
            toast('Não foi possível enviar para todo mundo. Tente de novo.');
          });
        return;
      }
      var cp = e.target.closest('[data-share-copiar]');
      if (cp) {
        copiarLink(shareUrl);
        fecharShare();
      }
    });
  })();

  /* ---------- Galeria "Fotos de ideias": recorte quadrado + remover antes de salvar ---------- */
  (function () {
    var inpGal = document.getElementById('fotos');
    if (!inpGal) return;
    var cont = document.getElementById(inpGal.getAttribute('data-galeria'));
    if (!cont) return;
    var add = cont.querySelector('.galeria-add');
    var podeEditar = !!Cropper && typeof DataTransfer !== 'undefined';
    var acumulado = podeEditar ? new DataTransfer() : null;

    function render() {
      Array.prototype.slice.call(cont.querySelectorAll('.thumb.novo')).forEach(function (t) { t.remove(); });
      Array.prototype.forEach.call(inpGal.files, function (f, i) {
        var d = document.createElement('div');
        d.className = 'thumb novo';
        var img = document.createElement('img');
        img.src = URL.createObjectURL(f);
        d.appendChild(img);
        if (podeEditar) {
          var x = document.createElement('button');
          x.type = 'button'; x.className = 'galeria-remover thumb-x';
          x.setAttribute('aria-label', 'Remover esta foto');
          x.setAttribute('data-i', i);
          x.textContent = '×';
          d.appendChild(x);
        }
        cont.insertBefore(d, add);
      });
    }

    // X na miniatura: tira só aquela foto da leva que vai ser enviada.
    cont.addEventListener('click', function (e) {
      var b = e.target.closest('.thumb-x');
      if (!b || !podeEditar) return;
      var i = +b.getAttribute('data-i');
      var dt = new DataTransfer();
      Array.prototype.forEach.call(acumulado.files, function (f, j) { if (j !== i) dt.items.add(f); });
      acumulado = dt;
      inpGal.files = acumulado.files;
      render();
    });

    inpGal.addEventListener('change', function () {
      if (!podeEditar) { render(); return; }
      // O navegador SUBSTITUI a seleção a cada escolha; guardamos as novas,
      // devolvemos as já recortadas e passamos cada nova pelo recorte quadrado.
      var novos = Array.prototype.slice.call(inpGal.files);
      inpGal.files = acumulado.files;
      (function proximo(i) {
        if (i >= novos.length) return;
        Cropper.abrir(novos[i], {
          formato: 'quadrado',
          titulo: novos.length > 1 ? 'Ajuste a foto ' + (i + 1) + ' de ' + novos.length : 'Ajuste a foto'
        }, function (blob) {
          if (blob) {
            acumulado.items.add(new File([blob], 'ideia-' + Date.now() + '-' + i + '.jpg', { type: 'image/jpeg' }));
            inpGal.files = acumulado.files;
            render();
          }
          proximo(i + 1);
        });
      })(0);
    });
  })();

  /* ---------- Direct: mensagem de voz (mic vira "enviar" ao digitar, como no WhatsApp) ---------- */
  (function () {
    var form = document.querySelector('.dm-composer');
    if (!form) return;
    var ta = form.querySelector('textarea[data-texto]');
    var btnEnviar = form.querySelector('[data-btn-enviar]');
    var btnMic = form.querySelector('[data-gravar]');
    var foto = form.querySelector('[data-foto]');
    var linhaNormal = form.querySelector('[data-linha-normal]');
    var linhaGrav = form.querySelector('[data-linha-gravando]');
    var tempoEl = form.querySelector('[data-grav-tempo]');
    var inputAudio = form.querySelector('[data-audio-input]');
    if (!ta || !btnEnviar || !btnMic || !linhaGrav || !inputAudio) return;

    // Mic quando vazio; botão de enviar quando tem texto, foto ou vídeo anexado
    var vid = form.querySelector('[data-video]');
    function temArq(i) { return !!(i && i.files && i.files.length); }
    function alternar() {
      var temAlgo = !!ta.value.trim() || temArq(foto) || temArq(vid);
      btnEnviar.hidden = !temAlgo;
      btnMic.hidden = temAlgo;
    }
    ta.addEventListener('input', alternar);
    if (foto) foto.addEventListener('change', alternar);
    if (vid) vid.addEventListener('change', alternar);
    alternar();

    // Forma de onda animada (estilo WhatsApp) — barrinhas criadas uma vez
    var onda = form.querySelector('.dm-onda');
    if (onda && !onda.childElementCount) {
      for (var i = 0; i < 26; i++) onda.appendChild(document.createElement('span'));
    }

    // ----- Filtro de voz (todos os chats; padrão Grave no canal do protegido) -----
    var filtroBox = form.querySelector('[data-filtro-voz]');
    var vozSel = 'normal';
    if (filtroBox) {
      var selIni = filtroBox.querySelector('.dm-filtro-op.sel');
      if (selIni) vozSel = selIni.getAttribute('data-voz') || 'normal';
      filtroBox.addEventListener('click', function (e) {
        var b = e.target.closest('[data-voz]');
        if (!b) return;
        vozSel = b.getAttribute('data-voz');
        filtroBox.querySelectorAll('.dm-filtro-op').forEach(function (o) { o.classList.toggle('sel', o === b); });
      });
    }
    function vozAtiva() { return filtroBox && vozSel !== 'normal' ? vozSel : null; }

    // Pitch shift granular ("Jungle"): dois ramos de delay varridos por rampas
    // defasadas com crossfade — só nós nativos do Web Audio, roda em tempo real.
    function criarPitch(ctx, fator) {
      var T = 0.25, n = Math.round(ctx.sampleRate * T * 2);
      var rampa = [], fade = [];
      for (var k = 0; k < 2; k++) {
        rampa.push(ctx.createBuffer(1, n, ctx.sampleRate));
        fade.push(ctx.createBuffer(1, n, ctx.sampleRate));
      }
      for (var i = 0; i < n; i++) {
        var t = (i / n) * 2;
        for (var j = 0; j < 2; j++) {
          var fase = (t + j) % 2; // cada ramo ativo em metade do ciclo, defasados
          var ativo = fase < 1;
          rampa[j].getChannelData(0)[i] = ativo ? fase : 0;
          var f = 0;
          if (ativo) {
            var borda = 0.12;
            f = fase < borda ? fase / borda : fase > 1 - borda ? (1 - fase) / borda : 1;
          }
          fade[j].getChannelData(0)[i] = f;
        }
      }
      var ent = ctx.createGain(), sai = ctx.createGain();
      var prof = (1 - fator) * T; // varredura do delay durante o grão (negativa = agudo)
      for (var k2 = 0; k2 < 2; k2++) {
        var del = ctx.createDelay(1);
        del.delayTime.value = 0.05 + Math.max(0, -prof);
        var sR = ctx.createBufferSource(); sR.buffer = rampa[k2]; sR.loop = true;
        var gR = ctx.createGain(); gR.gain.value = prof;
        sR.connect(gR); gR.connect(del.delayTime);
        var sF = ctx.createBufferSource(); sF.buffer = fade[k2]; sF.loop = true;
        var gF = ctx.createGain(); gF.gain.value = 0;
        sF.connect(gF.gain);
        ent.connect(del); del.connect(gF); gF.connect(sai);
        sR.start(0); sF.start(0);
      }
      return { entrada: ent, saida: sai };
    }

    // ----- Conversão UNIVERSAL: todo áudio vira WAV antes de enviar -----
    // Por quê: Chrome/Android gravam .webm, e o iPhone NÃO TOCA WebM — os áudios
    // ficavam mudos entre aparelhos. Decodificamos no aparelho de quem envia
    // (que sempre entende o próprio formato), aplicamos o disfarce de voz AQUI
    // (offline — funciona até no HTTP da rede interna) e regravamos em WAV,
    // que toca em iPhone, Android e PC.
    function wavBytes(bufer) {
      var canal = bufer.getChannelData(0);
      var n = canal.length, taxa = bufer.sampleRate;
      var b = new ArrayBuffer(44 + n * 2);
      var v = new DataView(b);
      function txt(off, s) { for (var i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); }
      txt(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); txt(8, 'WAVE');
      txt(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, taxa, true); v.setUint32(28, taxa * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
      txt(36, 'data'); v.setUint32(40, n * 2, true);
      for (var i2 = 0; i2 < n; i2++) {
        var s2 = Math.max(-1, Math.min(1, canal[i2]));
        v.setInt16(44 + i2 * 2, s2 < 0 ? s2 * 0x8000 : s2 * 0x7fff, true);
      }
      return b;
    }
    function paraWavProcessado(blob, cb) {
      var AC = window.AudioContext || window.webkitAudioContext;
      var OF = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!AC || !OF || !blob.arrayBuffer) { cb(null); return; }
      blob.arrayBuffer().then(function (bruto) {
        var ctx = new AC();
        return ctx.decodeAudioData(bruto).then(function (dec) {
          try { ctx.close(); } catch (e) {}
          var taxa = 24000;
          var efeito = vozAtiva();
          var off = new OF(1, Math.ceil(dec.duration * taxa) + taxa, taxa); // 1s de folga p/ cauda
          var src = off.createBufferSource(); src.buffer = dec;
          if (efeito === 'robo') {
            var osc = off.createOscillator(); osc.frequency.value = 45; osc.start();
            var anel = off.createGain(); anel.gain.value = 0;
            osc.connect(anel.gain);
            var bp = off.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.5;
            src.connect(anel); anel.connect(bp); bp.connect(off.destination);
          } else if (efeito) {
            var p = criarPitch(off, efeito === 'grave' ? 0.74 : 1.34);
            src.connect(p.entrada); p.saida.connect(off.destination);
          } else {
            src.connect(off.destination);
          }
          src.start(0);
          return off.startRendering().then(function (rend) {
            cb(new Blob([wavBytes(rend)], { type: 'audio/wav' }));
          });
        });
      }).catch(function () { cb(null); }); // não decodificou: envia como veio
    }
    // Coloca o áudio final no campo e envia.
    function enviarAudio(blob, tipoOriginal, extOriginal) {
      paraWavProcessado(blob, function (wav) {
        try {
          var f = wav ? new File([wav], 'voz.wav', { type: 'audio/wav' })
            : new File([blob], 'voz' + extOriginal, { type: tipoOriginal });
          var dt = new DataTransfer();
          dt.items.add(f);
          inputAudio.files = dt.files;
          if (form.requestSubmit) form.requestSubmit(); else form.submit();
        } catch (x) { toast('Não foi possível preparar o áudio.'); }
      });
    }

    var rec = null, pedacos = [], stream = null, timer = null, t0 = 0, decorrido = 0, enviarAoParar = false;
    function fmt(s) { var m = Math.floor(s / 60), ss = Math.floor(s % 60); return m + ':' + (ss < 10 ? '0' : '') + ss; }
    function tempoTotal() { return decorrido + (rec && rec.state === 'recording' ? Date.now() - t0 : 0); }

    // Onda AO VIVO: as barrinhas seguem o volume real do microfone (Web Audio).
    // Se o navegador não tiver AudioContext, fica a animação decorativa do CSS.
    var audioCtx = null, analyser = null, rafOnda = 0, barras = [];
    function desenharOnda() {
      rafOnda = requestAnimationFrame(desenharOnda);
      var dados = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(dados);
      for (var i = 0; i < barras.length; i++) {
        var v = dados[Math.min(i + 2, dados.length - 1)] / 255;
        barras[i].style.height = Math.max(12, Math.round(v * 100)) + '%';
      }
    }
    function ligarOnda(s) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC || !onda) return;
        audioCtx = new AC();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.55;
        audioCtx.createMediaStreamSource(s).connect(analyser);
        barras = Array.prototype.slice.call(onda.children);
        linhaGrav.classList.add('ao-vivo');
        desenharOnda();
      } catch (x) { /* sem Web Audio: onda decorativa */ }
    }
    function desligarOnda() {
      cancelAnimationFrame(rafOnda);
      rafOnda = 0;
      if (audioCtx) { try { audioCtx.close(); } catch (x) {} audioCtx = null; }
      linhaGrav.classList.remove('ao-vivo');
      barras.forEach(function (b) { b.style.height = ''; });
      barras = [];
    }

    function pararTudo() {
      if (timer) clearInterval(timer);
      timer = null;
      desligarOnda();
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
      linhaGrav.classList.remove('pausada');
    }
    function mostrarGravando(mostra) {
      linhaNormal.hidden = mostra; linhaGrav.hidden = !mostra;
      linhaGrav.classList.remove('pausada');
      esconderOuvir(); // qualquer transição encerra a prévia
    }

    btnMic.addEventListener('click', function () {
      // Sem getUserMedia (ex.: HTTP na rede interna): cai no gravador/arquivo do sistema
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
        inputAudio.click();
        return;
      }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
        stream = s; pedacos = []; enviarAoParar = false; decorrido = 0;
        var opts = {};
        if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) opts.mimeType = 'audio/webm;codecs=opus';
        else if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/mp4')) opts.mimeType = 'audio/mp4';
        rec = new MediaRecorder(s, opts); // grava cru; o disfarce/conversão acontece no envio
        var base = (rec.mimeType || 'audio/webm').split(';')[0];
        rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) pedacos.push(ev.data); };
        rec.onstop = function () {
          pararTudo();
          mostrarGravando(false);
          if (!enviarAoParar || !pedacos.length) { pedacos = []; return; }
          var blob = new Blob(pedacos, { type: base });
          var ext = base === 'audio/mp4' ? '.m4a' : base === 'audio/ogg' ? '.ogg' : '.webm';
          enviarAudio(blob, base, ext); // → WAV universal (+ efeito de voz, se escolhido)
        };
        rec.start(250);
        t0 = Date.now();
        tempoEl.textContent = '0:00';
        mostrarGravando(true);
        ligarOnda(s);
        timer = setInterval(function () {
          var seg = tempoTotal() / 1000;
          tempoEl.textContent = fmt(seg);
          if (seg >= 120 && rec.state !== 'inactive') { enviarAoParar = true; rec.stop(); } // máx. 2 min
        }, 250);
      }).catch(function () { toast('Não consegui acessar o microfone.'); });
    });
    form.querySelector('[data-grav-cancelar]').addEventListener('click', function () {
      if (rec && rec.state !== 'inactive') { enviarAoParar = false; rec.stop(); }
      else { pararTudo(); mostrarGravando(false); }
    });
    form.querySelector('[data-grav-enviar]').addEventListener('click', function () {
      if (rec && rec.state !== 'inactive') { enviarAoParar = true; rec.stop(); }
    });
    // ----- Prévia na pausa: ouvir o que já foi gravado antes de enviar -----
    var btnOuvir = form.querySelector('[data-grav-ouvir]');
    var prevAudio = null, prevUrl = '';
    function pararPrevia() {
      if (prevAudio) { try { prevAudio.pause(); } catch (e) {} prevAudio = null; }
      if (prevUrl) { URL.revokeObjectURL(prevUrl); prevUrl = ''; }
      if (btnOuvir) btnOuvir.classList.remove('tocando');
    }
    function esconderOuvir() { pararPrevia(); if (btnOuvir) btnOuvir.hidden = true; }
    if (btnOuvir) btnOuvir.addEventListener('click', function () {
      if (prevAudio) { pararPrevia(); return; } // tocando → para
      if (!rec || rec.state !== 'paused') return;
      try { rec.requestData(); } catch (e) {} // garante o último pedacinho gravado
      setTimeout(function () {
        if (!pedacos.length) return;
        var base = (rec && rec.mimeType ? rec.mimeType : 'audio/webm').split(';')[0];
        var bruto = new Blob(pedacos, { type: base });
        // A prévia passa pelo MESMO processamento do envio: você ouve a voz já
        // disfarçada (se um efeito estiver selecionado), igualzinho ao que chega lá.
        paraWavProcessado(bruto, function (wav) {
          if (prevAudio || !rec || rec.state !== 'paused') return; // mudou de ideia no meio
          prevUrl = URL.createObjectURL(wav || bruto);
          prevAudio = new Audio(prevUrl);
          prevAudio.onended = pararPrevia;
          btnOuvir.classList.add('tocando');
          prevAudio.play().catch(pararPrevia);
        });
      }, 80);
    });

    // Pausar/retomar (como no WhatsApp): a onda congela, o tempo para e dá pra OUVIR a prévia
    var btnPausa = form.querySelector('[data-grav-pausa]');
    if (btnPausa) btnPausa.addEventListener('click', function () {
      if (!rec) return;
      if (rec.state === 'recording' && rec.pause) {
        rec.pause();
        decorrido += Date.now() - t0;
        linhaGrav.classList.add('pausada');
        cancelAnimationFrame(rafOnda); // congela a onda no lugar
        if (btnOuvir) btnOuvir.hidden = false; // pausou: pode ouvir o que já gravou
      } else if (rec.state === 'paused' && rec.resume) {
        esconderOuvir(); // retomou: para a prévia e esconde o botão
        rec.resume();
        t0 = Date.now();
        linhaGrav.classList.remove('pausada');
        if (analyser) desenharOnda();
      }
    });
    // Fallback sem getUserMedia (HTTP na rede interna): o gravador do SISTEMA entrega o
    // arquivo — que também passa pela conversão universal + efeito de voz antes de ir.
    inputAudio.addEventListener('change', function () {
      var f = inputAudio.files && inputAudio.files[0];
      if (!f) return;
      var jaUniversal = /audio\/(mp4|x-m4a|aac|mpeg|wav|x-wav)/.test(f.type);
      if (jaUniversal && !vozAtiva()) { if (form.requestSubmit) form.requestSubmit(); else form.submit(); return; } // já toca em tudo e sem efeito: vai direto
      var ext = f.name && f.name.lastIndexOf('.') > 0 ? f.name.slice(f.name.lastIndexOf('.')) : '.webm';
      enviarAudio(f, f.type || 'audio/webm', ext);
    });
  })();

  /* ---------- Player das mensagens de voz (arrastar busca, velocidade 1x/1,5x/2x) ---------- */
  (function () {
    function fmt(s) { var m = Math.floor(s / 60), ss = Math.floor(s % 60); return m + ':' + (ss < 10 ? '0' : '') + ss; }
    function montarPlayer(box) {
      if (box.__player) return;
      box.__player = true;
      var au = box.querySelector('audio');
      var prog = box.querySelector('.dm-audio-prog');
      var tempo = box.querySelector('[data-audio-tempo]');
      var trilha = box.querySelector('.dm-audio-trilha');
      var vel = box.querySelector('[data-audio-vel]');
      function dur() { return isFinite(au.duration) && au.duration > 0 ? au.duration : 0; }
      function mostrarDur() { if (dur()) tempo.textContent = fmt(dur()); }

      // Onda de voz REAL (como no WhatsApp): decodifica o arquivo e desenha os picos.
      // Se não der (arquivo grande/formato exótico), fica a linha de sempre.
      (function () {
        var AC = window.AudioContext || window.webkitAudioContext;
        var src = au.getAttribute('src');
        if (!AC || !window.fetch || !src) return;
        fetch(src)
          .then(function (r) { return r.ok ? r.arrayBuffer() : Promise.reject(); })
          .then(function (buf) {
            if (buf.byteLength > 8 * 1024 * 1024) return Promise.reject();
            var ctx = new AC();
            return ctx.decodeAudioData(buf).then(function (dec) { try { ctx.close(); } catch (e) {} return dec; });
          })
          .then(function (dec) {
            // nº de barras proporcional ao espaço real (senão vazam por cima do timer)
            var N = Math.max(14, Math.min(40, Math.floor((trilha.clientWidth || 100) / 5)));
            var dados = dec.getChannelData(0);
            var passo = Math.max(1, Math.floor(dados.length / N));
            var picos = [], max = 0;
            for (var i = 0; i < N; i++) {
              var p = 0;
              for (var j = i * passo; j < (i + 1) * passo && j < dados.length; j += 24) {
                var v = Math.abs(dados[j]);
                if (v > p) p = v;
              }
              picos.push(p);
              if (p > max) max = p;
            }
            if (!max) return;
            var barras = picos.map(function (p2) {
              return '<i style="height:' + Math.max(15, Math.round((p2 / max) * 100)) + '%"></i>';
            }).join('');
            trilha.classList.add('com-onda');
            trilha.innerHTML = '<span class="onda-base">' + barras + '</span>'
              + '<span class="dm-audio-prog"><span class="onda-cheia" style="width:' + trilha.clientWidth + 'px">' + barras + '</span></span>';
            prog = trilha.querySelector('.dm-audio-prog'); // o timeupdate passa a mover a onda colorida
          })
          .catch(function () {});
      })();
      au.addEventListener('loadedmetadata', function () {
        if (isFinite(au.duration)) { mostrarDur(); return; }
        // WebM antigo sem duração nos metadados: força o navegador a calcular
        au.currentTime = 1e7;
        au.addEventListener('durationchange', function arruma() {
          if (!isFinite(au.duration)) return;
          au.removeEventListener('durationchange', arruma);
          au.currentTime = 0;
          mostrarDur();
        });
      });
      if (au.readyState >= 1) mostrarDur(); // metadados já estavam prontos antes do listener
      au.addEventListener('timeupdate', function () {
        var d = dur();
        if (d) prog.style.width = (au.currentTime / d) * 100 + '%';
        if (!au.paused || au.currentTime > 0) tempo.textContent = fmt(au.currentTime);
      });
      au.addEventListener('play', function () {
        document.querySelectorAll('.dm-audio audio').forEach(function (o) { if (o !== au) o.pause(); });
        box.classList.add('tocando');
        if (vel) vel.hidden = false;
      });
      au.addEventListener('pause', function () { box.classList.remove('tocando'); });
      au.addEventListener('ended', function () {
        box.classList.remove('tocando');
        prog.style.width = '0%';
        au.currentTime = 0;
        mostrarDur();
        if (vel) vel.hidden = true;
      });
      // Velocidade: 1x → 1,5x → 2x (como no WhatsApp)
      if (vel) vel.addEventListener('click', function () {
        var prox = au.playbackRate >= 2 ? 1 : au.playbackRate >= 1.5 ? 2 : 1.5;
        au.playbackRate = prox;
        vel.textContent = (prox === 1.5 ? '1,5' : prox) + 'x';
      });
      // Buscar: clique OU arrasto na trilha
      var buscando = false;
      function buscar(ev) {
        var d = dur();
        if (!d) return;
        var r = trilha.getBoundingClientRect();
        au.currentTime = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * d;
      }
      trilha.addEventListener('pointerdown', function (ev) {
        buscando = true;
        try { trilha.setPointerCapture(ev.pointerId); } catch (x) {}
        buscar(ev);
      });
      trilha.addEventListener('pointermove', function (ev) { if (buscando) buscar(ev); });
      ['pointerup', 'pointercancel'].forEach(function (evn) {
        trilha.addEventListener(evn, function () { buscando = false; });
      });
    }
    document.querySelectorAll('.dm-audio').forEach(montarPlayer);
    // Bolha que chegou por SSE/AJAX: liga o player dela também
    document.addEventListener('dm:nova', function (e) {
      var el = e.detail;
      if (el && el.querySelectorAll) el.querySelectorAll('.dm-audio').forEach(montarPlayer);
    });
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-audio-play]');
      if (!b) return;
      var au = b.closest('.dm-audio').querySelector('audio');
      if (au.paused) au.play();
      else au.pause();
    });
  })();

  /* ---------- Responder mensagem (citação estilo WhatsApp) ----------
     Mobile: arrastar a bolha para a DIREITA responde. Desktop: botão ↩ na bolha.
     A barra "Respondendo a…" aparece sobre o compositor; a citação vai junto. ---------- */
  (function () {
    var msgs = document.getElementById('dmMsgs');
    var form = document.querySelector('.dm-composer');
    if (!msgs || !form) return;
    var bar = form.querySelector('[data-resp-bar]');
    var inpId = form.querySelector('[data-resp-id]');
    var elAutor = form.querySelector('[data-resp-autor]');
    var elTrecho = form.querySelector('[data-resp-trecho]');
    var ta = form.querySelector('textarea');
    if (!bar || !inpId) return;

    function trechoDe(bolha) {
      var t = bolha.querySelector('.dm-bolha-txt');
      if (t && t.textContent.trim()) return t.textContent.trim().slice(0, 90);
      if (bolha.querySelector('.dm-audio')) return 'Mensagem de voz';
      if (bolha.querySelector('.dm-bolha-img, .dm-storyprev-img')) return 'Foto';
      if (bolha.querySelector('.dm-bolha-video')) return 'Vídeo';
      return 'Mensagem';
    }
    function iniciarResposta(bolha) {
      if (!bolha || bolha.querySelector('.dm-apagada')) return;
      inpId.value = bolha.getAttribute('data-id') || '';
      if (!inpId.value) return;
      elAutor.textContent = bolha.classList.contains('minha') ? 'Você' : (form.getAttribute('data-resp-rotulo') || 'Mensagem');
      elTrecho.textContent = trechoDe(bolha);
      bar.hidden = false;
      if (ta) ta.focus();
    }
    function cancelarResposta() { inpId.value = ''; bar.hidden = true; }
    form.querySelector('[data-resp-cancelar]').addEventListener('click', cancelarResposta);

    // Desktop: botão ↩ | Mobile também tem o botão dentro do menu de segurar (via clique nele)
    msgs.addEventListener('click', function (e) {
      var b = e.target.closest('[data-responder-msg]');
      if (b) iniciarResposta(b.closest('.dm-bolha'));
      var cita = e.target.closest('[data-ir-msg]');
      if (cita) {
        var alvo = msgs.querySelector('.dm-bolha[data-id="' + cita.getAttribute('data-ir-msg') + '"]');
        if (alvo) {
          alvo.scrollIntoView({ block: 'center', behavior: 'smooth' });
          alvo.classList.add('destacada');
          setTimeout(function () { alvo.classList.remove('destacada'); }, 1400);
        }
      }
    });

    // Mobile: arrastar a bolha pra direita (a bolha acompanha o dedo e volta com mola)
    var swB = null, swX = 0, swY = 0, swOn = false;
    msgs.addEventListener('pointerdown', function (e) {
      var b = e.target.closest('.dm-bolha');
      if (!b || e.pointerType === 'mouse') return;
      if (e.target.closest('.dm-audio-trilha, .dm-audio-play, .dm-audio-vel')) return; // player tem gestos próprios
      swB = b; swX = e.clientX; swY = e.clientY; swOn = false;
    });
    msgs.addEventListener('pointermove', function (e) {
      if (!swB) return;
      var dx = e.clientX - swX, dy = e.clientY - swY;
      if (!swOn && dx > 14 && Math.abs(dx) > Math.abs(dy) * 1.4) swOn = true;
      if (swOn) {
        swB.style.transition = 'none';
        swB.style.transform = 'translateX(' + Math.min(72, dx) + 'px)';
      }
    });
    function swFim(e) {
      if (!swB) return;
      var dx = e ? e.clientX - swX : 0;
      var b = swB; swB = null;
      if (swOn) {
        b.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
        b.style.transform = '';
        setTimeout(function () { b.style.transition = ''; }, 220);
        if (dx > 48) iniciarResposta(b);
      }
      swOn = false;
    }
    msgs.addEventListener('pointerup', swFim);
    msgs.addEventListener('pointercancel', function () { swFim(null); });
  })();

  /* ---------- Direct no celular: conversa em tela cheia que acompanha o teclado ----------
     A conversa fica position:fixed com altura = visualViewport (o teclado "empurra" o
     compositor para cima em vez de cobri-lo) e, se a pessoa estava no fim, continua no fim. */
  (function () {
    var sec = document.querySelector('.direct.tem-conversa .direct-conversa');
    if (!sec) return;
    var msgs = document.getElementById('dmMsgs');
    var mob = window.matchMedia('(max-width: 899px)');
    var raiz = document.documentElement;
    function noFim() { return !msgs || (msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight) < 90; }
    function ajustar() {
      if (!mob.matches || !window.visualViewport) { raiz.style.removeProperty('--dm-vh'); raiz.style.removeProperty('--dm-top'); return; }
      var vv = window.visualViewport, fim = noFim();
      raiz.style.setProperty('--dm-vh', Math.round(vv.height) + 'px');
      raiz.style.setProperty('--dm-top', Math.round(vv.offsetTop) + 'px');
      if (fim && msgs) requestAnimationFrame(function () { msgs.scrollTop = msgs.scrollHeight; });
    }
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', ajustar);
      window.visualViewport.addEventListener('scroll', ajustar);
    }
    window.addEventListener('resize', ajustar);
    ajustar();
    // Nome no cabeçalho abre o perfil (no celular o botão "Ver perfil" não aparece)
    var cab = sec.querySelector('.dm-cab-txt[data-perfil]');
    if (cab) {
      cab.addEventListener('click', function () { location.href = cab.getAttribute('data-perfil'); });
      cab.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cab.click(); } });
    }
  })();

  /* ---------- Direct (mensagens): Enter envia, auto-scroll, editar ---------- */
  (function () {
    var msgs = document.getElementById('dmMsgs');

    // Rola para o fim da conversa.
    if (msgs) msgs.scrollTop = msgs.scrollHeight;

    // Enter envia (Shift+Enter = nova linha) + auto-crescer.
    var ta = document.querySelector('.dm-composer textarea[data-enter-envia]');
    if (ta) {
      function ajustar() { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 130) + 'px'; }
      ta.addEventListener('input', ajustar);
      ta.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          if (window.__mencaoAberta && window.__mencaoAberta()) return; // escolhe a pessoa da lista do @
          e.preventDefault();
          var form = ta.form;
          var fi = form && form.querySelector('[data-foto]');
          var vi = form && form.querySelector('[data-video]');
          var temFoto = (fi && fi.files && fi.files.length) || (vi && vi.files && vi.files.length);
          if (form && (ta.value.trim() || temFoto)) {
            if (form.requestSubmit) form.requestSubmit(); else form.submit();
          }
        }
      });
      if (!window.matchMedia('(max-width: 899px)').matches || ta.value) {
        ta.focus();
        var v = ta.value; ta.value = ''; ta.value = v; // cursor ao fim
      }
    }

    // Editar mensagem (inline, AJAX).
    if (msgs) {
      var CSRF = (document.querySelector('meta[name="csrf-token"]') || {}).content
        || (document.querySelector('meta[name="csrf-token"]') && document.querySelector('meta[name="csrf-token"]').getAttribute('content')) || '';
      var url = msgs.getAttribute('data-editar-url') || '/mensagens/editar';

      // Mobile: SEGURAR a bolha abre o menu de ações (como WhatsApp/Instagram).
      // No desktop os botõezinhos continuam aparecendo no hover.
      (function () {
        var menu = null, alvo = null;
        function montarMenu() {
          if (menu) return;
          menu = document.createElement('div');
          menu.className = 'msg-menu';
          menu.hidden = true;
          menu.innerHTML =
            '<div class="msg-menu-fundo" data-mm-fechar></div>'
            + '<div class="msg-menu-box">'
            + '<button type="button" class="msg-menu-op" data-mm-responder><svg class="msg-menu-ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>Responder</button>'
            + '<button type="button" class="msg-menu-op" data-mm-editar><svg class="msg-menu-ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>Editar</button>'
            + '<button type="button" class="msg-menu-op perigo" data-mm-apagar><svg class="msg-menu-ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>Apagar para todos</button>'
            + '<button type="button" class="msg-menu-op" data-mm-fechar>Cancelar</button>'
            + '</div>';
          document.body.appendChild(menu);
          menu.addEventListener('click', function (e) {
            var bolha = alvo;
            if (e.target.closest('[data-mm-responder]')) {
              fecharMenu();
              var rb = bolha && bolha.querySelector('[data-responder-msg]');
              if (rb) rb.click();
              return;
            }
            if (e.target.closest('[data-mm-editar]')) {
              fecharMenu();
              var ed = bolha && bolha.querySelector('[data-editar-msg]');
              if (ed) ed.click();
            } else if (e.target.closest('[data-mm-apagar]')) {
              fecharMenu();
              var ap = bolha && bolha.querySelector('[data-apagar-msg]');
              if (ap) ap.click();
            } else if (e.target.closest('[data-mm-fechar]') || e.target === menu) {
              fecharMenu();
            }
          });
        }
        function abrirMenu(bolha) {
          montarMenu();
          alvo = bolha;
          menu.querySelector('[data-mm-editar]').hidden = !bolha.querySelector('[data-editar-msg]');
          menu.hidden = false;
          try { if (navigator.vibrate) navigator.vibrate(25); } catch (x) {}
        }
        function fecharMenu() {
          if (menu) menu.hidden = true;
          if (alvo) alvo.classList.remove('segurando');
          alvo = null;
        }

        var lpTimer = 0, lpBolha = null, lpX = 0, lpY = 0, lpDisparou = false;
        function cancelarLp() {
          clearTimeout(lpTimer);
          if (lpBolha && lpBolha !== alvo) lpBolha.classList.remove('segurando');
          lpBolha = null;
        }
        msgs.addEventListener('pointerdown', function (e) {
          if (e.pointerType !== 'touch') return;
          if (e.target.closest('.dm-audio-trilha, .dm-audio-play, .dm-audio-vel')) return; // player tem gestos próprios
          var bolha = e.target.closest('.dm-bolha.minha');
          if (!bolha || !bolha.querySelector('[data-apagar-msg]')) return; // apagada ou sem ações
          lpBolha = bolha; lpX = e.clientX; lpY = e.clientY; lpDisparou = false;
          bolha.classList.add('segurando');
          lpTimer = setTimeout(function () { lpDisparou = true; abrirMenu(bolha); }, 480);
        });
        msgs.addEventListener('pointermove', function (e) {
          if (lpBolha && (Math.abs(e.clientX - lpX) > 12 || Math.abs(e.clientY - lpY) > 12)) cancelarLp();
        });
        msgs.addEventListener('pointerup', cancelarLp);
        msgs.addEventListener('pointercancel', cancelarLp);
        msgs.addEventListener('contextmenu', function (e) { if (lpDisparou || lpBolha) e.preventDefault(); });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecharMenu(); });
      })();

      // Apagar para todos (AJAX): a bolha vira "Mensagem apagada" na hora
      msgs.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-apagar-msg]');
        if (!btn) return;
        if (!window.confirm('Apagar esta mensagem para todos? Não dá para desfazer.')) return;
        btn.disabled = true;
        fetch('/mensagens/apagar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch' },
          body: JSON.stringify({ escopo: btn.getAttribute('data-escopo'), id: btn.getAttribute('data-id') }),
        })
          .then(function (r) { return r.ok ? r.json() : r.json().then(function (d) { throw new Error(d.erro || 'Falha'); }); })
          .then(function () {
            var bolha = btn.closest('.dm-bolha');
            var hora = bolha.querySelector('.dm-hora');
            bolha.className = bolha.className.replace(' tem-img', '');
            bolha.innerHTML = '<div class="dm-bolha-txt dm-apagada"><svg class="dm-apagada-ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="4.9" y1="4.9" x2="19.1" y2="19.1"/></svg>Mensagem apagada</div>'
              + '<div class="dm-bolha-meta"><span class="dm-hora">' + (hora ? hora.textContent : '') + '</span></div>';
          })
          .catch(function (err) { btn.disabled = false; alert(err.message || 'Não foi possível apagar.'); });
      });

      msgs.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-editar-msg]');
        if (!btn) return;
        var bolha = btn.closest('.dm-bolha');
        var elTxt = bolha.querySelector('.dm-bolha-txt');
        if (bolha.querySelector('.dm-edit-box')) return; // já editando
        var original = elTxt.textContent;

        var box = document.createElement('div');
        box.className = 'dm-edit-box';
        var input = document.createElement('textarea');
        input.className = 'dm-edit-input';
        input.value = original;
        var acoes = document.createElement('div');
        acoes.className = 'dm-edit-acoes';
        var salvar = document.createElement('button'); salvar.type = 'button'; salvar.className = 'btn btn-primario btn-sm'; salvar.textContent = 'Salvar';
        var cancelar = document.createElement('button'); cancelar.type = 'button'; cancelar.className = 'btn btn-secundario btn-sm'; cancelar.textContent = 'Cancelar';
        acoes.appendChild(cancelar); acoes.appendChild(salvar);
        box.appendChild(input); box.appendChild(acoes);
        elTxt.style.display = 'none';
        bolha.insertBefore(box, elTxt.nextSibling);
        input.focus(); input.setSelectionRange(original.length, original.length);
        input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px';

        function fechar() { box.remove(); elTxt.style.display = ''; }
        cancelar.addEventListener('click', fechar);
        input.addEventListener('keydown', function (ev) {
          if (ev.key === 'Escape') { ev.preventDefault(); fechar(); }
          if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); salvar.click(); }
        });
        salvar.addEventListener('click', function () {
          var novo = input.value.trim();
          if (!novo || novo === original) { fechar(); return; }
          salvar.disabled = true;
          fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch' },
            body: JSON.stringify({ escopo: btn.getAttribute('data-escopo'), id: btn.getAttribute('data-id'), texto: novo }),
          })
            .then(function (r) { return r.ok ? r.json() : r.json().then(function (d) { throw new Error(d.erro || 'Falha'); }); })
            .then(function (d) {
              elTxt.textContent = d.texto;
              var ed = bolha.querySelector('.dm-editada');
              if (ed) ed.hidden = false;
              fechar();
            })
            .catch(function (err) { salvar.disabled = false; alert(err.message || 'Não foi possível editar.'); });
        });
      });
    }
  })();

  /* ---------- @menções: autocomplete (estilo Twitter) ---------- */
  (function () {
    var campos = document.querySelectorAll('[data-mencoes]');
    if (!campos.length) return;

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function ini(nome) { return (String(nome || '').trim()[0] || '?').toUpperCase(); }

    var box = document.createElement('div');
    box.className = 'mencao-lista';
    box.hidden = true;
    document.body.appendChild(box);

    var ativo = null, itens = [], sel = -1, inicioTermo = 0, timer = null;

    function fechar() { box.hidden = true; ativo = null; itens = []; sel = -1; }
    function posicionar(el) {
      var r = el.getBoundingClientRect();
      box.style.left = (window.scrollX + r.left) + 'px';
      box.style.top = (window.scrollY + r.bottom + 4) + 'px';
      box.style.width = Math.max(230, Math.min(r.width, 340)) + 'px';
    }
    // Sem espaço embaixo (campo do Direct, no pé da tela): a lista abre para cima do campo
    function encaixar() {
      if (!ativo || box.hidden) return;
      var r = ativo.getBoundingClientRect();
      if (r.bottom + 4 + box.offsetHeight > window.innerHeight && r.top > box.offsetHeight + 8) {
        box.style.top = (window.scrollY + r.top - box.offsetHeight - 6) + 'px';
      }
    }
    // Lista local (participantes do grupo no Direct): filtra pelo nome ou @usuário, sem acento
    function semAcento(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
    function filtrarLocal(el, termo) {
      var lista = [];
      try { lista = JSON.parse(el.getAttribute('data-mencoes-lista') || '[]'); } catch (x) { lista = []; }
      var t = semAcento(termo);
      return lista.filter(function (u) {
        if (!t) return true;
        return semAcento(u.usuario).indexOf(t) === 0 || semAcento(u.nome).split(/\s+/).some(function (p) { return p.indexOf(t) === 0; });
      }).slice(0, 8);
    }
    function render() {
      if (!itens.length) { box.hidden = true; return; }
      box.innerHTML = itens.map(function (u, i) {
        var av = u.foto_perfil ? '<img src="' + esc(u.foto_perfil) + '" alt="">' : ini(u.nome);
        return '<button type="button" class="mencao-item' + (i === sel ? ' sel' : '') + '" data-i="' + i + '">' +
          '<span class="mencao-av">' + av + '</span>' +
          '<span class="mencao-txt"><span class="mencao-nome">' + esc(u.nome) + '</span>' +
          '<span class="mencao-user">@' + esc(u.usuario) + '</span></span></button>';
      }).join('');
      box.hidden = false;
      encaixar();
    }
    function tokenAntes(el) {
      var v = el.value.slice(0, el.selectionStart);
      var m = v.match(/(^|[\s(.,!?:;])@([a-zA-Z0-9_.]*)$/);
      if (!m) return null;
      return { termo: m[2], inicio: el.selectionStart - m[2].length - 1 };
    }
    function buscar(el) {
      var t = tokenAntes(el);
      if (!t) { fechar(); return; }
      ativo = el; inicioTermo = t.inicio; posicionar(el);
      clearTimeout(timer);
      if (el.hasAttribute('data-mencoes-lista')) { itens = filtrarLocal(el, t.termo); sel = itens.length ? 0 : -1; render(); return; }
      timer = setTimeout(function () {
        fetch('/mencoes?q=' + encodeURIComponent(t.termo))
          .then(function (r) { return r.json(); })
          .then(function (d) { if (ativo !== el) return; itens = d || []; sel = itens.length ? 0 : -1; render(); })
          .catch(function () {});
      }, 130);
    }
    function inserir(el, u) {
      var fim = el.selectionStart;
      var v = el.value;
      el.value = v.slice(0, inicioTermo) + '@' + u.usuario + ' ' + v.slice(fim);
      var pos = inicioTermo + u.usuario.length + 2;
      el.setSelectionRange(pos, pos);
      fechar(); el.focus();
    }

    campos.forEach(function (el) {
      el.addEventListener('input', function () { buscar(el); });
      el.addEventListener('keydown', function (e) {
        if (box.hidden || ativo !== el || !itens.length) return;
        if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % itens.length; render(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + itens.length) % itens.length; render(); }
        else if (e.key === 'Enter' || e.key === 'Tab') { if (sel >= 0 && itens[sel]) { e.preventDefault(); inserir(el, itens[sel]); } }
        else if (e.key === 'Escape') { fechar(); }
      });
      el.addEventListener('blur', function () { setTimeout(fechar, 150); });
    });
    box.addEventListener('mousedown', function (e) {
      var b = e.target.closest('.mencao-item');
      if (!b || !ativo) return;
      e.preventDefault();
      inserir(ativo, itens[parseInt(b.getAttribute('data-i'), 10)]);
    });
    window.addEventListener('scroll', function (e) { if (!box.hidden && !box.contains(e.target)) fechar(); }, true);
    // O Enter do Direct (envia) consulta isto: com a lista aberta, o Enter escolhe a pessoa
    window.__mencaoAberta = function () { return !box.hidden && !!ativo && itens.length > 0; };
  })();

  /* ---------- Colar imagem (Ctrl+V / "Colar" no celular) anexa a foto ----------
     Vale para o compositor do post, o campo de comentário e o Direct: a imagem da
     área de transferência (print, foto copiada de outro app) entra no seletor de
     foto do formulário e a prévia aparece como se tivesse sido escolhida na galeria.
     Texto colado segue normal — só intercepta quando há imagem. */
  (function () {
    var EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
    function imagemColada(e) {
      var cd = e.clipboardData;
      if (!cd) return null;
      var itens = cd.items || [];
      for (var i = 0; i < itens.length; i++) {
        if (itens[i].kind === 'file' && /^image\//.test(itens[i].type || '')) {
          var f = itens[i].getAsFile();
          if (f) return f;
        }
      }
      var arqs = cd.files || [];
      for (var j = 0; j < arqs.length; j++) if (/^image\//.test(arqs[j].type || '')) return arqs[j];
      return null;
    }
    // Onde a imagem entra: (1) o formulário em foco; (2) a folha de comentários aberta;
    // (3) o compositor do post / do chat. O seletor de story (data-story-picker) fica de fora.
    function seletorDestino(e) {
      var form = e.target && e.target.closest ? e.target.closest('form') : null;
      var sel = form && form.querySelector('[data-reply-input], [data-foto]:not([data-story-picker])');
      if (sel) return sel;
      var bloco = document.querySelector('.tw-comentarios-bloco:not([hidden])');
      sel = bloco && bloco.querySelector('[data-reply-input]');
      if (sel) return sel;
      return document.querySelector('form.post-compositor [data-foto], form [data-foto]:not([data-story-picker])');
    }
    document.addEventListener('paste', function (e) {
      var f = imagemColada(e);
      if (!f) return; // texto: deixa o navegador colar normalmente
      var input = seletorDestino(e);
      if (!input) return;
      e.preventDefault();
      var tipo = f.type || 'image/png';
      if (!EXT[tipo]) { toast('Só dá para colar imagem PNG, JPG, GIF ou WEBP.'); return; }
      var nome = 'colada-' + Date.now() + '.' + EXT[tipo];
      var arq;
      try { arq = new File([f], nome, { type: tipo }); } catch (x) { arq = f; }
      var dt = new DataTransfer();
      dt.items.add(arq);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      var campo = input.form && input.form.querySelector('textarea, input[name="texto"]');
      if (campo && document.activeElement !== campo) campo.focus();
      toast('Imagem colada.');
    });
  })();

  /* ---------- Compositor: emoji + foto + câmera + preview ---------- */
  (function () {
    // Preview do anexo (imagem OU vídeo escolhido/capturado)
    function mostrarPreview(form) {
      if (!form) return;
      var prev = form.querySelector('[data-preview]');
      if (!prev) return;
      prev.innerHTML = '';
      var algum = false;
      [{ sel: '[data-foto]', tag: 'img' }, { sel: '[data-video]', tag: 'video' }].forEach(function (t) {
        var input = form.querySelector(t.sel);
        var f = input && input.files && input.files[0];
        if (!f) return;
        if (t.tag === 'img' && input.files.length > 1) { algum = true; return; } // várias fotos: a tira do compositor desenha
        algum = true;
        var wrap = document.createElement('div'); wrap.className = 'anexo-item';
        var el = document.createElement(t.tag);
        el.src = URL.createObjectURL(f);
        if (t.tag === 'video') { el.controls = true; el.muted = true; el.playsInline = true; }
        wrap.appendChild(el);
        var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'anexo-remover'; rm.setAttribute('aria-label', 'Remover'); rm.innerHTML = '&times;';
        rm.addEventListener('click', function () {
          input.value = '';
          input.dispatchEvent(new Event('change', { bubbles: true }));
        });
        wrap.appendChild(rm);
        prev.appendChild(wrap);
      });
      prev.hidden = !algum;
    }
    document.addEventListener('change', function (e) {
      var input = e.target.closest('[data-foto], [data-video]');
      if (!input) return;
      var f = input.files && input.files[0];
      // Vídeo comprimido pelo iPhone (post / Direct): avisa; "trocar" limpa a escolha
      if (f && f.type.indexOf('video/') === 0 && window.__checarVideo) {
        window.__checarVideo(f).then(function (ok) {
          if (!ok) { input.value = ''; }
          mostrarPreview(input.form);
          input.form && input.form.dispatchEvent(new Event('input', { bubbles: true }));
        });
        return;
      }
      mostrarPreview(input.form);
    });

    // Botão "Foto" → abre a galeria
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-foto-btn]');
      if (!b || !b.form) return;
      var input = b.form.querySelector('[data-foto]');
      if (input) { input.removeAttribute('capture'); input.click(); }
    });

    // ----- Seletor de emoji -----
    var EMOJIS = ('😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🥳 '
      + '🤩 😏 😒 😞 😔 😟 😕 🙁 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🤭 🤫 🤥 😶 😐 😑 😬 🙄 😯 😲 🥱 😴 🤤 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤠 '
      + '👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ✋ 🖐️ 🖖 👋 🤝 🙏 💪 👏 🙌 👐 ✊ '
      + '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💕 💞 💓 💗 💖 💘 💝 💯 🔥 ⭐ ✨ 🎉 🎊 🎈 🎁 🎂 🍰 🧁 🍫 🍬 🍭 🍿 🍔 🍟 🍕 🌭 🥪 🌮 🥗 🍜 ☕ 🧋 🥤 🍺 🍻 🥂 '
      + '⚽ 🏀 🎮 🎯 🎸 🎤 🎧 📱 💻 🚗 ✈️ 🏆 🥇 👀 ✅ ❌ ⚡').split(' ').filter(Boolean);
    var painel = null, alvoTexto = null;
    function montarPainel() {
      if (painel) return;
      painel = document.createElement('div'); painel.className = 'emoji-painel'; painel.hidden = true;
      painel.innerHTML = '<div class="emoji-grade">' + EMOJIS.map(function (e) { return '<button type="button" class="emoji-b">' + e + '</button>'; }).join('') + '</div>';
      document.body.appendChild(painel);
      painel.addEventListener('mousedown', function (ev) { ev.preventDefault(); }); // mantém foco/seleção do campo
      painel.addEventListener('click', function (ev) { var b = ev.target.closest('.emoji-b'); if (b && alvoTexto) inserirNoCampo(alvoTexto, b.textContent); });
      document.addEventListener('click', function (ev) { if (painel.hidden) return; if (ev.target.closest('[data-emoji]')) return; if (!painel.contains(ev.target)) painel.hidden = true; });
    }
    function inserirNoCampo(campo, txt) {
      var s = campo.selectionStart, e = campo.selectionEnd, v = campo.value;
      if (s == null) { s = e = v.length; }
      campo.value = v.slice(0, s) + txt + v.slice(e);
      var pos = s + txt.length; try { campo.setSelectionRange(pos, pos); } catch (x) {}
      campo.focus(); campo.dispatchEvent(new Event('input', { bubbles: true }));
    }
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-emoji]');
      if (!b) return;
      montarPainel();
      alvoTexto = b.form ? b.form.querySelector('[data-texto]') : null;
      if (painel.hidden) {
        painel.hidden = false;
        var r = b.getBoundingClientRect(), pr = painel.getBoundingClientRect();
        var top = window.scrollY + r.top - pr.height - 8;
        if (top < window.scrollY + 8) top = window.scrollY + r.bottom + 8;
        var left = window.scrollX + Math.min(r.left, window.innerWidth - pr.width - 10);
        painel.style.top = top + 'px'; painel.style.left = Math.max(8, left) + 'px';
      } else { painel.hidden = true; }
    });

    // ----- Câmera (getUserMedia) — tela cheia estilo rede social: flip, obturador, zoom por pinça -----
    var camModal = null, camVideo = null, camZoomEl = null, camStream = null, camForm = null;
    var camFacing = 'environment', camTrocando = false;
    var camZoom = 1, camZoomMax = 5, camUsaZoomNativo = false;
    var zPtrs = {}, zPinch0 = 0, zZoom0 = 1, zTap = 0;
    var FLIP_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>';

    function montarCamera() {
      if (camModal) return;
      camModal = document.createElement('div'); camModal.className = 'cam-modal'; camModal.hidden = true;
      camModal.innerHTML =
        '<video class="cam-video" autoplay playsinline muted></video>'
        + '<div class="cam-topo">'
        + '<button type="button" class="cam-x" data-cam-cancelar aria-label="Fechar">&times;</button>'
        + '<button type="button" class="cam-flip" data-cam-flip aria-label="Virar câmera (frontal/traseira)">' + FLIP_SVG + '</button>'
        + '</div>'
        + '<div class="cam-zoom" data-cam-zoom hidden>1.0x</div>'
        + '<div class="cam-rec" data-cam-rec hidden><span class="cam-rec-dot"></span><span data-cam-rec-tempo>0:00</span></div>'
        + '<div class="cam-dica">Toque para foto · segure para vídeo</div>'
        + '<div class="cam-barra"><button type="button" class="cam-shutter" data-cam-capturar aria-label="Tirar foto ou segurar para gravar vídeo"></button></div>';
      document.body.appendChild(camModal);
      camVideo = camModal.querySelector('video');
      camZoomEl = camModal.querySelector('[data-cam-zoom]');
      camModal.querySelector('[data-cam-cancelar]').addEventListener('click', fecharCamera);
      camModal.querySelector('[data-cam-flip]').addEventListener('click', virarCamera);

      // Obturador estilo WhatsApp: toque = foto, segurar = grava vídeo (solta para enviar)
      var shutter = camModal.querySelector('[data-cam-capturar]');
      var holdTimer = 0, viaPointer = false;
      shutter.addEventListener('pointerdown', function (e) {
        viaPointer = true;
        try { shutter.setPointerCapture(e.pointerId); } catch (x) {}
        holdTimer = setTimeout(iniciarVideo, 350);
      });
      shutter.addEventListener('pointerup', function () {
        clearTimeout(holdTimer);
        if (camRec) pararVideo(true);
        else capturar();
        setTimeout(function () { viaPointer = false; }, 400);
      });
      shutter.addEventListener('pointercancel', function () {
        clearTimeout(holdTimer);
        if (camRec) pararVideo(false);
      });
      shutter.addEventListener('click', function () { if (!viaPointer) capturar(); }); // teclado
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && camModal && !camModal.hidden) fecharCamera(); });

      // Zoom: pinça (2 dedos) + duplo-toque alterna 1x/2x
      camVideo.addEventListener('pointerdown', function (e) {
        zPtrs[e.pointerId] = { x: e.clientX, y: e.clientY };
        var ids = Object.keys(zPtrs);
        if (ids.length === 2) {
          var a = zPtrs[ids[0]], b = zPtrs[ids[1]];
          zPinch0 = Math.hypot(a.x - b.x, a.y - b.y); zZoom0 = camZoom;
        } else if (ids.length === 1) {
          var agora = Date.now();
          if (agora - zTap < 300) { setZoom(camZoom > 1.5 ? 1 : 2); zTap = 0; } else zTap = agora;
        }
      });
      camVideo.addEventListener('pointermove', function (e) {
        if (!zPtrs[e.pointerId]) return;
        zPtrs[e.pointerId].x = e.clientX; zPtrs[e.pointerId].y = e.clientY;
        var ids = Object.keys(zPtrs);
        if (ids.length === 2 && zPinch0) {
          var a = zPtrs[ids[0]], b = zPtrs[ids[1]];
          setZoom(zZoom0 * (Math.hypot(a.x - b.x, a.y - b.y) / zPinch0));
        }
      });
      function zUp(e) { delete zPtrs[e.pointerId]; if (Object.keys(zPtrs).length < 2) zPinch0 = 0; }
      camVideo.addEventListener('pointerup', zUp);
      camVideo.addEventListener('pointercancel', zUp);
    }

    function pararStream() {
      if (camStream) { camStream.getTracks().forEach(function (t) { t.stop(); }); camStream = null; }
    }
    function aplicarZoomVisual() {
      var m = (camFacing === 'user') ? -1 : 1;                 // selfie espelhada
      var z = camUsaZoomNativo ? 1 : camZoom;                  // zoom nativo já mexe no stream
      camVideo.style.transform = 'scaleX(' + m + ') scale(' + z + ')';
    }
    function atualizarZoomBadge() {
      if (!camZoomEl) return;
      if (camZoom <= 1.02) { camZoomEl.hidden = true; }
      else { camZoomEl.hidden = false; camZoomEl.textContent = camZoom.toFixed(1) + 'x'; }
    }
    function setZoom(z) {
      camZoom = Math.max(1, Math.min(camZoomMax, z));
      if (camUsaZoomNativo && camStream) {
        try {
          var track = camStream.getVideoTracks()[0];
          var caps = track.getCapabilities ? track.getCapabilities() : {};
          if (caps.zoom) {
            var nz = caps.zoom.min + (caps.zoom.max - caps.zoom.min) * ((camZoom - 1) / (camZoomMax - 1));
            track.applyConstraints({ advanced: [{ zoom: nz }] }).catch(function () {});
          }
        } catch (e) {}
      }
      aplicarZoomVisual(); atualizarZoomBadge();
    }
    // ----- Gravação de vídeo (segurar o obturador) -----
    var camRec = null, camRecChunks = [], camRecTimer = 0, camRecT0 = 0, camRecEnviar = false;
    function iniciarVideo() {
      if (!window.MediaRecorder || !camStream || camRec) return; // sem suporte: soltar tira foto
      // Bitrate explícito: o padrão do navegador é baixo demais para 1080p e o vídeo sai "quadriculado".
      // 5 Mbps de vídeo × 1 min ≈ 38 MB — cabe no limite de 60 MB do upload.
      var opts = { videoBitsPerSecond: 5000000, audioBitsPerSecond: 128000 };
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')) opts.mimeType = 'video/webm;codecs=vp8,opus';
      else if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('video/webm')) opts.mimeType = 'video/webm';
      else if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('video/mp4')) opts.mimeType = 'video/mp4';
      try { camRec = new MediaRecorder(camStream, opts); } catch (x) { camRec = null; return; }
      camRecChunks = []; camRecEnviar = false;
      camRec.ondataavailable = function (ev) { if (ev.data && ev.data.size) camRecChunks.push(ev.data); };
      camRec.onstop = function () {
        var base = (camRec.mimeType || 'video/webm').split(';')[0];
        camRec = null;
        clearInterval(camRecTimer);
        camModal.querySelector('[data-cam-rec]').hidden = true;
        camModal.querySelector('[data-cam-capturar]').classList.remove('gravando');
        if (!camRecEnviar || !camRecChunks.length) { camRecChunks = []; return; }
        var blob = new Blob(camRecChunks, { type: base });
        camRecChunks = [];
        try {
          var input = camForm && camForm.querySelector('[data-video]');
          if (!input) return;
          var dt = new DataTransfer();
          dt.items.add(new File([blob], base === 'video/mp4' ? 'video.mp4' : 'video.webm', { type: base }));
          input.files = dt.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        } catch (x) {}
        fecharCamera();
      };
      camRec.start(250);
      camRecT0 = Date.now();
      camModal.querySelector('[data-cam-capturar]').classList.add('gravando');
      var chip = camModal.querySelector('[data-cam-rec]');
      var tEl = camModal.querySelector('[data-cam-rec-tempo]');
      chip.hidden = false;
      tEl.textContent = '0:00';
      camRecTimer = setInterval(function () {
        var s = Math.floor((Date.now() - camRecT0) / 1000);
        tEl.textContent = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
        if (s >= 60) pararVideo(true); // máx. 1 min
      }, 300);
    }
    function pararVideo(enviar) {
      if (!camRec || camRec.state === 'inactive') return;
      camRecEnviar = enviar;
      try { camRec.stop(); } catch (x) {}
    }

    // Abre o stream na câmera atual (camFacing), COM microfone (para o vídeo ter som);
    // se o mic for negado, segue só com a câmera. Detecta zoom nativo (hardware).
    function abrirStream() {
      pararStream();
      // Resolução ALTA é obrigatória: sem width/height o navegador entrega 640×480
      // e a foto sai borrada. "ideal" nunca rejeita — o navegador dá o máximo que a câmera tiver.
      var pedir = function (comAudio) {
        return navigator.mediaDevices.getUserMedia({
          video: { facingMode: camFacing, width: { ideal: 1920 }, height: { ideal: 1440 }, frameRate: { ideal: 30 } },
          audio: comAudio,
        });
      };
      return pedir(true).catch(function () { return pedir(false); })
        .then(function (s) {
          camStream = s; camVideo.srcObject = s; camZoom = 1; camUsaZoomNativo = false; camZoomMax = 5;
          try {
            var track = s.getVideoTracks()[0];
            var caps = track.getCapabilities ? track.getCapabilities() : null;
            if (caps && caps.zoom && caps.zoom.max > caps.zoom.min) { camUsaZoomNativo = true; camZoomMax = 6; }
          } catch (e) {}
          aplicarZoomVisual(); atualizarZoomBadge();
        });
    }
    function virarCamera() {
      if (camTrocando) return;
      camTrocando = true;
      var anterior = camFacing;
      camFacing = (camFacing === 'user') ? 'environment' : 'user';
      abrirStream()
        .catch(function () { camFacing = anterior; return abrirStream().catch(function () {}); }) // sem a outra câmera: volta
        .then(function () { camTrocando = false; });
    }
    function fecharCamera() {
      if (camRec && camRec.state !== 'inactive') { camRecEnviar = false; try { camRec.stop(); } catch (x) {} }
      pararStream(); zPtrs = {}; zPinch0 = 0;
      document.body.classList.remove('sem-scroll');
      if (camModal) camModal.hidden = true;
    }

    function capturar() {
      var VW = camVideo.videoWidth, VH = camVideo.videoHeight;
      if (!VW) return;
      // Tamanho do QUADRO visível (container, sem o transform de zoom do vídeo).
      var CW = camModal.clientWidth || window.innerWidth || VW;
      var CH = camModal.clientHeight || window.innerHeight || VH;
      // Recorta o retângulo REALMENTE visível (object-fit:cover) já com o zoom aplicado — a foto sai igual ao preview.
      var cover = Math.max(CW / VW, CH / VH);
      var dz = camUsaZoomNativo ? 1 : camZoom;                 // zoom nativo já veio no frame
      var sw = Math.min(VW, CW / (cover * dz));
      var sh = Math.min(VH, CH / (cover * dz));
      var sx = (VW - sw) / 2, sy = (VH - sh) / 2;
      var outW = Math.round(sw), outH = Math.round(sh);
      var cv = document.createElement('canvas'); cv.width = outW; cv.height = outH;
      var ctx = cv.getContext('2d');
      if (camFacing === 'user') { ctx.translate(outW, 0); ctx.scale(-1, 1); } // selfie espelhada, igual ao preview
      ctx.drawImage(camVideo, sx, sy, sw, sh, 0, 0, outW, outH);
      cv.toBlob(function (blob) {
        if (blob && camForm) {
          var input = camForm.querySelector('[data-foto]');
          if (input) {
            try {
              var dt = new DataTransfer();
              dt.items.add(new File([blob], 'foto.jpg', { type: 'image/jpeg' }));
              input.files = dt.files;
              input.dispatchEvent(new Event('change', { bubbles: true }));
            } catch (x) {}
          }
        }
        fecharCamera();
      }, 'image/jpeg', 0.92);
    }
    function captureFallback(b) {
      var input = b.form && b.form.querySelector('[data-foto]');
      if (input) { input.setAttribute('capture', 'environment'); input.click(); }
    }
    // Celular: abre a CÂMERA NATIVA do aparelho (app de câmera de verdade — HDR,
    // resolução total do sensor, foto ou vídeo). É a mesma qualidade do Instagram.
    // O arquivo volta e cai no campo certo (imagem/vídeo) do form de origem.
    function capturaNativa(form) {
      if (!form) return;
      var tmp = document.createElement('input');
      tmp.type = 'file';
      tmp.accept = 'image/png,image/jpeg,video/mp4,video/quicktime,video/webm';
      tmp.setAttribute('capture', 'environment');
      tmp.className = 'visualmente-oculto';
      document.body.appendChild(tmp);
      tmp.addEventListener('change', function () {
        var f = tmp.files && tmp.files[0];
        tmp.remove();
        if (!f) return;
        var alvo = form.querySelector(f.type.indexOf('video/') === 0 ? '[data-video]' : '[data-foto]');
        if (!alvo) return;
        try {
          var dt = new DataTransfer();
          dt.items.add(f);
          alvo.files = dt.files;
        } catch (x) { return; }
        alvo.dispatchEvent(new Event('change', { bubbles: true }));
      });
      tmp.click();
    }
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-camera]');
      if (!b) return;
      camForm = b.form;
      // Aparelho de toque (celular/tablet): câmera nativa. Desktop: webcam do navegador.
      if (window.matchMedia('(pointer: coarse)').matches) { capturaNativa(b.form); return; }
      camFacing = 'environment'; // começa na traseira; usuário pode virar
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        montarCamera(); camModal.hidden = false; document.body.classList.add('sem-scroll');
        abrirStream().catch(function () { fecharCamera(); captureFallback(b); });
      } else { captureFallback(b); }
    });
  })();

  /* ---------- Data de nascimento: seletores Dia/Mês/Ano (sem o popup nativo do navegador) ---------- */
  (function () {
    var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
                 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    document.querySelectorAll('[data-data-nasc]').forEach(function (wrap) {
      var hid = wrap.querySelector('input[type="hidden"]');
      var sDia = wrap.querySelector('[data-dn-dia]');
      var sMes = wrap.querySelector('[data-dn-mes]');
      var sAno = wrap.querySelector('[data-dn-ano]');
      if (!hid || !sDia || !sMes || !sAno) return;

      var hoje = new Date();
      var v = /^(\d{4})-(\d{2})-(\d{2})/.exec(hid.value || '');
      var ano = v ? +v[1] : 0, mes = v ? +v[2] : 0, dia = v ? +v[3] : 0;

      function opt(sel, valor, rotulo, selecionado) {
        var o = document.createElement('option');
        o.value = valor; o.textContent = rotulo;
        if (selecionado) o.selected = true;
        sel.appendChild(o);
      }
      // fevereiro/meses curtos: a lista de dias encolhe conforme mês/ano escolhidos
      function diasNoMes(m, a) { return m ? new Date(a || 2000, m, 0).getDate() : 31; }
      function montarDias() {
        var max = diasNoMes(+sMes.value, +sAno.value);
        var atual = +sDia.value || dia;
        if (atual > max) atual = 0;
        sDia.innerHTML = '';
        opt(sDia, '', 'Dia', !atual);
        for (var d = 1; d <= max; d++) opt(sDia, d, d, d === atual);
      }
      opt(sMes, '', 'Mês', !mes);
      MESES.forEach(function (nome, i) { opt(sMes, i + 1, nome, i + 1 === mes); });
      opt(sAno, '', 'Ano', !ano);
      for (var a = hoje.getFullYear(); a >= hoje.getFullYear() - 100; a--) opt(sAno, a, a, a === ano);
      montarDias();

      wrap.addEventListener('change', function (e) {
        if (e.target === sMes || e.target === sAno) montarDias();
        var d = +sDia.value, m = +sMes.value, a = +sAno.value;
        hid.value = (d && m && a)
          ? a + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0')
          : '';
      });
    });
  })();

  /* ---------- Contadores que "sobem" ---------- */
  function contarNumeros() {
    var nums = document.querySelectorAll('.numero');
    nums.forEach(function (el) {
      var alvo = parseInt((el.textContent || '').replace(/\D/g, ''), 10);
      if (isNaN(alvo) || alvo <= 0) return;
      var dur = 750, ini = null;
      el.textContent = '0';
      function passo(t) {
        if (!ini) ini = t;
        var p = Math.min((t - ini) / dur, 1);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(eased * alvo);
        if (p < 1) requestAnimationFrame(passo);
      }
      requestAnimationFrame(passo);
    });
  }

  /* ---------- Revelar conteúdo ----------
     Navegação dentro do app (rapido): SEM stagger e sem transform — o conteúdo aparece
     na hora com um fade curtíssimo, como trocar de aba no Instagram. O stagger bonito
     fica só para a primeira entrada da sessão (junto do loader do anjo). */
  function revelar(rapido) {
    document.documentElement.classList.remove('preparando');
    document.body.classList.add('pronto');
    if (rapido) {
      // Navegação: o conteúdo já está na tela desde o HTML (html.mini não esconde nada),
      // então não há o que animar — e sem contarNumeros(), que dava "engasgada" a cada aba.
      return;
    }
    var alvos = document.querySelectorAll('.container > *:not(.modal)');
    alvos.forEach(function (el, i) {
      el.style.setProperty('--d', (Math.min(i, 8) * 60) + 'ms'); // teto no atraso: nada de fila longa
      el.classList.add('reveal');
    });
    setTimeout(contarNumeros, 250);
  }

  function removerLoader(loader) { if (loader && loader.parentNode) loader.parentNode.removeChild(loader); }

  /* ---------- Tela de carregamento ---------- */
  var loader = document.getElementById('loader');
  var mini = document.documentElement.classList.contains('mini');

  if (loader && !mini) {
    // Primeira entrada da sessão: anjo desenhando (cortina sobe).
    document.body.classList.add('travado');
    try { sessionStorage.setItem('anjoVisto', '1'); } catch (e) {}
    window.setTimeout(function () {
      loader.classList.add('subindo');
      document.body.classList.remove('travado');
      revelar(false);
      window.setTimeout(function () { removerLoader(loader); }, 900);
    }, document.body.classList.contains('tema-natal') ? 1800 : 1650); // Natal: o gorro cai no logo antes da cortina subir
  } else {
    // Navegação / F5: sem loader — conteúdo aparece na hora.
    removerLoader(loader);
    revelar(true);
  }

  /* ---------- Avisos da administração: card animado na tela de todo mundo
     (um de cada vez, "Entendi" marca como visto) + prévia AO VIVO no editor do admin ---------- */
  (function () {
    var metaCsrf = document.querySelector('meta[name="csrf-token"]');
    var CSRF = metaCsrf ? metaCsrf.getAttribute('content') : '';
    function animar(slot) { if (!slot) return; slot.classList.remove('animar'); void slot.offsetWidth; slot.classList.add('animar'); }
    function marcarVisto(id) {
      return fetch('/avisos/' + id + '/visto', { method: 'POST', headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch' } }).catch(function () {});
    }

    // --- Para todo mundo: avisos pendentes, em sequência
    var modal = document.querySelector('[data-aviso-modal]');
    if (modal) {
      var slots = Array.prototype.slice.call(modal.querySelectorAll('.aviso-slot'));
      var idx = 0;
      function mostrar(i) { slots.forEach(function (s, j) { s.hidden = j !== i; }); animar(slots[i]); }
      // Espera a cortina do loader (primeira entrada) terminar antes de chamar atenção.
      // Com o tutorial em andamento, o card (e o fundo escuro dele) nem aparecem até ele acabar.
      var atraso = document.documentElement.classList.contains('mini') ? 400 : 2100;
      if (tourPendente()) { modal.hidden = true; modal.setAttribute('aria-hidden', 'true'); }
      aposTour(function () {
        modal.hidden = false; modal.setAttribute('aria-hidden', 'false');
        setTimeout(function () { mostrar(0); }, atraso);
      });
      // O fundo não fecha o aviso (o fechamento genérico de modais não vale aqui)
      modal.addEventListener('click', function (e) { if (e.target === modal) e.stopPropagation(); }, true);
      modal.addEventListener('click', function (e) {
        var ok = e.target.closest('[data-aviso-ok]');
        var link = e.target.closest('[data-av-link]');
        if (!ok && !link) return;
        var slot = slots[idx];
        var card = slot.querySelector('.aviso-card');
        marcarVisto(card.getAttribute('data-aviso-id'));
        if (link) return; // o link abre em outra aba; o card continua até o "Entendi"
        slot.classList.add('saindo');
        setTimeout(function () {
          slot.classList.remove('saindo'); slot.hidden = true;
          idx++;
          if (idx < slots.length) mostrar(idx);
          else { modal.setAttribute('hidden', ''); modal.setAttribute('aria-hidden', 'true'); }
        }, 300);
      });
    }

    // --- Página do aviso (/avisos/:id): entra animado; "Entendi" marca visto e volta
    var pagina = document.querySelector('[data-aviso-pagina]');
    if (pagina) {
      setTimeout(function () { animar(pagina); }, 150);
      pagina.addEventListener('click', function (e) {
        if (!e.target.closest('[data-aviso-ok]')) return;
        var id = pagina.querySelector('.aviso-card').getAttribute('data-aviso-id');
        marcarVisto(id).then(function () { if (window.history.length > 1) window.history.back(); else window.location.href = '/notificacoes'; });
      });
    }

    // --- Admin: editor com prévia ao vivo
    var editor = document.querySelector('[data-aviso-editor]');
    if (!editor) return;
    var previa = editor.querySelector('[data-av-previa]');
    var card = previa.querySelector('.aviso-card');
    var el = {
      emoji: card.querySelector('[data-av-emoji]'), titulo: card.querySelector('[data-av-titulo]'),
      msg: card.querySelector('[data-av-msg]'), link: card.querySelector('[data-av-link]'), data: card.querySelector('[data-av-data]'),
    };
    var contador = editor.querySelector('[data-av-contador]');
    function val(nome) {
      var i = editor.querySelector('[data-av-in="' + nome + '"]' + (nome === 'tema' ? ':checked' : ''));
      return i ? i.value : '';
    }
    function atualizar() {
      el.emoji.textContent = val('emoji').trim() || '📢';
      el.titulo.textContent = val('titulo').trim() || 'Título do aviso';
      el.msg.textContent = val('mensagem').trim() || 'A mensagem aparece aqui, do jeitinho que você escrever.';
      var link = val('link').trim();
      el.link.hidden = !link;
      el.link.textContent = val('link_texto').trim() || 'Saiba mais';
      el.link.setAttribute('href', link ? (/^(https?:\/\/|\/)/i.test(link) ? link : 'https://' + link) : '#');
      card.className = 'aviso-card tema-' + (val('tema') || 'dourado');
      if (contador) contador.textContent = val('mensagem').length;
      extras();
    }
    // Formulário no estilo do app: contador do título, emoji marcado na fileira, mensagem que
    // cresce enquanto digita, "Sem data" e o botão dizendo o que vai acontecer
    var fAv = editor.querySelector('[data-adm-av-form]');
    function extras() {
      if (!fAv) return;
      var ct = fAv.querySelector('[data-av-cont="titulo"]');
      if (ct) ct.textContent = val('titulo').length + '/' + ct.getAttribute('data-max');
      var em = val('emoji').trim();
      fAv.querySelectorAll('[data-emoji-atalhos] button').forEach(function (b) { b.classList.toggle('sel', b.textContent === em); });
      var ta = fAv.querySelector('textarea[data-cresce]');
      if (ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 220) + 'px'; }
      var dt = fAv.querySelector('[data-av-data-in]'), sd = fAv.querySelector('[data-av-sem-data]');
      if (dt && sd) sd.hidden = !dt.value;
      var ok = fAv.querySelector('button[type="submit"]');
      var rasc = fAv.querySelector('input[name="ativo"][value="0"]');
      if (ok && !fAv.querySelector('input[name="id_aviso"]')) ok.textContent = rasc && rasc.checked ? 'Salvar rascunho' : 'Publicar aviso';
    }
    if (fAv) {
      var semData = fAv.querySelector('[data-av-sem-data]');
      if (semData) semData.addEventListener('click', function (e) {
        e.preventDefault();
        var dt = fAv.querySelector('[data-av-data-in]');
        if (dt) { dt.value = ''; extras(); }
      });
    }
    editor.addEventListener('input', atualizar);
    editor.addEventListener('change', function (e) {
      atualizar();
      if (e.target.matches('[data-av-in="tema"]')) animar(previa);
    });
    editor.querySelector('[data-av-replay]').addEventListener('click', function () { animar(previa); });
    var atalhos = editor.querySelector('[data-emoji-atalhos]');
    if (atalhos) {
      atalhos.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        editor.querySelector('[data-av-in="emoji"]').value = b.textContent;
        atualizar(); animar(previa);
      });
    }
    // Na prévia, "Entendi" só repete a animação e o link vazio não navega
    previa.addEventListener('click', function (e) {
      if (e.target.closest('[data-aviso-ok]')) { e.preventDefault(); animar(previa); }
      if (e.target.closest('[data-av-link]') && el.link.getAttribute('href') === '#') e.preventDefault();
    });
    atualizar();
    setTimeout(function () { animar(previa); }, 350);
  })();

  /* ---------- Tema da rede: faixa do feed (X esconde no aparelho) ----------
     Guarda a chave do tema: se o admin trocar de tema, a faixa nova volta a aparecer. */
  document.addEventListener('click', function (e) {
    var x = e.target.closest('[data-fechar-banner]');
    if (!x) return;
    var faixa = x.closest('.tema-banner');
    try { localStorage.setItem('bannerTema', x.getAttribute('data-fechar-banner') || '1'); } catch (err) {}
    if (!faixa) return;
    faixa.style.transition = 'opacity .25s, transform .25s, max-height .3s, margin .3s';
    faixa.style.opacity = '0';
    faixa.style.transform = 'scale(.97)';
    setTimeout(function () { faixa.remove(); }, 260);
  });

  /* ---------- Lista de "chips" (ex.: presentes do Mês das Crianças) ----------
     Digita + Enter (ou vírgula) adiciona; × remove; Backspace vazio tira o último;
     as "ideias rápidas" entram com um toque. Tudo vai num hidden em JSON. */
  document.querySelectorAll('[data-chips]').forEach(function (wrap) {
    var hidden = wrap.querySelector('input[type="hidden"]');
    var input = wrap.querySelector('[data-chips-input]');
    var lista = wrap.querySelector('[data-chips-lista]');
    var caixa = wrap.querySelector('[data-chips-box]');
    var cont = wrap.querySelector('[data-chips-cont]');
    var sugestoes = wrap.querySelectorAll('[data-chips-sug] button');
    if (!hidden || !input || !lista) return;
    var max = parseInt(wrap.getAttribute('data-max'), 10) || 12;
    var placeholder = input.getAttribute('data-placeholder') || input.placeholder || '';
    var itens = [];
    try { itens = JSON.parse(hidden.value || '[]'); } catch (e) { itens = []; }
    if (!Array.isArray(itens)) itens = [];

    function igual(a, b) { return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }
    function render() {
      lista.innerHTML = '';
      itens.forEach(function (t, i) {
        var s = document.createElement('span');
        s.className = 'chip-item';
        s.appendChild(document.createTextNode(t));
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', 'Remover ' + t);
        b.textContent = '×';
        b.addEventListener('click', function (ev) { ev.stopPropagation(); itens.splice(i, 1); sync(); input.focus(); });
        s.appendChild(b);
        lista.appendChild(s);
      });
      sugestoes.forEach(function (btn) {
        btn.classList.toggle('usado', itens.some(function (t) { return igual(t, btn.textContent); }));
      });
      var cheio = itens.length >= max;
      input.disabled = cheio;
      input.placeholder = cheio ? 'Lista cheia (' + max + ')' : placeholder;
      if (cont) cont.textContent = itens.length ? itens.length + '/' + max : '';
    }
    function sync() { hidden.value = JSON.stringify(itens); render(); }
    function add(txt) {
      txt = String(txt || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      if (!txt || itens.length >= max) return false;
      if (itens.some(function (t) { return igual(t, txt); })) return false;
      itens.push(txt);
      sync();
      return true;
    }
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        if (add(input.value)) input.value = '';
      } else if (e.key === 'Backspace' && !input.value && itens.length) {
        itens.pop(); sync();
      }
    });
    input.addEventListener('blur', function () { if (add(input.value)) input.value = ''; });
    if (caixa) caixa.addEventListener('click', function (e) { if (!e.target.closest('.chip-item')) input.focus(); });
    sugestoes.forEach(function (btn) {
      btn.addEventListener('click', function () { if (add(btn.textContent)) input.focus(); });
    });
    // Enter no formulário com o campo ainda cheio: entra na lista antes de enviar
    var form = wrap.closest('form');
    if (form) form.addEventListener('submit', function () { if (add(input.value)) input.value = ''; });
    render();
  });

  /* ---------- Chuva de confete (tema Dia das Crianças: salvou a lista 🎉) ---------- */
  (function () {
    if (!document.body.classList.contains('tema-criancas')) return;
    window.__festejar = festejar;
    if (document.querySelector('[data-confete]')) festejar();
    function festejar() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var cores = ['#ff5a5f', '#ff9f1c', '#ffd166', '#06d6a0', '#4cc9f0', '#8338ec', '#ff70a6', '#3a86ff'];
    var festa = document.createElement('div');
    festa.className = 'kc-festa';
    festa.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 70; i++) {
      var p = document.createElement('i');
      p.style.left = (Math.random() * 100) + '%';
      p.style.setProperty('--c', cores[i % cores.length]);
      p.style.setProperty('--x', (Math.random() * 160 - 80).toFixed(0) + 'px');
      p.style.setProperty('--r', (Math.random() * 900 + 360).toFixed(0) + 'deg');
      p.style.setProperty('--d', (Math.random() * 1.4 + 2.2).toFixed(2) + 's');
      p.style.setProperty('--delay', (Math.random() * 0.9).toFixed(2) + 's');
      festa.appendChild(p);
    }
    document.body.appendChild(festa);
    setTimeout(function () { festa.remove(); }, 4500);
    }
  })();

  /* ---------- Halloween: chuva de doces ao salvar a lista, revoada de morcegos de vez em quando
     e a abóbora da faixa que pula ao toque (nada disso roda com "menos movimento") ---------- */
  (function () {
    if (!document.body.classList.contains('tema-halloween')) return;
    var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var DOCES = ['🍬', '🍭', '🍫', '🎃', '👻', '🍪', '🍩'];
    function chuva(n, lista) {
      if (reduz) return;
      var itens = lista || DOCES;
      var caixa = document.createElement('div'); caixa.className = 'hw-chuva'; caixa.setAttribute('aria-hidden', 'true');
      for (var i = 0; i < n; i++) {
        var p = document.createElement('i');
        p.textContent = itens[i % itens.length];
        p.style.left = (Math.random() * 100) + '%';
        p.style.setProperty('--t', (Math.random() * 14 + 20).toFixed(0) + 'px');
        p.style.setProperty('--x', (Math.random() * 160 - 80).toFixed(0) + 'px');
        p.style.setProperty('--r', (Math.random() * 720 + 180).toFixed(0) + 'deg');
        p.style.setProperty('--d', (Math.random() * 1.4 + 2.4).toFixed(2) + 's');
        p.style.setProperty('--delay', (Math.random() * 0.9).toFixed(2) + 's');
        caixa.appendChild(p);
      }
      document.body.appendChild(caixa);
      setTimeout(function () { caixa.remove(); }, 5000);
    }
    if (document.querySelector('[data-confete]')) chuva(64);
    window.__festejar = function () { chuva(64); };
    // Revoada: de tempos em tempos, 3 a 5 morcegos cruzam a tela
    var camada = document.querySelector('.hw-deco');
    function revoada() {
      if (reduz || document.hidden || !camada) return;
      var n = 3 + Math.floor(Math.random() * 3);
      for (var i = 0; i < n; i++) {
        var m = document.createElement('i'); m.className = 'hw-morcego solto';
        m.innerHTML = '<b></b>';
        m.style.top = (8 + Math.random() * 50).toFixed(0) + '%';
        m.style.setProperty('--d', (5 + Math.random() * 3).toFixed(1) + 's');
        m.style.setProperty('--dy', ((Math.random() * 16) - 8).toFixed(0) + 'vh');
        m.style.setProperty('--s', (0.55 + Math.random() * 0.6).toFixed(2));
        m.style.animationDelay = (Math.random() * 1.2).toFixed(2) + 's';
        m.addEventListener('animationend', function (e) { if (e.target === this) this.remove(); });
        camada.appendChild(m);
      }
    }
    if (camada) { setTimeout(revoada, 7000); setInterval(revoada, 38000 + Math.random() * 20000); }
    // Abóbora da faixa: pula e solta morceguinhos
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-abobora]'); if (!a) return;
      a.classList.remove('pula'); void a.offsetWidth; a.classList.add('pula');
      try { if (navigator.vibrate) navigator.vibrate(15); } catch (x) {}
      chuva(14, ['🦇', '🦇', '👻', '🍬']);
    });
  })();

  /* ---------- Natal: neve de presentes ao salvar a cartinha e a vila nevada da faixa que solta
     flocos ao toque (nada disso roda com "menos movimento") ---------- */
  (function () {
    if (!document.body.classList.contains('tema-natal')) return;
    var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var NEVE = ['*', '🎁', '*', '⭐', '*', '🎄', '*', '🎁']; // "*" = floco de cristal (desenho do CSS)
    function chuva(n, lista) {
      if (reduz) return;
      var itens = lista || NEVE;
      var caixa = document.createElement('div'); caixa.className = 'nt-chuva'; caixa.setAttribute('aria-hidden', 'true');
      for (var i = 0; i < n; i++) {
        var p = document.createElement('i');
        var item = itens[i % itens.length];
        if (item === '*') p.className = 'floco'; else p.textContent = item;
        p.style.left = (Math.random() * 100) + '%';
        p.style.setProperty('--t', (Math.random() * 14 + 18).toFixed(0) + 'px');
        p.style.setProperty('--x', (Math.random() * 140 - 70).toFixed(0) + 'px');
        p.style.setProperty('--r', (Math.random() * 360 + 90).toFixed(0) + 'deg');
        p.style.setProperty('--d', (Math.random() * 1.6 + 2.6).toFixed(2) + 's');
        p.style.setProperty('--delay', (Math.random() * 1).toFixed(2) + 's');
        caixa.appendChild(p);
      }
      document.body.appendChild(caixa);
      setTimeout(function () { caixa.remove(); }, 5500);
    }
    if (document.querySelector('[data-confete]')) chuva(56);
    window.__festejar = function () { chuva(56); };
    // Cartinha: ao salvar, o carimbo "Enviada" do Polo Norte bate em cima do selo
    var formCarta = document.getElementById('formPrefsTema'), carimbo = document.querySelector('[data-carimbo]');
    // Ao salvar a cartinha, um envelopinho sai do botão e voa para o Polo Norte (canto de cima), deixando um rastro
    // de brilho (lê a posição do envelope a cada passo para o brilho seguir o voo)
    function envelopeVoa() {
      if (reduz || !formCarta) return;
      var b = formCarta.querySelector('.pf-salvar [data-fluido-salvar]');
      var r = b ? b.getBoundingClientRect() : null;
      var x0 = r ? r.left + r.width / 2 : innerWidth / 2, y0 = r ? r.top + r.height / 2 : innerHeight * 0.7;
      if (y0 > innerHeight - 20 || y0 < 20) { x0 = innerWidth / 2; y0 = innerHeight * 0.7; }
      var env = document.createElement('span'); env.className = 'nt-envelope'; env.setAttribute('aria-hidden', 'true');
      env.innerHTML = '<svg viewBox="0 0 46 32"><rect x="1" y="1" width="44" height="30" rx="3" fill="#fffaf0" stroke="#c9d6f0" stroke-width="1.5"/><path d="M2.5 3.5 23 18 43.5 3.5" fill="none" stroke="#c9d6f0" stroke-width="1.8" stroke-linejoin="round"/><circle cx="23" cy="18" r="4.6" fill="#e3304a"/><path d="M21.3 17.6l1.2 1.2 2.3-2.4" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      env.style.left = x0 + 'px'; env.style.top = y0 + 'px';
      env.style.setProperty('--dx', (innerWidth + 70 - x0) + 'px'); env.style.setProperty('--dy', (-80 - y0) + 'px');
      document.body.appendChild(env);
      var passos = 0, rastro = setInterval(function () {
        if (++passos > 13) { clearInterval(rastro); return; }
        var p = env.getBoundingClientRect(); if (!p.width) return;
        var s = document.createElement('i'); s.className = 'nt-envelope-brilho'; s.setAttribute('aria-hidden', 'true');
        s.style.left = (p.left + p.width * 0.15) + 'px'; s.style.top = (p.top + p.height * 0.7) + 'px';
        document.body.appendChild(s);
        setTimeout(function () { s.remove(); }, 750);
      }, 90);
      setTimeout(function () { env.remove(); }, 1450);
    }
    if (formCarta && carimbo) formCarta.addEventListener('fluido:salvo', function () {
      setTimeout(envelopeVoa, 300);
      carimbo.classList.remove('bate'); void carimbo.getBoundingClientRect(); carimbo.classList.add('visivel', 'bate');
    });
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-vila]'); if (!a) return;
      a.classList.remove('pula'); void a.getBoundingClientRect(); a.classList.add('pula');
      try { if (navigator.vibrate) navigator.vibrate(15); } catch (x) {}
      chuva(18, ['*', '*', '⭐', '*']);
    });
    // Curtida (post ou story): quando o coração vira "curtido" (.ativo), solta uns flocos de neve em volta
    // dele. Só observa o botão tocado, e só até ele mudar (ou 3s). op (opcional): n flocos, dist a mais e sx
    // (quanto abre para os lados, para botões largos como o Aprovar)
    function flocosNaCurtida(b, op) {
      op = op || {};
      var n = op.n || 8, longe = op.dist || 0, sx = op.sx || 1;
      var r = b.getBoundingClientRect();
      var svg = b.querySelector('svg'); if (svg) r = svg.getBoundingClientRect();
      var caixa = document.createElement('span'); caixa.className = 'nt-curtida-neve'; caixa.setAttribute('aria-hidden', 'true');
      caixa.style.left = (r.left + r.width / 2) + 'px'; caixa.style.top = (r.top + r.height / 2) + 'px';
      for (var i = 0; i < n; i++) {
        var p = document.createElement('i');
        var ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5, dist = 20 + longe + Math.random() * 12;
        p.style.setProperty('--x', Math.round(Math.cos(ang) * dist * sx) + 'px');
        p.style.setProperty('--y', Math.round(Math.sin(ang) * dist) + 'px');
        if (i % 2) p.className = 'cristal';
        caixa.appendChild(p);
      }
      document.body.appendChild(caixa);
      setTimeout(function () { caixa.remove(); }, 1000);
    }
    document.addEventListener('click', function (e) {
      if (reduz || !window.MutationObserver) return;
      var b = e.target.closest('[data-curtir], .stview-like'); if (!b || b.classList.contains('ativo')) return;
      var obs = new MutationObserver(function () {
        if (!b.classList.contains('ativo')) return;
        obs.disconnect(); flocosNaCurtida(b);
      });
      obs.observe(b, { attributes: true, attributeFilter: ['class'] });
      setTimeout(function () { obs.disconnect(); }, 3000);
    }, true); // captura: o coração do story vira .ativo no próprio clique, antes de o evento chegar aqui
    // Cartinha: "x de 6 respondidas" com a barrinha de bengala doce, enchendo enquanto a pessoa escreve (os
    // presentes contam quando há pelo menos uma etiqueta; elas entram por JS, por isso o observador)
    var cartaProg = document.querySelector('[data-carta-prog]'), cartaForm = document.getElementById('formPrefsTema');
    if (cartaProg && cartaForm) {
      var cpTxt = cartaProg.querySelector('[data-carta-prog-txt]'), cpBarra = cartaProg.querySelector('[data-carta-prog-barra]');
      var contarCarta = function () {
        var campos = cartaForm.querySelectorAll('.campo'), n = 0;
        campos.forEach(function (c) {
          var lista = c.querySelector('[data-chips-lista]');
          if (lista) { if (lista.children.length) n++; return; }
          var f = c.querySelector('input[name], textarea[name]');
          if (f && f.value.trim()) n++;
        });
        cpTxt.textContent = n + ' de ' + campos.length + ' respondidas';
        cpBarra.style.width = (campos.length ? Math.round(n / campos.length * 100) : 0) + '%';
      };
      cartaForm.addEventListener('input', contarCarta);
      if (window.MutationObserver) new MutationObserver(contarCarta).observe(cartaForm, { childList: true, subtree: true });
      contarCarta();
    }
    // Notificações: no vazio ("Você está em dia!" e os outros) entra o globo de neve no lugar do sino. A página
    // refaz o vazio a cada troca de filtro, então um observador recoloca o globo
    var tplGlobo = document.getElementById('ntGlobo'), pgNotif = document.querySelector('[data-notif-pagina]');
    if (tplGlobo && pgNotif) {
      var porGlobo = function () {
        pgNotif.querySelectorAll('.notif-vazio').forEach(function (v) {
          if (!v.querySelector('.nt-globo')) v.insertBefore(tplGlobo.content.firstElementChild.cloneNode(true), v.firstChild);
        });
      };
      porGlobo();
      if (window.MutationObserver) new MutationObserver(porGlobo).observe(pgNotif, { childList: true });
    }
    // Direct: ao enviar uma mensagem, sai um estourinho de floquinhos da bolha
    document.addEventListener('dm:enviada', function (e) {
      if (reduz || !e.detail) return;
      var b = e.detail.querySelector('.dm-bolha-txt') || e.detail;
      flocosNaCurtida(b, { n: 10, dist: 2, sx: 1.5 });
    });
    // Aprovações: ao tocar em Aprovar, sai um estouro de floquinhos do botão (a pessoa sai da lista em seguida)
    document.addEventListener('click', function (e) {
      if (reduz) return;
      var b = e.target.closest('form[action$="/aprovar"] .adm-btn-pri'); if (!b || b.disabled) return;
      flocosNaCurtida(b, { n: 12, dist: 6, sx: 2.2 });
    }, true);
    // Lua: a camada do céu é fixa, então a lua ficava parada atrás do conteúdo e, no feed (posts sem moldura), o
    // texto e os ícones brancos sumiam nela ao rolar. A rolagem vai para a variável --nt-rolagem e, no celular,
    // a lua sobe com a página (um pouco mais devagar, como no céu) e sai de trás do conteúdo
    if (document.querySelector('.nt-lua')) {
      var luaAgendada = false;
      var luaRolagem = function () { luaAgendada = false; document.documentElement.style.setProperty('--nt-rolagem', String(Math.round(window.scrollY))); };
      window.addEventListener('scroll', function () { if (!luaAgendada) { luaAgendada = true; requestAnimationFrame(luaRolagem); } }, { passive: true });
      luaRolagem();
    }
    // Trenó do Papai Noel: além da volta fixa do CSS, de tempos em tempos passa outro (altura e velocidade variam)
    var camada = document.querySelector('.nt-deco');
    function treno() {
      if (reduz || document.hidden || !camada) return;
      var t = document.createElement('span');
      t.className = 'nt-treno solto';
      t.style.setProperty('--y', (10 + Math.random() * 26).toFixed(0) + '%');
      t.style.setProperty('--d', (9 + Math.random() * 5).toFixed(1) + 's');
      t.addEventListener('animationend', function () { t.remove(); });
      camada.appendChild(t);
    }
    if (camada) { setTimeout(treno, 9000); setInterval(treno, 32000 + Math.random() * 16000); }
  })();

  /* ---------- Clássico animado: faíscas douradas onde a pessoa toca, rastro de brilho no mouse (computador),
     estrelas cadentes extras, posts entrando flutuando ao rolar, estouro de estrelinhas na curtida e chuva de
     estrelinhas (anjinho da faixa e [data-confete]). Nada disso roda com "menos movimento". ---------- */
  (function () {
    if (!document.body.classList.contains('tema-classico')) return;
    var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduz) return;
    function faiscas(x, y, n, longe) {
      for (var i = 0; i < n; i++) {
        var p = document.createElement('i');
        p.className = 'cl-faisca' + (i % 3 === 0 ? ' estrela' : '');
        p.setAttribute('aria-hidden', 'true');
        var ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.6, dist = (longe || 26) + Math.random() * 18;
        p.style.left = x + 'px'; p.style.top = y + 'px';
        p.style.setProperty('--dx', Math.round(Math.cos(ang) * dist) + 'px');
        p.style.setProperty('--dy', Math.round(Math.sin(ang) * dist) + 'px');
        p.style.setProperty('--t', (i % 3 === 0 ? 11 : 4 + Math.random() * 4).toFixed(0) + 'px');
        p.style.setProperty('--d', (0.55 + Math.random() * 0.35).toFixed(2) + 's');
        p.addEventListener('animationend', function () { this.remove(); });
        document.body.appendChild(p);
      }
    }
    // Toque em qualquer lugar: um punhadinho de faíscas (menos em campos de texto, para não atrapalhar a digitação)
    document.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable], .modal-card, video')) return;
      faiscas(e.clientX, e.clientY, 7, 22);
    }, { passive: true });
    // Computador: rastro de brilho atrás do mouse (no máximo um ponto a cada 45ms)
    if (window.matchMedia('(pointer: fine)').matches) {
      var ultimo = 0;
      document.addEventListener('pointermove', function (e) {
        var agora = Date.now(); if (agora - ultimo < 45) return; ultimo = agora;
        var r = document.createElement('i'); r.className = 'cl-rastro'; r.setAttribute('aria-hidden', 'true');
        r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
        r.addEventListener('animationend', function () { r.remove(); });
        document.body.appendChild(r);
      }, { passive: true });
    }
    // Estrela cadente extra, em lugar e ângulo sorteados, de tempos em tempos
    var camada = document.querySelector('.cl-deco');
    function cadente() {
      if (document.hidden || !camada) return;
      var s = document.createElement('i'); s.className = 'cl-cadente-js';
      var daEsquerda = Math.random() < 0.6;
      s.style.left = (daEsquerda ? Math.random() * 40 : 50 + Math.random() * 40) + 'vw';
      s.style.top = (Math.random() * 30) + 'vh';
      s.style.setProperty('--ang', (daEsquerda ? 18 + Math.random() * 20 : 142 + Math.random() * 20).toFixed(0) + 'deg');
      s.style.setProperty('--dx', (daEsquerda ? 45 + Math.random() * 25 : -(45 + Math.random() * 25)).toFixed(0) + 'vw');
      s.style.setProperty('--dy', (20 + Math.random() * 20).toFixed(0) + 'vh');
      s.addEventListener('animationend', function () { s.remove(); });
      camada.appendChild(s);
    }
    if (camada) { setTimeout(cadente, 2500); setInterval(cadente, 7000 + Math.random() * 5000); }
    // Posts entrando flutuando: só os que ainda estão abaixo da tela ficam escondidos (nada some de quem já está
    // lendo); ao aparecer, sobem. Posts novos (rolagem infinita, post recém-publicado) entram pelo observador.
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (itens) {
        itens.forEach(function (it) {
          if (!it.isIntersecting) return;
          var el = it.target; io.unobserve(el);
          el.classList.add('cl-aparece'); el.classList.remove('cl-oculto');
          setTimeout(function () { el.classList.remove('cl-aparece'); }, 800);
        });
      }, { rootMargin: '0px 0px -8% 0px' });
      var preparar = function (raiz) {
        (raiz.querySelectorAll ? raiz.querySelectorAll('.tw-post') : []).forEach(function (el) {
          if (el.__clVisto) return; el.__clVisto = true;
          if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('cl-oculto'); io.observe(el); }
        });
      };
      preparar(document);
      var pendente = false;
      new MutationObserver(function () {
        if (pendente) return; pendente = true;
        requestAnimationFrame(function () { pendente = false; preparar(document); });
      }).observe(document.body, { childList: true, subtree: true });
    }
    // Curtida (post ou story): quando o coração vira "curtido", estouro de estrelinhas douradas em volta dele
    document.addEventListener('click', function (e) {
      if (!window.MutationObserver) return;
      var b = e.target.closest('[data-curtir], .stview-like'); if (!b || b.classList.contains('ativo')) return;
      var obs = new MutationObserver(function () {
        if (!b.classList.contains('ativo')) return;
        obs.disconnect();
        var r = (b.querySelector('svg') || b).getBoundingClientRect();
        faiscas(r.left + r.width / 2, r.top + r.height / 2, 12, 30);
      });
      obs.observe(b, { attributes: true, attributeFilter: ['class'] });
      setTimeout(function () { obs.disconnect(); }, 3000);
    }, true);
    // Chuva de estrelinhas (salvou algo com [data-confete], festejo do app ou toque no anjinho da faixa)
    function chuva(n) {
      var caixa = document.createElement('div'); caixa.className = 'cl-chuva'; caixa.setAttribute('aria-hidden', 'true');
      var itens = ['*', '✨', '*', '⭐', '*', '😇'];
      for (var i = 0; i < n; i++) {
        var p = document.createElement('i'), item = itens[i % itens.length];
        if (item === '*') p.className = 'estrela'; else p.textContent = item;
        p.style.left = (Math.random() * 100) + '%';
        p.style.setProperty('--t', (Math.random() * 12 + 16).toFixed(0) + 'px');
        p.style.setProperty('--x', (Math.random() * 160 - 80).toFixed(0) + 'px');
        p.style.setProperty('--r', (Math.random() * 300 + 60).toFixed(0) + 'deg');
        p.style.setProperty('--d', (Math.random() * 1.8 + 2.8).toFixed(2) + 's');
        p.style.setProperty('--delay', (Math.random() * 1).toFixed(2) + 's');
        caixa.appendChild(p);
      }
      document.body.appendChild(caixa);
      setTimeout(function () { caixa.remove(); }, 6000);
    }
    if (document.querySelector('[data-confete]')) chuva(40);
    window.__festejar = function () { chuva(40); };
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-anjinho]'); if (!a) return;
      a.classList.remove('pula'); void a.getBoundingClientRect(); a.classList.add('pula');
      try { if (navigator.vibrate) navigator.vibrate(15); } catch (x) {}
      var r = a.getBoundingClientRect();
      faiscas(r.left + r.width / 2, r.top + r.height / 2, 14, 40);
      chuva(22);
    });
  })();

  /* ---------- Tema da conversa (Direct do escritório, como no Instagram) ----------
     A folha lista os temas; tocar num salva (vale para os dois lados) e aplica na hora.
     O outro lado recebe por SSE e a conversa dele muda também, com um aviso na tela. */
  (function () {
    var sec = document.querySelector('.direct-conversa[data-conv-canal="u"]');
    var grade = document.querySelector('[data-tema-chat-grade]');
    if (!sec || !grade) return;
    var metaT = document.querySelector('meta[name="csrf-token"]');
    var CSRF = metaT ? metaT.getAttribute('content') : '';
    var convId = parseInt(sec.getAttribute('data-conv-id'), 10) || 0;
    var msgs = document.getElementById('dmMsgs');
    function aplicar(tema) {
      if (!tema || tema === 'padrao') sec.removeAttribute('data-tema'); else sec.setAttribute('data-tema', tema);
      grade.querySelectorAll('[data-tema-chat]').forEach(function (b) { b.classList.toggle('ativo', b.getAttribute('data-tema-chat') === (tema || 'padrao')); });
    }
    function avisoSistema(texto) {
      if (!msgs) return;
      var el = document.createElement('div');
      el.className = 'dm-sistema';
      el.textContent = texto;
      msgs.appendChild(el);
      msgs.scrollTop = msgs.scrollHeight;
    }
    grade.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tema-chat]');
      if (!b || b.classList.contains('salvando')) return;
      var tema = b.getAttribute('data-tema-chat');
      b.classList.add('salvando');
      fetch(grade.getAttribute('data-url'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Accept': 'application/json' },
        body: JSON.stringify({ tema: tema }),
      })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (d) {
          aplicar(d.tema);
          avisoSistema('Você mudou o tema para ' + d.nome);
          var modal = document.getElementById('modal-tema-chat');
          if (modal) { modal.hidden = true; modal.setAttribute('aria-hidden', 'true'); }
        })
        .catch(function () { toast('Não foi possível trocar o tema.'); })
        .finally(function () { b.classList.remove('salvando'); });
    });
    document.addEventListener('sse:dm-tema', function (e) {
      var d = e.detail;
      if (!d || d.canal !== 'u') return;
      var outro = d.eco ? d.para : d.de;
      if (Number(outro) !== convId) return;
      aplicar(d.tema);
      if (!d.eco) avisoSistema(d.quem + ' mudou o tema para ' + d.nome);
    });
  })();

  /* ---------- "+" da barra inferior (criar publicação, como no Instagram) ----------
     No feed: rola até o compositor e abre o teclado. Em outra tela: vai para /feed#criar. */
  (function () {
    function focarCompositor() {
      var ta = document.querySelector('.post-compositor [data-texto]');
      if (!ta) return false;
      var form = ta.closest('.post-compositor');
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(function () { ta.focus(); }, 350);
      form.classList.add('destaque');
      setTimeout(function () { form.classList.remove('destaque'); }, 1600);
      return true;
    }
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-criar-post]');
      if (!b) return;
      if (focarCompositor()) e.preventDefault();
    });
    if (location.hash === '#criar') setTimeout(focarCompositor, 150);
  })();

  /* ---------- Vídeos do feed (Instagram): toca sozinho sem som quando aparece, pausa ao sair,
     toque liga o som (e os próximos já vêm com som), toque no vídeo pausa/retoma, um só com som ---------- */
  (function () {
    var SOM_ON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
    var SOM_OFF = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
    var somLigado = false;
    function icone(btn, mudo) { if (btn) btn.innerHTML = mudo ? SOM_OFF : SOM_ON; }
    function silenciarOutros(v) {
      document.querySelectorAll('.ig-video video').forEach(function (o) { if (o !== v && !o.muted) { o.muted = true; icone(o.parentNode.querySelector('[data-video-som]'), true); } });
    }
    function ligar(box) {
      if (box.__ligado) return; box.__ligado = true;
      var v = box.querySelector('video'), btn = box.querySelector('[data-video-som]');
      v.muted = !somLigado; icone(btn, v.muted);
      if (btn) btn.addEventListener('click', function (e) {
        e.stopPropagation();
        v.muted = !v.muted; somLigado = !v.muted; icone(btn, v.muted);
        if (!v.muted) { silenciarOutros(v); if (v.paused) { box.classList.remove('pausado'); v.play().catch(function () {}); } }
      });
      v.addEventListener('click', function () {
        if (v.paused) { box.classList.remove('pausado'); v.play().catch(function () {}); }
        else { v.pause(); box.classList.add('pausado'); }
      });
      v.addEventListener('error', function () { box.classList.add('erro'); });
    }
    var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var v = en.target.querySelector('video'); if (!v) return;
        if (en.isIntersecting && en.intersectionRatio >= 0.6) { if (!en.target.classList.contains('pausado')) v.play().catch(function () {}); }
        else if (!v.paused) v.pause();
      });
    }, { threshold: [0, 0.6] }) : null;
    function observar() {
      document.querySelectorAll('.ig-video[data-video-post]').forEach(function (b) { if (!b.__ligado) { ligar(b); if (io) io.observe(b); } });
    }
    observar();
    new MutationObserver(observar).observe(document.body, { childList: true, subtree: true });
    // Vídeo convertido no servidor (H.264 + capa): troca na hora onde o original não toca ou está parado
    document.addEventListener('sse:post-video', function (e) {
      var d = e.detail; if (!d || !d.video) return;
      document.querySelectorAll('.ig-video[data-video-post="' + d.id_post + '"] video').forEach(function (v) {
        if (d.poster) v.setAttribute('poster', d.poster);
        if (v.getAttribute('src') === d.video) return;
        var tocando = !v.paused && !v.error;
        var t = v.currentTime || 0;
        v.setAttribute('src', d.video); v.load();
        if (tocando) { try { v.currentTime = t; } catch (x) {} v.play().catch(function () {}); }
      });
    });
  })();

  /* ---------- Posts: várias fotos (prévia + carrossel), localização, reações, salvar ---------- */
  (function () {
    var metaP = document.querySelector('meta[name="csrf-token"]');
    var CSRF = metaP ? metaP.getAttribute('content') : '';
    var HEAD = { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch', 'Accept': 'application/json' };

    /* ---- Compositor: prévia de VÁRIAS fotos (tira uma a uma) ---- */
    var comp = document.querySelector('.post-compositor');
    if (comp) {
      var fotoIn = comp.querySelector('[data-foto]');
      var prev = comp.querySelector('[data-preview]');
      function arquivos() { return fotoIn && fotoIn.files ? Array.prototype.slice.call(fotoIn.files) : []; }
      function definirArquivos(lista) {
        try { var dt = new DataTransfer(); lista.forEach(function (f) { dt.items.add(f); }); fotoIn.files = dt.files; } catch (e) {}
        fotoIn.dispatchEvent(new Event('change', { bubbles: true }));
      }
      function montarPrevia() {
        var fs = arquivos();
        var vid = comp.querySelector('[data-video]');
        var temVideo = vid && vid.files && vid.files.length;
        if (!fs.length || temVideo) return; // uma foto / vídeo: a prévia padrão cuida
        prev.innerHTML = '';
        var tira = document.createElement('div'); tira.className = 'prev-tira';
        fs.slice(0, 10).forEach(function (f, i) {
          var it = document.createElement('div'); it.className = 'prev-item' + (i === 0 ? ' capa' : '');
          var img = document.createElement('img'); img.src = URL.createObjectURL(f); img.alt = '';
          var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'anexo-remover'; rm.setAttribute('aria-label', 'Remover'); rm.innerHTML = '&times;';
          rm.addEventListener('click', function () { var l = arquivos(); l.splice(i, 1); definirArquivos(l); });
          it.appendChild(img); it.appendChild(rm);
          if (i === 0 && fs.length > 1) { var tag = document.createElement('span'); tag.className = 'prev-capa'; tag.textContent = 'capa'; it.appendChild(tag); }
          tira.appendChild(it);
        });
        if (fs.length > 10) { var mais = document.createElement('div'); mais.className = 'prev-aviso'; mais.textContent = 'Só as 10 primeiras fotos entram.'; tira.appendChild(mais); }
        prev.appendChild(tira);
        prev.hidden = false;
      }
      if (fotoIn) fotoIn.addEventListener('change', function () { setTimeout(montarPrevia, 0); }); // depois da prévia padrão

      /* ---- Vídeo escolhido pelo botão Foto (galeria no celular, arquivo no desktop): vai para o campo de vídeo ---- */
      var VIDEO_MAX_MB = 100, VIDEO_MAX_SEG = 90;
      var videoIn = comp.querySelector('[data-video]');
      function medirVideoLocal(f) {
        return new Promise(function (resolve) {
          var v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
          var url = URL.createObjectURL(f);
          var fim = function (d) { URL.revokeObjectURL(url); resolve(d); };
          v.onloadedmetadata = function () { fim({ dur: v.duration || 0, w: v.videoWidth, h: v.videoHeight }); };
          v.onerror = function () { fim({ dur: 0, w: 0, h: 0, erro: true }); };
          v.src = url;
        });
      }
      function setVideo(f) {
        try { var dt = new DataTransfer(); if (f) dt.items.add(f); videoIn.files = dt.files; } catch (e) {}
        videoIn.dispatchEvent(new Event('change', { bubbles: true }));
      }
      function legendaVideo(f, m) {
        var prevEl = comp.querySelector('[data-preview] .anexo-item'); if (!prevEl) return;
        var leg = prevEl.querySelector('.anexo-legenda') || document.createElement('span');
        leg.className = 'anexo-legenda';
        var s = Math.round(m.dur || 0), mm = Math.floor(s / 60), ss = ('0' + (s % 60)).slice(-2);
        leg.textContent = 'Vídeo · ' + mm + ':' + ss + ' · ' + Math.max(1, Math.round(f.size / 1048576)) + ' MB' + (m.h ? ' · ' + m.h + 'p' : '');
        prevEl.appendChild(leg);
      }
      if (fotoIn && videoIn) {
        fotoIn.addEventListener('change', function () {
          var lista = arquivos();
          var videos = lista.filter(function (f) { return f.type.indexOf('video/') === 0; });
          if (!videos.length) return;
          var fotos = lista.filter(function (f) { return f.type.indexOf('video/') !== 0; });
          var f = videos[0];
          definirArquivos([]); // o campo de fotos fica vazio: vídeo vai sozinho
          if (fotos.length || videos.length > 1) toast('O vídeo vai sozinho na publicação, sem fotos.');
          if (f.size > VIDEO_MAX_MB * 1048576) { toast('Esse vídeo passa de ' + VIDEO_MAX_MB + ' MB. Corte um trecho menor ou grave em 1080p.'); return; }
          medirVideoLocal(f).then(function (m) {
            if (m.erro) { toast('Não consegui ler esse vídeo. Tente MP4 ou MOV.'); return; }
            if (m.dur > VIDEO_MAX_SEG + 0.5) { toast('O vídeo pode ter no máximo ' + VIDEO_MAX_SEG + ' segundos. Esse tem ' + Math.round(m.dur) + 's.'); return; }
            setVideo(f);
            setTimeout(function () { legendaVideo(f, m); }, 60);
          });
        }, true);
        videoIn.addEventListener('change', function () {
          var f = videoIn.files && videoIn.files[0];
          if (f) medirVideoLocal(f).then(function (m) { setTimeout(function () { legendaVideo(f, m); }, 60); });
        });
      }

      /* ---- Localização ---- */
      var modalLocal = document.getElementById('modal-local');
      var localIn = comp.querySelector('[data-local-input]');
      var chip = comp.querySelector('[data-local-chip]');
      function setLocal(nome) {
        nome = String(nome || '').trim().slice(0, 120);
        localIn.value = nome;
        chip.hidden = !nome;
        chip.querySelector('[data-local-nome]').textContent = nome;
        document.querySelector('[data-local-btn]').classList.toggle('ativo', !!nome);
        if (modalLocal) { modalLocal.hidden = true; modalLocal.setAttribute('aria-hidden', 'true'); }
      }
      if (modalLocal && localIn && chip) {
        var lista = modalLocal.querySelector('[data-local-lista]');
        var busca = modalLocal.querySelector('[data-local-busca]');
        var gps = modalLocal.querySelector('[data-local-gps]');
        var gpsTxt = modalLocal.querySelector('[data-local-gps-txt]');
        var sugestoes = [];
        function renderLista() {
          var q = busca.value.trim().toLowerCase();
          var itens = sugestoes.filter(function (s) { return !q || s.toLowerCase().indexOf(q) >= 0; });
          var html = '';
          if (q && !itens.some(function (s) { return s.toLowerCase() === q; })) html += '<button type="button" class="local-op nova" data-local-op="' + esc(busca.value.trim()) + '"><span class="local-op-ic">+</span><span>Usar "' + esc(busca.value.trim()) + '"</span></button>';
          html += itens.map(function (s) { return '<button type="button" class="local-op" data-local-op="' + esc(s) + '"><span class="local-op-ic"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg></span><span>' + esc(s) + '</span></button>'; }).join('');
          lista.innerHTML = html || '<div class="texto-suave" style="padding:10px 6px;">Digite o nome do lugar.</div>';
        }
        function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
        document.querySelector('[data-local-btn]').addEventListener('click', function () {
          modalLocal.hidden = false; modalLocal.setAttribute('aria-hidden', 'false');
          busca.value = localIn.value || '';
          renderLista();
          fetch('/feed/locais', { headers: HEAD }).then(function (r) { return r.json(); }).then(function (d) { sugestoes = d.locais || []; renderLista(); }).catch(function () {});
          setTimeout(function () { if (!window.matchMedia('(pointer: coarse)').matches) busca.focus(); }, 60);
        });
        busca.addEventListener('input', renderLista);
        busca.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (busca.value.trim()) setLocal(busca.value); } });
        lista.addEventListener('click', function (e) { var b = e.target.closest('[data-local-op]'); if (b) setLocal(b.getAttribute('data-local-op')); });
        chip.querySelector('[data-local-tirar]').addEventListener('click', function () { setLocal(''); });
        gps.addEventListener('click', function () {
          if (!navigator.geolocation) { toast('Seu navegador não tem localização.'); return; }
          gpsTxt.textContent = 'Localizando…'; gps.disabled = true;
          navigator.geolocation.getCurrentPosition(function (p) {
            fetch('/local/reverso?lat=' + p.coords.latitude + '&lon=' + p.coords.longitude, { headers: HEAD })
              .then(function (r) { return r.json(); })
              .then(function (d) { if (d.nome) setLocal(d.nome); else toast('Não achei o nome do lugar. Digite abaixo.'); })
              .catch(function () { toast('Não foi possível localizar.'); })
              .finally(function () { gpsTxt.textContent = 'Usar minha localização'; gps.disabled = false; });
          }, function () { toast('Permita a localização no navegador para usar.'); gpsTxt.textContent = 'Usar minha localização'; gps.disabled = false; }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
        });
        comp.addEventListener('compositor:reset', function () { setLocal(''); });
      }
    }

    /* ---- Reações: segurar (toque) ou passar o mouse no coração abre a barra ---- */
    var aberta = null, tHover = 0, tPress = 0, pressou = false;
    function fecharBarra() { if (aberta) { aberta.hidden = true; aberta = null; } }
    function abrirBarra(btn) {
      fecharBarra();
      var wrap = btn.closest('.ig-curtir-wrap');
      var bar = wrap && wrap.querySelector('[data-reacoes]');
      if (!bar) return;
      bar.hidden = false; aberta = bar;
      try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) {}
    }
    document.addEventListener('pointerdown', function (e) {
      var btn = e.target.closest('[data-curtir]');
      if (!btn) { if (aberta && !e.target.closest('[data-reacoes]')) fecharBarra(); return; }
      if (e.pointerType === 'mouse') return;
      pressou = false;
      clearTimeout(tPress);
      tPress = setTimeout(function () { pressou = true; abrirBarra(btn); }, 420);
    }, true);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { document.addEventListener(ev, function () { clearTimeout(tPress); }, true); });
    document.addEventListener('contextmenu', function (e) { if (e.target.closest('[data-curtir]')) e.preventDefault(); });
    document.addEventListener('mouseover', function (e) {
      var btn = e.target.closest('[data-curtir]');
      if (!btn || !window.matchMedia('(hover: hover)').matches) return;
      clearTimeout(tHover);
      tHover = setTimeout(function () { abrirBarra(btn); }, 450);
    });
    document.addEventListener('mouseout', function (e) {
      var wrap = e.target.closest('.ig-curtir-wrap');
      if (!wrap) return;
      var para = e.relatedTarget;
      if (para && wrap.contains(para)) return;
      clearTimeout(tHover);
      setTimeout(function () { if (aberta && !wrap.matches(':hover')) fecharBarra(); }, 250);
    });
    // toque curto no coração depois de segurar: não dispara o like normal
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-curtir]') && pressou) { e.stopPropagation(); e.preventDefault(); pressou = false; }
    }, true);

    function aplicarReacao(btn, d) {
      var art = btn.closest('.tw-post');
      btn.classList.toggle('ativo', !!d.curtiu);
      btn.setAttribute('aria-pressed', d.curtiu ? 'true' : 'false');
      btn.setAttribute('data-reacao-minha', d.reacao || '');
      var mine = btn.querySelector('.ig-reacao-minha');
      var outro = d.curtiu && d.reacao && d.reacao !== '❤️';
      if (mine) mine.textContent = outro ? d.reacao : '';
      btn.classList.toggle('com-emoji', !!outro);
      if (outro) { btn.classList.add('pop'); setTimeout(function () { btn.classList.remove('pop'); }, 500); }
      var cont = btn.querySelector('.post-curtidas');
      var n = Number(d.total) || 0;
      if (cont) cont.textContent = !n ? '' : n < 1000 ? String(n) : ((n / 1000) % 1 === 0 || n >= 10000 ? Math.round(n / 1000) : (n / 1000).toFixed(1).replace('.', ',')) + ' mil';
      var linha = art && art.querySelector('.ig-curtidas');
      if (linha) {
        linha.hidden = !n;
        var top = linha.querySelector('[data-reacoes-top]');
        if (top) top.innerHTML = (d.reacoesTop || []).map(function (r) { return '<i>' + r + '</i>'; }).join('');
        var txt = linha.querySelector('[data-linha-curtidas]');
        if (txt) {
          txt.innerHTML = linhaCurtidasHtml(d.curtidores, d.curtidor, n);
        }
      }
    }
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-reacao]');
      if (!b || !b.closest('[data-reacoes]')) return;
      e.preventDefault(); e.stopPropagation();
      var wrap = b.closest('.ig-curtir-wrap');
      var btn = wrap.querySelector('[data-curtir]');
      var id = btn.getAttribute('data-curtir');
      fecharBarra();
      // voa um emoji do botão
      var voa = document.createElement('span'); voa.className = 'ig-reacao-voa'; voa.textContent = b.getAttribute('data-reacao');
      var r = btn.getBoundingClientRect(); voa.style.left = (r.left + 4) + 'px'; voa.style.top = (r.top - 6) + 'px';
      document.body.appendChild(voa); setTimeout(function () { voa.remove(); }, 900);
      fetch('/feed/' + id + '/curtir', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, HEAD), body: JSON.stringify({ reacao: b.getAttribute('data-reacao') }) })
        .then(function (r2) { return r2.json(); })
        .then(function (d) { aplicarReacao(btn, d); })
        .catch(function () {});
    }, true);
    window.__aplicarReacao = aplicarReacao;

    /* ---- Salvar ---- */
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-salvar]');
      if (!b) return;
      var id = b.getAttribute('data-salvar');
      b.disabled = true;
      var antes = b.classList.contains('ativo');
      b.classList.toggle('ativo', !antes); // otimista
      fetch('/feed/' + id + '/salvar', { method: 'POST', headers: HEAD })
        .then(function (r) { return r.json(); })
        .then(function (d) { b.classList.toggle('ativo', !!d.salvo); b.setAttribute('aria-pressed', d.salvo ? 'true' : 'false'); toast(d.salvo ? 'Salvo no seu perfil' : 'Removido dos salvos'); })
        .catch(function () { b.classList.toggle('ativo', antes); })
        .then(function () { b.disabled = false; });
    });

    /* ---- Carrossel: bolinhas, contador e setas ---- */
    function ligarCarrossel(car) {
      if (car.__ok) return; car.__ok = true;
      var track = car.querySelector('[data-car-track]');
      var dots = car.querySelectorAll('[data-car-dots] i');
      var cont = car.querySelector('[data-car-cont]');
      var n = track.children.length;
      function atual() { return Math.round(track.scrollLeft / Math.max(1, track.clientWidth)); }
      function atualizar() {
        var i = Math.max(0, Math.min(n - 1, atual()));
        dots.forEach(function (d, k) { d.classList.toggle('on', k === i); });
        if (cont) cont.textContent = (i + 1) + '/' + n;
        car.classList.toggle('no-inicio', i === 0); car.classList.toggle('no-fim', i === n - 1);
      }
      track.addEventListener('scroll', function () { window.requestAnimationFrame(atualizar); }, { passive: true });
      car.querySelector('[data-car-prev]').addEventListener('click', function (e) { e.stopPropagation(); track.scrollBy({ left: -track.clientWidth, behavior: 'smooth' }); });
      car.querySelector('[data-car-next]').addEventListener('click', function (e) { e.stopPropagation(); track.scrollBy({ left: track.clientWidth, behavior: 'smooth' }); });
      atualizar();
    }
    document.querySelectorAll('[data-carrossel]').forEach(ligarCarrossel);
    new MutationObserver(function () { document.querySelectorAll('[data-carrossel]').forEach(ligarCarrossel); }).observe(document.body, { childList: true, subtree: true });
  })();

  /* ---------- Service worker: cache dos estáticos + página offline (para todo mundo, não só quem ativou push) ---------- */
  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
  }

  /* ---------- Instalar o app (PWA): botão na sidebar/painel; iPhone ganha o passo a passo ---------- */
  (function () {
    var btns = document.querySelectorAll('[data-instalar-app]');
    if (!btns.length) return;
    var evt = null;
    var EH_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var instalado = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    function mostrar(sim) { btns.forEach(function (b) { b.hidden = !sim; }); }
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); evt = e; if (!instalado) mostrar(true); });
    window.addEventListener('appinstalled', function () { evt = null; mostrar(false); toast('App instalado. O ícone está na sua tela inicial.'); });
    if (EH_IOS && !instalado) mostrar(true);
    var dica = null;
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        if (evt) { evt.prompt(); evt.userChoice.then(function () { evt = null; mostrar(false); }).catch(function () {}); return; }
        if (!dica) {
          dica = document.createElement('div');
          dica.className = 'modal sheet-share';
          dica.hidden = true; dica.setAttribute('aria-hidden', 'true');
          dica.innerHTML = '<div class="modal-card share-card instalar-card">'
            + '<div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span><span class="sheet-titulo">Instalar o app</span>'
            + '<button type="button" class="sheet-x" data-fechar-modal aria-label="Fechar">&times;</button></div>'
            + (EH_IOS
              ? '<ol class="instalar-passos"><li>Toque em <strong>Compartilhar</strong> (o quadrado com a seta para cima) na barra do Safari.</li><li>Role e toque em <strong>Adicionar à Tela de Início</strong>.</li><li>Confirme em <strong>Adicionar</strong>. Pronto: o Anjo Secreto vira um app no seu iPhone.</li></ol>'
              : '<p class="texto-suave" style="padding:12px 4px;">No menu do navegador (⋮), toque em <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.</p>')
            + '</div>';
          document.body.appendChild(dica);
        }
        dica.hidden = false; dica.setAttribute('aria-hidden', 'false');
      });
    });
  })();

  /* ---------- Tutorial passo a passo (feed) ----------
     Passa por DENTRO das telas: abre os comentários, o sino, a pesquisa, vai até
     Mensagens (Direct × chat do anjo), os gostos e o Meu painel. Holofote sobre cada
     área + card com emoji, título e texto; progresso estilo stories (avança sozinho,
     segurar pausa, setas do teclado, "Pular" sempre à mão). Começa pelo marcador
     #tour-start (feed) e continua nas outras páginas pelo sessionStorage. No final,
     "Entendi" avisa o servidor; com sorteio feito, a roleta revela o protegido. */
  (function () {
    var CHAVE = 'anjoTour';
    var gatilho = document.getElementById('tour-start');
    var estado = null;
    try { estado = JSON.parse(sessionStorage.getItem(CHAVE) || 'null'); } catch (e) { estado = null; }
    if (!gatilho && !estado) return;
    if (gatilho && !estado) estado = { i: 0, nome: gatilho.getAttribute('data-nome') || '', sorteio: gatilho.getAttribute('data-sorteio') === '1' };
    var NOME = estado.nome || '', SORTEIO = !!estado.sorteio;
    var metaCsrf = document.querySelector('meta[name="csrf-token"]');
    var CSRF = metaCsrf ? metaCsrf.getAttribute('content') : '';
    var DUR = 12000; // ms por passo quando ninguém toca em nada (o 1º e o último esperam o toque)
    function salvar() { try { sessionStorage.setItem(CHAVE, JSON.stringify({ i: i, nome: NOME, sorteio: SORTEIO })); } catch (e) {} }
    function limpar() { try { sessionStorage.removeItem(CHAVE); sessionStorage.removeItem('anjoTourManual'); } catch (e) {} }

    function abrirComentarios() {
      var art = document.querySelector('.tw-post'); if (!art) return;
      var bloco = art.querySelector('.tw-comentarios-bloco');
      if (bloco && bloco.hasAttribute('hidden')) { var b = art.querySelector('[data-comentarios]'); if (b) b.click(); }
    }
    function fecharComentarios() {
      var art = document.querySelector('.tw-post'); if (!art) return;
      var bloco = art.querySelector('.tw-comentarios-bloco');
      if (bloco && !bloco.hasAttribute('hidden')) { var x = bloco.querySelector('.sheet-x') || art.querySelector('[data-comentarios]'); if (x) x.click(); }
    }
    function abrirSino() { var m = document.getElementById('painelNotif'); if (m) { m.classList.add('tour-mostra'); m.removeAttribute('hidden'); m.setAttribute('aria-hidden', 'false'); } }
    function fecharSino() { var m = document.getElementById('painelNotif'); if (m) { m.classList.remove('tour-mostra'); m.setAttribute('hidden', ''); m.setAttribute('aria-hidden', 'true'); } }
    function abrirBusca() { var t = document.getElementById('buscaTela'); if (t && t.hasAttribute('hidden')) { var b = document.querySelector('[data-busca-abrir]'); if (b) b.click(); } }
    function fecharBusca() { var t = document.getElementById('buscaTela'); if (t && !t.hasAttribute('hidden')) { var x = t.querySelector('[data-busca-fechar], .busca-voltar, .btn-icone'); if (x) x.click(); else t.setAttribute('hidden', ''); } }
    // Sem campanha em andamento a seção secreta não existe: monta um EXEMPLO igual ao real
    // (some ao sair da página / terminar o tour) só para explicar como vai funcionar.
    // Ícone de cada passo do tutorial (SVG no lugar do emoji)
    var TOUR_IC = {
      '🎁': '<polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>',
      '📸': '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="5"/>',
      '✍️': '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
      '📎': '<path d="M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>',
      '❤️': '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
      '💬': '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.8-.9L3 21l1.9-5.2A8.4 8.4 0 1 1 21 11.5z"/>',
      '📷': '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
      '🔔': '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
      '🔍': '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
      '💌': '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
      '🎭': '<path d="M3 6.5c3 1 6 1 9 0s6-1 9 0c0 6-2 10.5-5 10.5-2 0-2.5-2-4-2s-2 2-4 2c-3 0-5-4.5-5-10.5z"/><circle cx="8.5" cy="10.5" r="1.4"/><circle cx="15.5" cy="10.5" r="1.4"/>',
      '😇': '<ellipse cx="12" cy="4.5" rx="5" ry="1.8"/><circle cx="12" cy="14" r="7"/><path d="M9.5 15.5c1.4 1.3 3.6 1.3 5 0"/>',
      '🤫': '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
      '📝': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
      '💛': '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
      '🎯': '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    };
    function tourIcone(e) {
      var p = TOUR_IC[e] || TOUR_IC['🎁'];
      return '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
    }
    function montarDemoSecreta() {
      if (document.querySelector('.secao-secreta')) return;
      var scroll = document.querySelector('.direct-scroll'); if (!scroll) return;
      var box = document.createElement('div'); box.className = 'tour-demo';
      box.innerHTML = '<div class="direct-secao secao-secreta"><span>Anjo Secreto</span><span class="secao-hint">exemplo · aparece quando a campanha começar</span></div>'
        + '<a class="conv fixado conv-secreto tour-demo-anjo" href="#" tabindex="-1"><span class="conv-av anjo-av">😇</span><div class="conv-txt"><div class="conv-nome">Seu anjo <span class="tag-secreto">anônimo</span></div><div class="conv-sub">você não sabe quem é</div></div></a>'
        + '<a class="conv fixado conv-secreto sigilo tour-demo-protegido" href="#" tabindex="-1"><span class="conv-av"><span class="sig-emoji" aria-hidden="true">👀</span><span class="conv-mascara">🎭</span></span><div class="conv-txt"><div class="conv-nome"><span class="sig-generico">Seu protegido</span></div><div class="conv-sub">você é o anjo secreto dele(a)</div></div></a>';
      scroll.insertBefore(box, scroll.firstChild);
      box.addEventListener('click', function (e) { e.preventDefault(); });
    }
    function removerDemo() { Array.prototype.forEach.call(document.querySelectorAll('.tour-demo'), function (d) { d.remove(); }); }
    // Animação de "clique" no alvo apontado (dedinho + onda), antes de abrir/entrar
    function clicar(cb) {
      var p = PASSOS[i];
      var el = p && p.clica ? alvoDe(p) : null;
      if (!el) return cb();
      var r = el.getBoundingClientRect();
      var dedo = document.createElement('span'); dedo.className = 'tour-dedo'; dedo.textContent = '👆';
      dedo.style.left = (r.left + r.width / 2) + 'px'; dedo.style.top = (r.top + r.height / 2) + 'px';
      document.body.appendChild(dedo);
      foco.classList.add('clicando');
      setTimeout(function () { foco.classList.remove('clicando'); dedo.remove(); cb(); }, 720);
    }

    var PASSOS = [
      { pagina: '/feed', centro: true, emoji: '🎁', titulo: 'Bem-vindo(a), {nome}!', texto: 'Esse é o <strong>Anjo Secreto</strong> do escritório. Em dois minutos eu te levo por dentro de cada tela — pode só assistir ou tocar em avançar.' },
      { pagina: '/feed', alvo: ['.stories'], emoji: '📸', titulo: 'Stories', texto: 'Fotos e vídeos que somem em 24 horas. Toque no <strong>+</strong> do seu avatar para publicar. Anel dourado = story que você ainda não viu.' },
      { pagina: '/feed', alvo: ['form.post-compositor'], emoji: '✍️', titulo: 'Publicar no feed', texto: 'Escreva aqui. Dá para marcar colegas com <strong>@nome</strong> e colar uma foto direto com Ctrl+V.' },
      { pagina: '/feed', alvo: ['form.post-compositor .compositor-acoes'], emoji: '📎', titulo: 'Foto, dupla, enquete e câmera', texto: 'Da esquerda para a direita: <strong>foto</strong> da galeria, <strong>post em dupla</strong> (marca um colega como coautor), <strong>enquete</strong> para a equipe votar e a <strong>câmera</strong>.' },
      { pagina: '/feed', alvo: ['.tw-post .ig-acoes'], emoji: '❤️', titulo: 'Curtir, comentar, repostar', texto: 'Dois toques na foto curtem. Repostar leva a publicação para o seu perfil. O último ícone copia o link.' },
      { pagina: '/feed', alvo: ['.tw-post [data-comentarios]'], clica: true, emoji: '💬', titulo: 'Este balão abre os comentários', texto: 'Cada publicação tem a sua conversa. Vou tocar nele para você ver por dentro…' },
      { pagina: '/feed', se: '.tw-post .tw-reply', alvo: ['.tw-post .tw-reply'], emoji: '📷', titulo: 'Comentar — até com foto', texto: 'Escreva, use os emojis rápidos ou toque no ícone de imagem para <strong>comentar com uma foto</strong>. "Responder" já puxa o @ da pessoa.', antes: abrirComentarios, depois: fecharComentarios, espera: 500 },
      { pagina: '/feed', alvo: ['.side-sino', '.btn-sino'], clica: true, emoji: '🔔', titulo: 'O coração guarda as notificações', texto: 'Curtidas, comentários, menções, mensagens e aniversários chegam aqui. Tocando nele…' },
      { pagina: '/feed', se: '#painelNotif .notif-card', alvo: ['#painelNotif .notif-card'], emoji: '🔔', titulo: 'Painel de notificações', texto: 'Tudo numa lista, e na <strong>engrenagem</strong> você escolhe o que quer receber e ativa o aviso no celular (mesmo com o app fechado).', antes: abrirSino, depois: fecharSino, espera: 350 },
      { pagina: '/feed', alvo: ['.side-link[data-busca-abrir]', '.bi-item[data-busca-abrir]'], clica: true, emoji: '🔍', titulo: 'Pesquisar', texto: 'Aqui você encontra qualquer colega. Vou abrir…' },
      { pagina: '/feed', se: '#buscaTela .busca-campo', alvo: ['#buscaTela .busca-campo'], emoji: '🔍', titulo: 'Busca por nome ou @usuário', texto: 'Digite e toque na pessoa para abrir o perfil, os posts e os gostos dela.', antes: abrirBusca, depois: fecharBusca, espera: 400 },
      { pagina: '/feed', alvo: ['.side-link[href="/mensagens"]', '.bi-item[href="/mensagens"]'], clica: true, emoji: '💌', titulo: 'Mensagens', texto: 'Aqui moram o <strong>Direct do escritório</strong> e o <strong>chat secreto do Anjo</strong>. Vamos entrar para ver a diferença…' },
      { pagina: '/mensagens', se: '.direct-scroll', alvo: ['.direct-secao.secao-secreta'], emoji: '🎭', titulo: 'A parte secreta: Campanha do Anjo', texto: SORTEIO ? 'Esta seção só aparece com a campanha em andamento — e a sua já está! Duas conversas anônimas moram aqui.' : 'Esta seção <strong>aparece quando a campanha começar</strong> (montei um exemplo para você ver). Duas conversas anônimas vão morar aqui.', antes: montarDemoSecreta, espera: 150 },
      { pagina: '/mensagens', se: '.direct-scroll', alvo: ['.conv-secreto[href="/mensagens/anjo"]', '.tour-demo-anjo'], emoji: '😇', titulo: 'Seu anjo (anônimo)', texto: 'Conversa com <strong>quem tirou você</strong>. Você não sabe quem é — o app esconde o nome. Pode mandar recados, pedir dicas e agradecer os mimos.', antes: montarDemoSecreta },
      { pagina: '/mensagens', se: '.direct-scroll', alvo: ['.conv-secreto[href="/mensagens/protegido"]', '.tour-demo-protegido'], emoji: '🤫', titulo: 'Seu protegido (sigilo)', texto: 'Conversa com <strong>quem você tirou</strong>: ele(a) recebe tudo sem saber que é você. O nome fica escondido na lista — o olhinho mostra só para você. Só não vale assinar!', antes: montarDemoSecreta },
      { pagina: '/mensagens', alvo: ['.direct-secao:not(.secao-secreta)', '.direct-lista-topo'], irmaos: true, emoji: '💬', titulo: 'Direct do escritório', texto: 'Daqui para baixo é o chat normal, <strong>com nome e foto</strong>, com qualquer colega: texto, foto, áudio, vídeo e stories. Nada de segredo aqui.' },
      { pagina: '/mensagens', alvo: ['.notas'], emoji: '📝', titulo: 'Nota do dia', texto: 'Deixe um status rápido do seu dia (em reunião, de férias, precisando de café…). Ele aparece no seu avatar para todo mundo até a meia-noite.' },
      { pagina: '/mensagens', alvo: ['.side-link[href="/participante/preferencias"]', '.bi-item[href="/participante/preferencias"]'], clica: true, emoji: '💛', titulo: 'Preferências', texto: 'Seus gostos ficam aqui — é o que o seu anjo vai consultar. Vamos lá…' },
      { pagina: '/participante/preferencias', alvo: ['.pf-form', 'form.card'], emoji: '💛', titulo: 'Seus gostos', texto: 'Lanche, bebida, hobbies, o que não gosta, fotos de ideias: é o <strong>mapa</strong> que o seu anjo usa para acertar. Mantenha atualizado!' },
      { pagina: '/participante/preferencias', alvo: ['.side-link[href="/participante"]', '.bi-item[href="/participante"]'], clica: true, emoji: '🎯', titulo: 'Meu painel', texto: 'Por último, o painel: é onde você descobre <strong>quem tirou</strong>. Vamos ver…' },
      { pagina: '/participante', alvo: ['.painel-hero'], emoji: '🎯', titulo: 'Meu painel', texto: SORTEIO ? 'Aqui mora <strong>quem você tirou</strong>. Em "Ver o que gosta" você abre os gostos e as fotos de ideias da pessoa. Só você vê esta tela — cuidado com olhares por cima do ombro.' : 'Quando o sorteio rolar, <strong>quem você tirou</strong> aparece aqui, com um atalho para os gostos da pessoa. Só você vê esta tela.' },
      SORTEIO
        ? { pagina: '/participante', centro: true, final: true, logo: true, titulo: 'Hora do sorteio!', texto: 'O sorteio já rolou e tem alguém esperando por você. Toque em <strong>Entendi</strong> para descobrir quem você tirou. 🤫' }
        : { pagina: '/participante', centro: true, final: true, logo: true, titulo: 'Tudo pronto!', texto: '<strong>A campanha do Anjo vai começar em breve.</strong> Quando o sorteio rolar, você recebe um aviso e descobre quem tirou por aqui. Até lá: publique, converse e cuide em segredo. 😉' },
    ];

    function visivel(el) {
      if (!el) return false;
      var r = el.getBoundingClientRect();
      return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== 'hidden';
    }
    function alvoDe(p) {
      if (!p.alvo) return null;
      for (var a = 0; a < p.alvo.length; a++) {
        var els = document.querySelectorAll(p.alvo[a]);
        for (var b = 0; b < els.length; b++) if (visivel(els[b])) return els[b];
      }
      return null;
    }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function aqui(p) { return location.pathname === p.pagina; }
    // Este passo dá para mostrar nesta página? (alvo presente; passos de outra página contam como "ir para lá")
    // (passos que ABREM algo antes — comentários, sino, busca — valem se o gatilho existir, mesmo fechado)
    function cabe(p) { return p.centro || (p.se ? !!document.querySelector(p.se) : !!alvoDe(p)); }
    var DEBUG = false; try { DEBUG = localStorage.getItem('tourDebug') === '1'; } catch (e) {}
    function log() { if (DEBUG) console.log.apply(console, ['[tour]'].concat(Array.prototype.slice.call(arguments))); }

    var i = Math.min(Math.max(parseInt(estado.i, 10) || 0, 0), PASSOS.length - 1);
    var veu = document.createElement('div'); veu.className = 'tour-veu';
    var foco = document.createElement('div'); foco.className = 'tour-foco centro';
    var card = document.createElement('div'); card.className = 'tour-card centro';
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-live', 'polite'); card.setAttribute('aria-label', 'Tutorial');
    var timer = null, fimEm = 0, restante = DUR, pausado = false, acabou = false, pressaoEm = 0, montado = false, trocando = false;
    function liberarModais() { if (gatilho) gatilho.remove(); limpar(); document.dispatchEvent(new CustomEvent('tour:fim')); }

    function montar() {
      if (montado) return;
      montado = true;
      document.body.appendChild(veu); document.body.appendChild(foco); document.body.appendChild(card);
      document.body.classList.add('em-tour');
    }
    // Vai para o passo k: pula os que não cabem nesta página; se o passo é de outra página, navega.
    function irPara(k, recuando) {
      if (acabou) return;
      log('irPara', k, 'de', i, location.pathname);
      var atual = PASSOS[i];
      if (atual && atual.depois && aqui(atual)) { try { atual.depois(); } catch (e) {} }
      while (k >= 0 && k < PASSOS.length && aqui(PASSOS[k]) && !cabe(PASSOS[k])) k += recuando ? -1 : 1;
      if (k < 0) k = 0;
      if (k >= PASSOS.length) return terminar();
      trocando = true; clearTimeout(timer);
      // Passo que "aponta e clica": anima o toque no alvo antes de abrir/entrar
      clicar(function () {
        i = k; salvar();
        if (!aqui(PASSOS[i])) {
          // Próxima tela: a página atual some num fade e a próxima continua o tour
          // (se nenhum passo de lá couber, o próprio destino pula adiante ao carregar)
          var destino = PASSOS[i].pagina;
          document.body.classList.add('tour-trocando');
          setTimeout(function () { location.href = destino; }, 280);
          return;
        }
        render();
      });
    }
    // Troca de card com fade: o atual some, o novo entra (nada "pisca" de uma vez)
    function render() {
      montar();
      if (card.innerHTML) {
        card.classList.add('saindo');
        setTimeout(function () { if (!acabou) { card.classList.remove('saindo'); pintar(); } }, 200);
      } else pintar();
    }
    function pintar() {
      var p = PASSOS[i], ultimo = !!p.final;
      if (p.antes) { try { p.antes(); } catch (e) {} }
      var automatico = !ultimo && i > 0 && !manual; // o 1º e o último esperam a pessoa; no ritmo dela, nenhum avança sozinho
      var segs = PASSOS.map(function (_, k) { return '<span class="tour-seg' + (k < i ? ' feita' : k === i && automatico ? ' atual' : '') + '"><i></i></span>'; }).join('');
      var podeVoltar = i > 0 && aqui(PASSOS[i - 1]) && !ultimo;
      var icone = p.logo ? '<img class="tour-logo" src="/img/logo.png" alt="Mendes Anjo">' : '<span class="tour-emoji tour-ic" aria-hidden="true">' + tourIcone(p.emoji) + '</span>';
      card.innerHTML = '<div class="tour-prog" style="--dur:' + DUR + 'ms">' + segs + '</div>'
        + '<div class="tour-corpo">' + icone
        + '<h3 class="tour-titulo">' + esc(p.titulo.replace('{nome}', NOME)) + '</h3>'
        + '<p class="tour-texto">' + p.texto + '</p>'
        + '<div class="tour-acoes"><span class="tour-passo">' + (i + 1) + ' / ' + PASSOS.length + '</span>'
        + (podeVoltar ? '<button type="button" class="btn btn-secundario btn-sm tour-voltar" data-tour-voltar>Voltar</button>' : '')
        + (ultimo ? '' : '<button type="button" class="tour-pular" data-tour-pular>' + (i === 0 ? 'Agora não' : 'Pular') + '</button>')
        + '<button type="button" class="btn btn-primario btn-sm tour-prox" data-tour-prox>' + (ultimo ? 'Entendi' : i === 0 ? 'Vamos lá <span class="seta">➜</span>' : 'Próximo <span class="seta">➜</span>') + '</button></div>'
        + (i === 0 ? '<div class="tour-dica">Avança sozinho, como um vídeo — ou toque em Próximo para ir no seu ritmo.</div>' : '')
        + '<div class="tour-rodape">Desenvolvido por <strong>Ihago Martins</strong></div>'
        + '</div>';
      card.classList.remove('entrando'); void card.offsetWidth; card.classList.add('entrando');
      // Alvo que precisa abrir algo (comentários, sino, busca): espera a animação antes de medir
      setTimeout(function () { if (!acabou) posicionar(true); }, p.espera || 0);
      if (p.espera) posicionar(false);
      restante = DUR; fimEm = Date.now() + DUR;
      clearTimeout(timer);
      if (automatico) timer = setTimeout(function () { avancar('timer'); }, DUR);
      if (ultimo) confete();
      setTimeout(function () { trocando = false; }, 350); // ignora toques/teclas repetidos durante a troca
    }
    function posicionar(podeRolar) {
      var p = PASSOS[i], el = alvoDe(p);
      if (p.centro || !el) {
        foco.classList.add('centro'); card.classList.add('centro');
        card.style.top = ''; card.style.left = ''; card.style.bottom = '';
        veu.style.clipPath = ''; // card central: a página inteira fica desfocada atrás
        return;
      }
      foco.classList.remove('centro'); card.classList.remove('centro');
      var r = el.getBoundingClientRect(), vh = window.innerHeight, vw = window.innerWidth;
      if (p.irmaos) { // o alvo + o que vem depois dele (ex.: título da seção + a lista de conversas)
        var fundo = r.bottom, irmao = el.nextElementSibling, n = 0;
        while (irmao && n < 12) { var ri = irmao.getBoundingClientRect(); if (ri.height > 0) fundo = Math.max(fundo, Math.min(ri.bottom, vh - 70)); irmao = irmao.nextElementSibling; n++; }
        r = { top: r.top, left: r.left, width: r.width, height: Math.max(r.height, fundo - r.top), bottom: Math.max(r.bottom, fundo) };
      }
      if (podeRolar && (r.top < 70 || r.bottom > vh - 110)) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setTimeout(function () { if (!acabou) posicionar(false); }, 450);
      }
      // Alvo mais alto que a tela (ex.: o formulário de gostos): ilumina só o começo dele
      if (r.height > vh * 0.6) {
        var topoVisivel = Math.max(r.top, 8);
        r = { top: topoVisivel, left: r.left, width: r.width, height: Math.min(vh * 0.5, r.bottom - topoVisivel), bottom: topoVisivel + Math.min(vh * 0.5, r.bottom - topoVisivel) };
      }
      var pad = 8;
      foco.style.top = (r.top - pad) + 'px'; foco.style.left = (r.left - pad) + 'px';
      foco.style.width = (r.width + pad * 2) + 'px'; foco.style.height = (r.height + pad * 2) + 'px';
      foco.style.borderRadius = (r.height <= 64 ? (r.height + pad * 2) / 2 : 16) + 'px';
      // Recorte no véu desfocado: a área iluminada fica nítida, o resto borrado
      var L = (r.left - pad).toFixed(0) + 'px', T = (r.top - pad).toFixed(0) + 'px';
      var R = (r.left + r.width + pad).toFixed(0) + 'px', B = (r.top + r.height + pad).toFixed(0) + 'px';
      veu.style.clipPath = 'polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ' + L + ' ' + T + ', ' + L + ' ' + B + ', ' + R + ' ' + B + ', ' + R + ' ' + T + ', ' + L + ' ' + T + ')';
      var ch = card.offsetHeight, cw = card.offsetWidth, mobile = vw <= 640;
      var left = mobile ? 10 : Math.max(12, Math.min(vw - cw - 12, r.left + r.width / 2 - cw / 2));
      var top;
      if (vh - r.bottom - 16 >= ch + 12) top = r.bottom + 16;          // cabe embaixo do alvo
      else if (r.top - 16 >= ch + 12) top = r.top - ch - 16;           // cabe em cima
      else top = Math.max(12, Math.min(vh - ch - 12, r.bottom + 16));  // sem espaço: o mais perto possível
      card.style.left = left + 'px'; card.style.top = top + 'px'; card.style.bottom = '';
    }
    // Quem toca em "Próximo" (ou usa o teclado/toque) assume o ritmo: o tour para de
    // avançar sozinho dali em diante. O modo automático fica só para quem assiste.
    var manual = false;
    try { manual = sessionStorage.getItem('anjoTourManual') === '1'; } catch (e) {}
    function assumirRitmo() { if (manual) return; manual = true; try { sessionStorage.setItem('anjoTourManual', '1'); } catch (e) {} clearTimeout(timer); card.classList.add('manual'); }
    function avancar(origem) {
      if (acabou || trocando) return;
      log('avancar', origem || '?', 'de', i);
      if (origem && origem !== 'timer') assumirRitmo();
      if (PASSOS[i].final) return terminar();
      irPara(i + 1, false);
    }
    function voltar() { if (!trocando && i > 0 && aqui(PASSOS[i - 1])) irPara(i - 1, true); }
    function pausar() {
      if (pausado || acabou) return;
      pausado = true; card.classList.add('pausado');
      clearTimeout(timer); restante = Math.max(0, fimEm - Date.now());
    }
    function retomar() {
      if (!pausado || acabou) return;
      pausado = false; card.classList.remove('pausado');
      if (!PASSOS[i].final && i > 0 && !manual) { fimEm = Date.now() + restante; timer = setTimeout(function () { avancar('timer'); }, restante); }
    }
    function confete() {
      var c = document.createElement('div'); c.className = 'tour-confete';
      var cores = ['#e3b341', '#f0f6fc', '#58a6ff', '#3fb950', '#ff7b72', '#d2a8ff', '#ffa657'];
      for (var k = 0; k < 90; k++) {
        var s = document.createElement('span');
        s.style.left = (Math.random() * 100) + '%';
        s.style.background = cores[k % cores.length];
        s.style.animationDuration = (2.4 + Math.random() * 2) + 's';
        s.style.animationDelay = (Math.random() * 0.9) + 's';
        s.style.width = (6 + Math.random() * 6) + 'px';
        c.appendChild(s);
      }
      document.body.appendChild(c);
      setTimeout(function () { c.remove(); }, 5200);
    }
    function terminar() {
      if (acabou) return;
      acabou = true; clearTimeout(timer);
      var p = PASSOS[i];
      if (p && p.depois && aqui(p)) { try { p.depois(); } catch (e) {} }
      card.classList.add('saindo'); foco.classList.add('centro');
      removerDemo();
      // keepalive: o aviso ao servidor completa mesmo se a página mudar logo em seguida
      fetch('/participante/tutorial/visto', { method: 'POST', keepalive: true, headers: { 'X-CSRF-Token': CSRF, 'X-Requested-With': 'fetch' } }).catch(function () {});
      setTimeout(function () { veu.remove(); foco.remove(); card.remove(); document.body.classList.remove('em-tour'); }, 250);
      if (/[?&]tour=1/.test(location.search)) history.replaceState(null, '', location.pathname);
      liberarModais(); // agora sim: aviso, roleta (revela o protegido) e aniversário podem aparecer
    }

    card.addEventListener('click', function (e) {
      if (e.target.closest('[data-tour-prox]')) avancar('botao');
      else if (e.target.closest('[data-tour-voltar]')) { assumirRitmo(); voltar(); }
      else if (e.target.closest('[data-tour-pular]')) terminar();
    });
    // Segurar pausa (como nos stories); toque rápido no escuro avança
    veu.addEventListener('pointerdown', function () { pressaoEm = Date.now(); pausar(); });
    veu.addEventListener('pointerup', function () { retomar(); if (Date.now() - pressaoEm < 220) avancar('toque'); });
    veu.addEventListener('pointercancel', retomar);
    card.addEventListener('pointerdown', function (e) { if (!e.target.closest('button')) pausar(); });
    card.addEventListener('pointerup', function () { retomar(); });
    card.addEventListener('mouseenter', pausar);
    card.addEventListener('mouseleave', function () { retomar(); });
    document.addEventListener('keydown', function (e) {
      if (acabou || !montado) return;
      if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); avancar('tecla ' + e.key); }
      else if (e.key === 'ArrowLeft') voltar();
      else if (e.key === 'Escape') terminar();
    });
    var raf = null;
    function reposicionar() { if (acabou || !montado) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(function () { posicionar(false); }); }
    window.addEventListener('resize', reposicionar);
    window.addEventListener('scroll', reposicionar, true);

    // Começo (feed, com intro do anjo ou só o fade) ou continuação vinda de outra página
    var continuando = !!estado && !gatilho;
    var espera = continuando ? 350 : document.documentElement.classList.contains('mini') ? 650 : 2800;
    // Ao chegar numa página, dá um tempo para a tela assentar antes de decidir que um
    // passo "não cabe" (ex.: sem campanha → sem chat secreto, aí pula adiante).
    function comecar(tentativa) {
      if (acabou) return;
      log('comecar', tentativa, 'passo', i, location.pathname, 'aqui', aqui(PASSOS[i]), 'cabe', cabe(PASSOS[i]));
      if (!aqui(PASSOS[i])) return irPara(i, false);
      if (cabe(PASSOS[i])) return render();
      if (tentativa < 3) return setTimeout(function () { comecar(tentativa + 1); }, 400);
      irPara(i + 1, false);
    }
    setTimeout(function () { comecar(0); }, espera);
  })();


  /* ---------- Fileiras de filtros que rolam de lado (admin: Usuários, Logs; Notificações; Pesquisa): marca se ainda há
     filtro escondido à direita ou à esquerda, para o tema esmaecer só a ponta que continua ---------- */
  document.querySelectorAll('.adm-chips, .notif-tabs, .busca-chips').forEach(function (nav) {
    function marcar() {
      var max = nav.scrollWidth - nav.clientWidth;
      nav.classList.toggle('tem-mais-dir', nav.scrollLeft < max - 2);
      nav.classList.toggle('tem-mais-esq', nav.scrollLeft > 2);
    }
    nav.addEventListener('scroll', marcar, { passive: true });
    window.addEventListener('resize', marcar);
    // a da pesquisa começa escondida e só aparece ao digitar: remarca quando o tamanho dela muda
    if (window.ResizeObserver) new ResizeObserver(marcar).observe(nav);
    marcar();
  });

  /* ---------- Admin → Setores: o seletor da linha grava na hora; os chips filtram e contam ---------- */
  (function () {
    var tela = document.querySelector('[data-adm-setores]');
    if (!tela) return;
    var filtro = '', termo = '';
    // A mesma tela serve para Filiais: data-campo diz o que grava (setor | filial) e os textos da folha
    var campo = tela.getAttribute('data-campo') || 'setor';
    var buscaIn = tela.querySelector('[data-setores-busca]'), buscaX = tela.querySelector('[data-setores-busca-x]');
    function csrf() { var m = document.querySelector('meta[name="csrf-token"]'); return m ? m.getAttribute('content') : ''; }
    function semAcento(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
    function aplicar() {
      var n = 0;
      tela.querySelectorAll('[data-setor-pessoa]').forEach(function (el) {
        var s = el.getAttribute('data-setor') || '';
        var ok = (!filtro || (filtro === '-' ? !s : s === filtro))
          && (!termo || semAcento(el.getAttribute('data-nome') + ' ' + el.getAttribute('data-login')).indexOf(termo) >= 0);
        el.hidden = !ok; if (ok) n++;
      });
      tela.querySelector('[data-setores-vazio]').hidden = n > 0;
    }
    function contar() {
      var c = {};
      tela.querySelectorAll('[data-setor-pessoa]').forEach(function (el) { var s = el.getAttribute('data-setor') || '-'; c[s] = (c[s] || 0) + 1; });
      tela.querySelectorAll('[data-setores-n]').forEach(function (x) {
        var n = c[x.getAttribute('data-setores-n')] || 0;
        x.textContent = n;
        // Filiais: menos que o mínimo do sorteio (e alguém lá) = chip de alerta
        var chip = x.closest('[data-min]');
        if (chip) chip.classList.toggle('alerta', n > 0 && n < (parseInt(chip.getAttribute('data-min'), 10) || 0));
      });
      var sem = tela.querySelector('[data-setores-filtro="-"]'); if (sem) sem.classList.toggle('alerta', !!c['-']);
    }
    tela.addEventListener('click', function (e) {
      var c = e.target.closest('[data-setores-filtro]'); if (!c) return;
      filtro = c.getAttribute('data-setores-filtro');
      tela.querySelectorAll('[data-setores-filtro]').forEach(function (x) { x.classList.toggle('ativo', x === c); });
      c.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      aplicar();
    });
    if (buscaIn) buscaIn.addEventListener('input', function () {
      termo = semAcento(buscaIn.value.trim()).replace(/^@/, ''); buscaX.hidden = !buscaIn.value; aplicar();
    });
    if (buscaX) buscaX.addEventListener('click', function () { buscaIn.value = ''; termo = ''; buscaX.hidden = true; aplicar(); buscaIn.focus(); });
    // Tocar na pílula abre a folha "Setor de Fulano" com os setores em cartões; escolher grava na hora.
    // A pessoa continua visível mesmo se sair do filtro (a lista só se reorganiza no próximo toque num
    // filtro), para dar para ver o que mudou.
    var tpl = tela.querySelector('[data-setores-opcoes]'), folha = null, linhaAberta = null;
    function montarFolha() {
      folha = document.createElement('div');
      folha.className = 'modal sheet-share'; folha.hidden = true; folha.setAttribute('aria-hidden', 'true');
      folha.innerHTML = '<div class="modal-card share-card comp-mais-card adm-folha setor-folha">'
        + '<div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span><span class="sheet-titulo">' + (campo === 'filial' ? 'Filial' : 'Setor') + '</span>'
        + '<button type="button" class="sheet-x" data-fechar-modal aria-label="Fechar">&times;</button></div>'
        + '<div class="adm-op-quem"></div><div class="setor-folha-ops"></div></div>';
      folha.querySelector('.setor-folha-ops').appendChild(tpl.content.cloneNode(true));
      document.body.appendChild(folha);
      folha.addEventListener('click', function (e) {
        var b = e.target.closest('[data-setor-op]'); if (!b || !linhaAberta) return;
        fecharModal(folha);
        salvar(linhaAberta, b);
      });
    }
    tela.addEventListener('click', function (e) {
      var b = e.target.closest('[data-setor-abrir]'); if (!b) return;
      if (!folha) montarFolha();
      linhaAberta = b.closest('[data-setor-pessoa]');
      var atual = linhaAberta.getAttribute('data-setor') || '';
      folha.querySelectorAll('[data-setor-op]').forEach(function (o) { o.classList.toggle('atual', o.getAttribute('data-setor-op') === atual); });
      var av = linhaAberta.querySelector('.adm-av'), nome = linhaAberta.getAttribute('data-nome');
      var quem = folha.querySelector('.adm-op-quem');
      quem.innerHTML = '<span class="adm-av">' + (av ? av.innerHTML : '') + '</span><div><strong></strong><small></small></div>';
      quem.querySelector('strong').textContent = (tela.getAttribute('data-folha-tit') || 'Setor de') + ' ' + String(nome).split(/\s+/)[0];
      quem.querySelector('small').textContent = tela.getAttribute('data-folha-sub') || 'Na arrecadação, cada setor vira um anjo';
      abrirModal(folha);
    });
    function salvar(linha, op) {
      var rot = linha.querySelector('[data-setor-abrir]'), novo = op.getAttribute('data-setor-op');
      if (novo === (linha.getAttribute('data-setor') || '')) return;
      rot.classList.add('salvando');
      fetch(rot.getAttribute('data-url'), { method: 'POST', body: new URLSearchParams([['_csrf', csrf()], [campo, novo]]),
        headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'X-CSRF-Token': csrf() } })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
        .then(function (d) {
          if (!d || !d.ok) { if (window.toast) window.toast((d && d.erro) || 'Não foi possível salvar.'); return; }
          var valor = d[campo] || '';
          linha.setAttribute('data-setor', valor);
          rot.classList.toggle('vazio', !valor);
          var ic = rot.querySelector('.setor-sel-ic');
          ic.innerHTML = valor ? op.querySelector('.setor-op-ic').innerHTML : "<svg width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><line x1=\"12\" y1=\"5\" x2=\"12\" y2=\"19\"/><line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\"/></svg>";
          rot.querySelector('.setor-sel-txt').textContent = valor ? op.getAttribute('data-sigla') : 'Definir';
          contar();
          if (window.toast && d.msg) window.toast(d.msg);
        })
        .catch(function () { if (window.toast) window.toast('Sem conexão. Tente de novo.'); })
        .finally(function () { rot.classList.remove('salvando'); });
    }
  })();

  /* ---------- Campanha de arrecadação de cestas: tipo ao criar (o nome sugerido acompanha), registrar a
     doação no painel (foto + kg, sem recarregar), apagar a própria doação e o total do escritório ao vivo.
     O ranking dos anjos usa o kg por pessoa de cada setor (o servidor calcula). ---------- */
  (function () {
    function csrf() { var m = document.querySelector('meta[name="csrf-token"]'); return m ? m.getAttribute('content') : ''; }
    function postar(url, corpo) {
      return fetch(url, { method: 'POST', body: corpo, headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'X-CSRF-Token': csrf() } })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); });
    }
    function avisar(m) { if (window.toast && m) window.toast(m); }
    // "2,5" / "2.5" → 2.5 (0 se não der)
    function lerKg(v) { var n = parseFloat(String(v || '').replace(/\s|kg/gi, '').replace(',', '.')); return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; }
    function kgTxt(n) { return String(n).replace('.', ','); }

    // Criar campanha: o nome sugerido acompanha o tipo escolhido
    var nova = document.querySelector('[data-camp-nova]');
    if (nova) nova.addEventListener('change', function (e) {
      var r = e.target.closest('input[name="tipo"]');
      var alvo = nova.querySelector('[data-camp-nome]');
      if (r && alvo) alvo.textContent = r.getAttribute('data-nome') || '';
      var arr = nova.querySelector('[data-camp-arr]');
      if (r && arr) arr.hidden = r.value !== 'ARRECADACAO';
    });

    // Passo − / + do peso (meio quilo por toque)
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-arr-menos], [data-arr-mais]');
      if (!b) return;
      var inp = b.closest('[data-arr-passo]').querySelector('input');
      var v = lerKg(inp.value) + (b.hasAttribute('data-arr-mais') ? 0.5 : -0.5);
      inp.value = v > 0 ? kgTxt(Math.round(v * 100) / 100) : '';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Total do escritório ao vivo (alguém registrou ou apagou uma doação)
    document.addEventListener('sse:arrecadacao', function (e) {
      var d = e.detail || {};
      if (d.kgTxt) document.querySelectorAll('[data-arr-kg-total]').forEach(function (el) { el.textContent = d.kgTxt; });
      // Ranking dos anjos (painel) e a faixa do grupo do anjo (Direct): busca os novos já montados
      var rk = document.querySelector('[data-arr-ranking]');
      var fx = document.querySelector('[data-faixa-anjo]');
      if (rk || fx) fetch('/participante/arrecadacao/ranking', { headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json' } })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j || !j.ok) return;
          if (rk && j.html) rk.innerHTML = j.html;
          if (fx && j.faixa) fx.outerHTML = j.faixa;
        })
        .catch(function () {});
    });

    function atualizarMinhas(meuKgTxt) {
      var lista = document.querySelector('[data-arr-minhas]');
      if (!lista) return;
      var tem = !!lista.querySelector('[data-arr-minha]');
      var vazio = lista.querySelector('[data-arr-minhas-vazio]');
      if (vazio) vazio.hidden = tem;
      var kg = document.querySelector('[data-arr-meu-kg]');
      if (kg) kg.textContent = tem && meuKgTxt ? ' · ' + meuKgTxt : '';
    }

    // ---- Itens da doação ([data-arr-its], na folha do painel e no compositor do feed): toque liga/desliga o
    //      item (a linha aparece com 1 kg), o "−" que chega a zero tira o item e o total soma sozinho ----
    var itsSomar = function (box) {
      var s = 0;
      box.querySelectorAll('[data-arr-linha]:not([hidden]) [data-arr-kg]').forEach(function (inp) { s += lerKg(inp.value); });
      return Math.round(s * 100) / 100;
    };
    var itsAtualizar = function (box) {
      var t = itsSomar(box);
      box.setAttribute('data-total', t);
      var el = box.querySelector('[data-arr-total]');
      if (el) el.textContent = kgTxt(t) + ' kg';
      box.dispatchEvent(new CustomEvent('arr:its', { bubbles: true, detail: { total: t } }));
    };
    var itsMarcar = function (box, chave, ligado) {
      var chip = box.querySelector('[data-arr-item="' + chave + '"]');
      var linha = box.querySelector('[data-arr-linha="' + chave + '"]');
      if (!chip || !linha) return;
      var inp = linha.querySelector('[data-arr-kg]');
      chip.setAttribute('aria-pressed', ligado ? 'true' : 'false');
      linha.hidden = !ligado;
      if (ligado && !lerKg(inp.value)) inp.value = '1';
      if (!ligado) inp.value = '';
      itsAtualizar(box);
    };
    var itsLimpar = function (box) {
      box.querySelectorAll('[data-arr-item]').forEach(function (c) { c.setAttribute('aria-pressed', 'false'); });
      box.querySelectorAll('[data-arr-linha]').forEach(function (l) { l.hidden = true; l.querySelector('[data-arr-kg]').value = ''; });
      itsAtualizar(box);
    };
    document.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-arr-item]');
      var box = chip && chip.closest('[data-arr-its]');
      if (box) itsMarcar(box, chip.getAttribute('data-arr-item'), chip.getAttribute('aria-pressed') !== 'true');
    });
    document.addEventListener('input', function (e) {
      var inp = e.target.closest('[data-arr-kg]');
      var box = inp && inp.closest('[data-arr-its]');
      if (!box) return;
      var limpo = inp.value.replace(/[^0-9.,]/g, '');
      if (limpo !== inp.value) inp.value = limpo;
      var linha = inp.closest('[data-arr-linha]');
      if (!e.isTrusted && !inp.value && linha) { itsMarcar(box, linha.getAttribute('data-arr-linha'), false); return; }
      itsAtualizar(box);
    });

    // Registrar doação na folha do painel: foto (com prévia) + os itens + legenda
    var form = document.querySelector('[data-arr-doar]');
    if (form) {
      var inpFoto = form.querySelector('[data-arr-foto-inp]');
      var previa = form.querySelector('[data-arr-foto-previa]');
      var trocar = form.querySelector('[data-arr-foto-trocar]');
      var caixa = form.querySelector('[data-arr-foto]');
      var its = form.querySelector('[data-arr-its]');
      var btn = form.querySelector('[data-arr-doar-btn]');
      var url = null;
      var liberar = function () {
        btn.disabled = !(inpFoto.files && inpFoto.files[0]) || !Number(its && its.getAttribute('data-total'));
      };
      form.addEventListener('arr:its', liberar);
      inpFoto.addEventListener('change', function () {
        var f = inpFoto.files && inpFoto.files[0];
        if (url) { URL.revokeObjectURL(url); url = null; }
        if (f) { url = URL.createObjectURL(f); previa.src = url; }
        previa.hidden = !f; trocar.hidden = !f; caixa.classList.toggle('com-foto', !!f);
        liberar();
      });
      var limpar = function () {
        form.reset();
        if (its) itsLimpar(its);
        if (url) { URL.revokeObjectURL(url); url = null; }
        previa.hidden = true; trocar.hidden = true; caixa.classList.remove('com-foto');
      };
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (btn.disabled || form.dataset.enviando) return;
        form.dataset.enviando = '1';
        btn.classList.add('enviando');
        postar(form.action, new FormData(form))
          .then(function (d) {
            if (!d || !d.ok) { avisar((d && d.erro) || 'Não foi possível registrar.'); return; }
            var lista = document.querySelector('[data-arr-minhas]');
            if (lista && d.html) {
              lista.insertAdjacentHTML('afterbegin', d.html.trim());
              var nova = lista.firstElementChild;
              if (nova) nova.classList.add('trocou');
            }
            atualizarMinhas(d.meuKgTxt);
            limpar();
            if (typeof fecharModal === 'function') fecharModal(form.closest('.modal'));
            avisar(d.msg);
          })
          .catch(function () { avisar('Sem conexão. Tente de novo.'); })
          .finally(function () { delete form.dataset.enviando; btn.classList.remove('enviando'); liberar(); });
      });
    }

    // Compositor do feed: "Doação para as cestas" liga a escolha dos itens; o post vira a doação
    var comp = document.querySelector('form.post-compositor');
    var dBtn = comp && comp.querySelector('[data-doacao-btn]');
    var dInp = comp && comp.querySelector('[data-doacao-input]');
    var dBox = comp && comp.querySelector('[data-doacao-box]');
    if (dBtn && dInp && dBox) {
      var dIts = dBox.querySelector('[data-arr-its]');
      var dTa = comp.querySelector('textarea[name="texto"]');
      var dPlaceholder = dTa ? dTa.getAttribute('placeholder') : '';
      var aplicarDoacao = function (ligado) {
        dInp.value = ligado ? '1' : '';
        dBtn.classList.toggle('ativo', ligado);
        dBtn.setAttribute('aria-pressed', ligado ? 'true' : 'false');
        comp.classList.toggle('doacao', ligado);
        dBox.hidden = !ligado;
        if (!ligado && dIts) itsLimpar(dIts);
        if (dTa) dTa.setAttribute('placeholder', ligado ? 'Escreva uma legenda para a sua doação…' : dPlaceholder);
        // Doação já sai dourada: desliga o Presente de Anjo
        var pres = comp.querySelector('[data-presente-input]');
        var presBtn = document.querySelector('[data-presente-btn]');
        if (ligado && pres && pres.value === '1' && presBtn) presBtn.click();
      };
      dBtn.addEventListener('click', function () { aplicarDoacao(dInp.value !== '1'); });
      comp.addEventListener('reset', function () { setTimeout(function () { aplicarDoacao(false); }, 0); });
      // Antes do envio: precisa da foto e de pelo menos um item com kg
      comp.addEventListener('submit', function (e) {
        if (dInp.value !== '1') return;
        var foto = comp.querySelector('[data-foto]');
        var temFoto = foto && foto.files && foto.files.length;
        var total = Number(dIts && dIts.getAttribute('data-total'));
        if (temFoto && total) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        avisar(!temFoto ? 'Coloque a foto do que você doou.' : 'Toque no que você doou e coloque os kg.');
      }, true);
    }

    // Apagar a própria doação (o card de confirmação roda antes e cancela o primeiro envio)
    document.addEventListener('submit', function (e) {
      var f = e.target.closest('[data-arr-apagar]');
      if (!f || e.defaultPrevented) return;
      e.preventDefault();
      if (f.dataset.enviando) return;
      f.dataset.enviando = '1';
      postar(f.action, new URLSearchParams({ _csrf: csrf() }))
        .then(function (d) {
          if (!d || !d.ok) { avisar((d && d.erro) || 'Não foi possível apagar.'); return; }
          var item = f.closest('[data-arr-minha]');
          if (item) item.remove();
          atualizarMinhas(d.meuKgTxt);
          avisar(d.msg);
        })
        .catch(function () { avisar('Sem conexão. Tente de novo.'); })
        .finally(function () { delete f.dataset.enviando; });
    });
  })();

  /* ---------- Painel do admin fluido: ações sem recarregar ([data-adm-form] e a folha ⋯),
     busca e filtros de usuários na hora, novo usuário numa folha. O servidor devolve
     { ok, msg, erro, aviso, html, resumo }: a linha da pessoa já pronta e as contagens. ---------- */
  (function () {
    if (!document.querySelector('.barra-inferior a[href="/admin"]')) return; // só no admin
    function csrf() { var m = document.querySelector('meta[name="csrf-token"]'); return m ? m.getAttribute('content') : ''; }
    function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; }
    function semAcento(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
    function postar(url, corpo) {
      if (!corpo) corpo = new URLSearchParams({ _csrf: csrf() });
      return fetch(url, { method: 'POST', body: corpo, headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'X-CSRF-Token': csrf() } })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); });
    }
    window.__admPostar = postar;

    // Aviso importante depois de uma ação (ex.: a pessoa inativada estava no sorteio): card com "Entendi"
    var avisoModal = null;
    function avisar(texto, link) {
      if (!avisoModal) {
        avisoModal = document.createElement('div');
        avisoModal.className = 'modal'; avisoModal.hidden = true; avisoModal.setAttribute('aria-hidden', 'true');
        avisoModal.innerHTML = '<div class="modal-card conf-card"><h3 class="conf-titulo">Atenção</h3><p class="texto-suave conf-sub"></p>'
          + '<div class="modal-acoes"><a class="btn btn-secundario btn-sm" data-adm-aviso-link hidden>Ver campanha</a>'
          + '<button type="button" class="btn btn-primario btn-sm" data-fechar-modal>Entendi</button></div></div>';
        document.body.appendChild(avisoModal);
      }
      avisoModal.querySelector('.conf-sub').textContent = texto;
      var a = avisoModal.querySelector('[data-adm-aviso-link]');
      a.hidden = !link; if (link) a.href = link;
      abrirModal(avisoModal);
    }
    window.__admAvisar = avisar;

    // Senha provisória recém-gerada: aparece uma vez, com "Copiar" (o copiar é o handler geral)
    var senhaModal = null;
    function mostrarSenha(nome, senha) {
      if (!senhaModal) {
        senhaModal = document.createElement('div');
        senhaModal.className = 'modal'; senhaModal.hidden = true; senhaModal.setAttribute('aria-hidden', 'true');
        senhaModal.innerHTML = '<div class="modal-card conf-card adm-senha-card">'
          + '<span class="adm-senha-ic" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>'
          + '<h3 class="conf-titulo"></h3><code class="adm-senha"></code>'
          + '<p class="texto-suave conf-sub">Passe essa senha para a pessoa. Ela só aparece agora: no próximo login o app pede a senha definitiva.</p>'
          + '<div class="modal-acoes"><button type="button" class="btn btn-secundario btn-sm" data-fechar-modal>Pronto</button>'
          + '<button type="button" class="btn btn-primario btn-sm" data-copiar-aviso="Senha copiada">Copiar senha</button></div></div>';
        document.body.appendChild(senhaModal);
      }
      senhaModal.querySelector('.conf-titulo').textContent = 'Senha provisória de ' + nome;
      senhaModal.querySelector('.adm-senha').textContent = senha;
      senhaModal.querySelector('[data-copiar-aviso]').setAttribute('data-copiar-texto', senha);
      abrirModal(senhaModal);
    }
    window.__admMostrarSenha = mostrarSenha;

    /* --- Lista de usuários: busca e filtros sem recarregar --- */
    var tela = document.querySelector('[data-adm-usuarios]');
    var buscaIn = tela && tela.querySelector('[data-adm-busca]');
    var chipAtivo = tela && tela.querySelector('[data-adm-filtro].ativo');
    var filtroAtual = chipAtivo ? chipAtivo.getAttribute('data-adm-filtro') : 'todos';
    var termo = buscaIn ? semAcento(buscaIn.value.trim()).replace(/^@/, '') : '';
    function casaFiltro(el) {
      var sit = el.getAttribute('data-sit');
      if (filtroAtual === 'pendentes') return sit === 'pendente';
      if (filtroAtual === 'aprovados') return sit === 'ativo';
      if (filtroAtual === 'inativos') return el.hasAttribute('data-inativo');
      if (filtroAtual === 'recusados') return sit === 'recusado';
      if (filtroAtual === 'admins') return el.hasAttribute('data-admin');
      return true;
    }
    function aplicarFiltro() {
      if (!tela) return;
      var n = 0;
      tela.querySelectorAll('[data-adm-pessoa]').forEach(function (el) {
        var ok = casaFiltro(el) && (!termo || semAcento(el.getAttribute('data-nome') + ' ' + el.getAttribute('data-login')).indexOf(termo) >= 0);
        el.hidden = !ok;
        if (ok) n++;
      });
      var vazio = tela.querySelector('[data-adm-vazio]');
      if (vazio) vazio.hidden = n > 0;
    }
    function lembrarUrl() {
      var p = new URLSearchParams();
      if (filtroAtual !== 'todos') p.set('f', filtroAtual);
      if (buscaIn && buscaIn.value.trim()) p.set('q', buscaIn.value.trim());
      var q = p.toString();
      history.replaceState(history.state, '', location.pathname + (q ? '?' + q : ''));
    }
    if (tela) {
      tela.addEventListener('click', function (e) {
        var c = e.target.closest('[data-adm-filtro]');
        if (!c || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        filtroAtual = c.getAttribute('data-adm-filtro');
        tela.querySelectorAll('[data-adm-filtro]').forEach(function (x) { x.classList.toggle('ativo', x === c); });
        c.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        aplicarFiltro(); lembrarUrl();
      });
      if (buscaIn) {
        var xBusca = tela.querySelector('[data-adm-busca-x]');
        buscaIn.addEventListener('input', function () {
          termo = semAcento(buscaIn.value.trim()).replace(/^@/, '');
          if (xBusca) xBusca.hidden = !buscaIn.value;
          aplicarFiltro(); lembrarUrl();
        });
        buscaIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); buscaIn.blur(); } });
        if (xBusca) xBusca.addEventListener('click', function () { buscaIn.value = ''; buscaIn.dispatchEvent(new Event('input')); buscaIn.focus(); });
      }
    }

    function atualizarContagens(resumo) {
      if (!resumo) return;
      document.querySelectorAll('[data-adm-n]').forEach(function (s) {
        var k = s.getAttribute('data-adm-n');
        if (resumo[k] != null) s.textContent = resumo[k];
      });
      var pend = document.querySelector('[data-adm-filtro="pendentes"]');
      if (pend) pend.classList.toggle('alerta', resumo.pendentes > 0);
      var r = document.querySelector('[data-adm-resumo]');
      if (r) r.textContent = resumo.aprovados + (resumo.aprovados === 1 ? ' ativo' : ' ativos')
        + (resumo.pendentes ? ' · ' + resumo.pendentes + ' aguardando' : '')
        + (resumo.inativos ? ' · ' + resumo.inativos + (resumo.inativos === 1 ? ' inativo' : ' inativos') : '');
      document.dispatchEvent(new CustomEvent('adm:resumo', { detail: resumo }));
    }

    function trocarLinha(linha, html) {
      var t = document.createElement('div');
      t.innerHTML = html.trim();
      var nova = t.firstElementChild;
      if (!nova) return null;
      linha.replaceWith(nova);
      nova.classList.add('trocou');
      return nova;
    }
    function tirarLinha(linha) {
      if (!linha) return;
      linha.classList.add('saindo');
      setTimeout(function () {
        var lista = linha.parentNode;
        linha.remove();
        aplicarFiltro();
        if (lista && lista.querySelector && !lista.querySelector('[data-adm-pessoa], [data-adm-linha]')) {
          var vz = lista.querySelector('[data-adm-vazio]');
          if (vz) vz.hidden = false;
        }
        if (lista && lista.closest) {
          var sai = lista.closest('[data-adm-sai]');
          var vazio = sai && sai.querySelector('[data-adm-vazio]');
          if (vazio && !sai.querySelector('[data-adm-pessoa], [data-adm-linha]')) vazio.hidden = false;
        }
      }, 220);
    }

    // Resultado de qualquer ação: troca/tira a linha, contagens, toast e aviso
    function aplicarResposta(d, linha, form) {
      if (form && form.hasAttribute('data-adm-novo')) {
        var lista = document.querySelector('[data-adm-lista]');
        if (lista && d.html) {
          lista.insertAdjacentHTML('afterbegin', d.html.trim());
          var nova = lista.firstElementChild;
          if (nova) nova.classList.add('trocou');
        }
        form.reset();
        fecharModal(form.closest('.modal'));
      } else if (linha) {
        if (linha.closest('[data-adm-sai]') || !d.html) tirarLinha(linha);
        else trocarLinha(linha, d.html);
      }
      atualizarContagens(d.resumo);
      aplicarFiltro();
      if (d.msg) toast(d.msg);
      if (d.aviso) setTimeout(function () { avisar(d.aviso, d.link); }, 250);
    }
    window.__admAplicar = aplicarResposta;

    // O admin não tem o sino (a central de notificações não liga para ele): o painel abre a sua
    // própria conexão de tempo real só para os eventos do admin (reconecta sozinha)
    if (window.EventSource && !document.querySelector('[data-abrir-notif]')) {
      try {
        var esAdm = new EventSource('/notificacoes/stream');
        ['adm-cadastro'].forEach(function (nome) {
          esAdm.addEventListener(nome, function (ev) {
            var dd = null; try { dd = JSON.parse(ev.data); } catch (x) {}
            document.dispatchEvent(new CustomEvent('sse:' + nome, { detail: dd }));
          });
        });
        window.addEventListener('pagehide', function () { try { esAdm.close(); } catch (x) {} });
      } catch (x) { /* sem tempo real: os números atualizam na próxima tela */ }
    }

    // Cadastro novo chegando ao vivo (SSE): contadores sobem e a pessoa entra no topo da lista
    // de Aprovações/Usuários, já com os botões funcionando (token desta sessão nos formulários)
    document.addEventListener('sse:adm-cadastro', function (e) {
      var d = e.detail || {};
      atualizarContagens(d.resumo);
      var lista = document.querySelector('[data-adm-lista]');
      var naTela = lista && (lista.closest('[data-adm-sai]') || lista.closest('[data-adm-usuarios]'));
      if (naTela && d.html && !lista.querySelector('[data-adm-pessoa="' + d.id_usuario + '"]')) {
        lista.insertAdjacentHTML('afterbegin', d.html.trim());
        var nova = lista.firstElementChild;
        if (nova) {
          nova.querySelectorAll('input[name="_csrf"]').forEach(function (i) { i.value = csrf(); });
          nova.classList.add('trocou');
        }
        var vz = naTela.querySelector('[data-adm-vazio]');
        if (vz) vz.hidden = true;
        aplicarFiltro();
      }
      if (d.nome) toast('Novo cadastro: ' + d.nome);
    });

    // Número de cadastros pendentes no ícone de Aprovações (barra de baixo e menu lateral)
    document.addEventListener('adm:resumo', function (e) {
      var n = e.detail && e.detail.pendentes;
      if (n == null) return;
      [['.barra-inferior a[href="/admin/aprovacoes"]', 'bi-badge'], ['.side-nav a[href="/admin/aprovacoes"]', 'nav-badge']].forEach(function (par) {
        var a = document.querySelector(par[0]);
        if (!a) return;
        var b = a.querySelector('[data-adm-badge]');
        if (!n) { if (b) b.remove(); return; }
        if (!b) { b = document.createElement('span'); b.className = par[1]; b.setAttribute('data-adm-badge', ''); a.appendChild(b); }
        b.textContent = n;
      });
    });

    function validar(form) {
      var campos = form.querySelectorAll('input[required], input[minlength]');
      for (var i = 0; i < campos.length; i++) {
        var c = campos[i], v = c.value.trim();
        var rot = (c.closest('label') && c.closest('label').querySelector('.ed-rot')) || null;
        var nome = rot ? rot.textContent.trim() : 'o campo';
        if (c.required && !v) { toast('Preencha ' + nome.toLowerCase()); c.focus(); return false; }
        var min = parseInt(c.getAttribute('minlength'), 10);
        if (min && v.length < min) { toast(nome + ': mínimo de ' + min + ' caracteres'); c.focus(); return false; }
      }
      return true;
    }

    // Formulários do painel: o card de confirmação (se houver) roda antes e cancela o envio;
    // depois do "sim" o envio volta sem defaultPrevented e segue por fetch.
    document.addEventListener('submit', function (e) {
      var form = e.target.closest('form[data-adm-form]');
      if (!form || e.defaultPrevented) return;
      e.preventDefault();
      if (form.dataset.enviando) return;
      if (form.hasAttribute('data-adm-novo') && !validar(form)) return;
      form.dataset.enviando = '1';
      var botoes = form.querySelectorAll('button[type="submit"]');
      botoes.forEach(function (b) { b.classList.add('enviando'); });
      postar(form.action, new URLSearchParams(new FormData(form)))
        .then(function (d) {
          if (!d || !d.ok) { toast((d && d.erro) || 'Não foi possível concluir.'); return; }
          aplicarResposta(d, form.closest('[data-adm-pessoa], [data-adm-linha]'), form);
        })
        .catch(function () { toast('Sem conexão. Tente de novo.'); })
        .finally(function () { delete form.dataset.enviando; botoes.forEach(function (b) { b.classList.remove('enviando'); }); });
    });

    /* --- Digitação nos formulários do admin ---
       Enter pula para o próximo campo (no último da folha "Novo usuário", cria); o login se ajeita
       enquanto digita (minúsculo, sem espaço nem acento) e, na folha, já sai sugerido do nome;
       "Gerar" cria uma senha provisória fácil de ditar; a folha sobe junto com o teclado. */
    function normalizarLogin(v) {
      return semAcento(v).replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').replace(/\.{2,}/g, '.').slice(0, 80);
    }
    function loginDoNome(nome) {
      var p = semAcento(nome).trim().split(/\s+/).filter(function (x) { return x && !/^(da|de|do|das|dos|e)$/.test(x); });
      if (!p.length) return '';
      return normalizarLogin(p.length > 1 ? p[0] + '.' + p[p.length - 1] : p[0]);
    }
    document.addEventListener('input', function (e) {
      var t = e.target;
      if (t.matches && t.matches('[data-adm-login]')) {
        var limpo = normalizarLogin(t.value);
        if (limpo !== t.value) {
          var antes = normalizarLogin(t.value.slice(0, t.selectionStart || 0)).length;
          t.value = limpo;
          try { t.setSelectionRange(antes, antes); } catch (x) {}
        }
        t.dataset.mexido = t.value ? '1' : '';
        return;
      }
      if (t.matches && t.matches('[data-adm-nome]')) {
        var login = t.form && t.form.querySelector('[data-adm-login]');
        if (login && !login.dataset.mexido) login.value = loginDoNome(t.value);
      }
    });
    function senhaFacil() {
      var c = 'bcdfgjklmnprstvz', v = 'aeiou', s = '';
      for (var i = 0; i < 3; i++) s += c[Math.floor(Math.random() * c.length)] + v[Math.floor(Math.random() * v.length)];
      return s + String(Math.floor(10 + Math.random() * 90));
    }
    document.addEventListener('click', function (e) {
      var g = e.target.closest('[data-adm-gerar-senha]');
      if (g) {
        e.preventDefault();
        var campo = g.closest('label') && g.closest('label').querySelector('input');
        if (campo) { campo.value = senhaFacil(); campo.dispatchEvent(new Event('input', { bubbles: true })); campo.focus(); }
        return;
      }
      // Abriu a folha "Novo usuário": o teclado já vem no nome (foco dentro do toque, para o iPhone abrir)
      var abre = e.target.closest('[data-abrir-modal="admNovoUsuario"]');
      if (abre) {
        var nome = document.querySelector('#admNovoUsuario [data-adm-nome]');
        if (nome) try { nome.focus({ preventScroll: true }); } catch (x) { nome.focus(); }
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      var t = e.target;
      if (!t.matches || !t.matches('input') || /^(search|checkbox|radio|submit|button)$/.test(t.type)) return;
      var form = t.closest('[data-adm-novo], [data-adm-av-form], [data-adm-ed] form, [data-adm-cp] form');
      if (!form) return;
      var campos = Array.prototype.filter.call(form.querySelectorAll('input[type="text"], input[type="date"], textarea'), function (c) {
        return !c.disabled && c.offsetParent !== null;
      });
      var prox = campos[campos.indexOf(t) + 1];
      if (prox) { e.preventDefault(); prox.focus(); return; }
      if (form.hasAttribute('data-adm-novo')) return; // último campo da folha: Enter cria o usuário
      e.preventDefault(); t.blur();
    });
    // Teclado do celular: a folha aberta sobe junto e o campo em foco fica à vista
    if (window.visualViewport) {
      var ajustarFolha = function () {
        var m = document.querySelector('#admNovoUsuario:not([hidden])');
        if (!m) return;
        var card = m.querySelector('.modal-card'), vv = window.visualViewport;
        var dif = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
        card.style.transform = dif > 40 ? 'translateY(-' + Math.round(dif) + 'px)' : '';
        card.style.maxHeight = dif > 40 ? Math.max(240, Math.round(vv.height - 24)) + 'px' : '';
        var foco = document.activeElement;
        if (dif > 40 && foco && card.contains(foco)) { var lab = foco.closest('label') || foco; lab.scrollIntoView({ block: 'nearest' }); }
      };
      window.visualViewport.addEventListener('resize', ajustarFolha);
      window.visualViewport.addEventListener('scroll', ajustarFolha);
      document.addEventListener('focusin', function (e) { if (e.target.closest && e.target.closest('#admNovoUsuario')) setTimeout(ajustarFolha, 80); });
    }

    /* --- Revelar: a busca filtra os pares na hora (pelo nome ou @ do anjo e do protegido) --- */
    var paresEl = document.querySelector('[data-adm-pares]');
    var paresBusca = document.querySelector('[data-pares-busca]');
    if (paresEl && paresBusca) (function () {
      var xB = document.querySelector('[data-pares-busca-x]'), vazio = document.querySelector('[data-pares-vazio]');
      var linhas = [].slice.call(paresEl.querySelectorAll('.adm-par'));
      function filtrar() {
        var t = semAcento(paresBusca.value.trim()).replace(/^@/, ''), n = 0;
        linhas.forEach(function (l) {
          var ok = !t || semAcento(l.getAttribute('data-busca')).indexOf(t) >= 0;
          l.hidden = !ok; if (ok) n++;
        });
        if (vazio) vazio.hidden = n > 0;
        if (xB) xB.hidden = !paresBusca.value;
      }
      paresBusca.addEventListener('input', filtrar);
      paresBusca.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); paresBusca.blur(); } });
      if (xB) xB.addEventListener('click', function () { paresBusca.value = ''; filtrar(); paresBusca.focus(); });
    })();

    /* --- Revelar: tocar numa pessoa destaca as duas linhas dela (quem é o anjo dela e de quem ela é
       anjo) e apaga as outras; tocar de novo, ou fora das pessoas, desfaz --- */
    if (paresEl) (function () {
      var atual = null, linhas = [].slice.call(paresEl.querySelectorAll('.adm-par'));
      function destacar(quem) {
        atual = quem;
        paresEl.classList.toggle('destacando', !!quem);
        linhas.forEach(function (l) {
          var ps = l.querySelectorAll('.adm-par-p'), tem = false;
          ps.forEach(function (p) {
            var eu = !!quem && p.getAttribute('data-pessoa') === quem;
            p.classList.toggle('sel', eu); p.setAttribute('aria-pressed', eu ? 'true' : 'false');
            if (eu) tem = true;
          });
          l.classList.toggle('destaque', tem);
        });
      }
      document.addEventListener('click', function (e) {
        var p = e.target.closest('.adm-par-p');
        if (p && paresEl.contains(p)) { var quem = p.getAttribute('data-pessoa'); destacar(quem === atual ? null : quem); return; }
        if (atual && !e.target.closest('.adm-busca')) destacar(null);
      });
    })();

    /* --- Logs: busca (com pausa curta), filtro por ação e "carregar mais" ao chegar no fim --- */
    var logs = document.querySelector('[data-adm-logs]');
    if (logs) (function () {
      var lista = logs.querySelector('[data-logs-lista]'), mais = logs.querySelector('[data-logs-mais]');
      var busca = logs.querySelector('[data-logs-busca]'), xB = logs.querySelector('[data-logs-busca-x]');
      var totalEl = logs.querySelector('[data-logs-total]');
      var chip = logs.querySelector('[data-logs-acao].ativo');
      var est = { acao: chip ? chip.getAttribute('data-logs-acao') : '', q: busca ? busca.value.trim() : '', pagina: 1 };
      var seq = 0, carregando = false, timer = null;
      function carregar(maisUm) {
        var meu = ++seq;
        carregando = true;
        if (maisUm) mais.classList.add('carregando'); else lista.classList.add('trocando');
        var p = new URLSearchParams({ acao: est.acao, q: est.q, pagina: String(est.pagina) });
        fetch('/admin/logs?' + p.toString(), { headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json' } })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (meu !== seq || !d || !d.ok) return;
            if (maisUm) {
              // A leva nova começa com o título do dia; se o dia continua o último da lista, o título sai
              var dias = lista.querySelectorAll('.adm-log-dia'), ultDia = dias.length ? dias[dias.length - 1].getAttribute('data-dia') : null;
              var nAntes = lista.children.length;
              lista.insertAdjacentHTML('beforeend', d.html);
              var primeiro = lista.children[nAntes];
              if (primeiro && primeiro.classList.contains('adm-log-dia') && primeiro.getAttribute('data-dia') === ultDia) primeiro.remove();
            } else { lista.innerHTML = d.html; }
            mais.hidden = !d.proxima;
            var filtrando = !!(est.acao || est.q);
            if (totalEl) totalEl.textContent = d.total + (d.total === 1 ? ' registro' : ' registros') + (filtrando ? (d.total === 1 ? ' encontrado' : ' encontrados') : '');
          })
          .catch(function () { toast('Sem conexão. Tente de novo.'); })
          .finally(function () { if (meu === seq) { carregando = false; mais.classList.remove('carregando'); lista.classList.remove('trocando'); } });
        var u = new URLSearchParams();
        if (est.acao) u.set('acao', est.acao);
        if (est.q) u.set('q', est.q);
        history.replaceState(history.state, '', '/admin/logs' + (u.toString() ? '?' + u : ''));
      }
      logs.addEventListener('click', function (e) {
        var c = e.target.closest('[data-logs-acao]');
        if (c && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          est.acao = c.getAttribute('data-logs-acao'); est.pagina = 1;
          logs.querySelectorAll('[data-logs-acao]').forEach(function (x) { x.classList.toggle('ativo', x === c); });
          c.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
          carregar(false);
          return;
        }
        if (e.target.closest('[data-logs-mais]')) {
          e.preventDefault();
          if (carregando) return;
          est.pagina++; carregar(true);
        }
      });
      if (busca) {
        busca.addEventListener('input', function () {
          if (xB) xB.hidden = !busca.value;
          clearTimeout(timer);
          timer = setTimeout(function () { est.q = busca.value.trim(); est.pagina = 1; carregar(false); }, 260);
        });
        busca.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); busca.blur(); } });
        if (xB) xB.addEventListener('click', function () { busca.value = ''; busca.dispatchEvent(new Event('input')); busca.focus(); });
      }
      // Chegou perto do fim: carrega a próxima leva sozinho (como o feed)
      if ('IntersectionObserver' in window && mais) {
        new IntersectionObserver(function (ent) {
          if (ent[0].isIntersecting && !mais.hidden && !carregando) { est.pagina++; carregar(true); }
        }, { rootMargin: '300px 0px' }).observe(mais);
      }
    })();

    /* --- Folha de ações de uma pessoa (⋯), como o menu de opções do Instagram --- */
    var IC = {
      editar: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
      senha: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
      aprovar: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/>',
      inativar: '<circle cx="12" cy="12" r="10"/><line x1="4.9" y1="4.9" x2="19.1" y2="19.1"/>',
      ativar: '<polyline points="20 6 9 17 4 12"/>',
      excluir: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
      publicar: '<path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
      desativar: '<path d="M17.9 17.9A10 10 0 0 1 12 20c-7 0-11-8-11-8a18.4 18.4 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2"/><line x1="1" y1="1" x2="23" y2="23"/>',
    };
    function op(acao, titulo, sub, perigo, href) {
      var ic = '<span class="comp-mais-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + IC[acao] + '</svg></span>';
      var txt = '<span class="comp-mais-txt"><strong>' + esc(titulo) + '</strong><small>' + esc(sub) + '</small></span>';
      var cls = 'comp-mais-op' + (perigo ? ' adm-op-perigo' : '');
      return href ? '<a class="' + cls + '" href="' + href + '">' + ic + txt + '</a>'
        : '<button type="button" class="' + cls + '" data-adm-op="' + acao + '">' + ic + txt + '</button>';
    }
    // Folha de opções genérica: cabeçalho (quem/o quê) + linhas com ícone; cb recebe a ação escolhida
    var folha = null, aoEscolher = null;
    function abrirOpcoes(quemHtml, opsHtml, cb) {
      if (!folha) {
        folha = document.createElement('div');
        folha.className = 'modal sheet-share'; folha.hidden = true; folha.setAttribute('aria-hidden', 'true');
        folha.innerHTML = '<div class="modal-card share-card comp-mais-card adm-folha">'
          + '<div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span><span class="sheet-titulo">Opções</span>'
          + '<button type="button" class="sheet-x" data-fechar-modal aria-label="Fechar">&times;</button></div>'
          + '<div class="adm-op-quem"></div><div class="comp-mais-lista"></div></div>';
        document.body.appendChild(folha);
        folha.addEventListener('click', function (e) {
          var b = e.target.closest('[data-adm-op]');
          if (b) { fecharModal(folha); if (aoEscolher) aoEscolher(b.getAttribute('data-adm-op')); }
        });
      }
      aoEscolher = cb;
      var quem = folha.querySelector('.adm-op-quem');
      quem.innerHTML = quemHtml || '';
      quem.hidden = !quemHtml;
      folha.querySelector('.comp-mais-lista').innerHTML = opsHtml;
      abrirModal(folha);
    }
    function abrirFolha(linha) {
      var id = linha.getAttribute('data-adm-pessoa'), sit = linha.getAttribute('data-sit');
      var eu = linha.hasAttribute('data-eu'), inativo = linha.hasAttribute('data-inativo');
      var av = linha.querySelector('.adm-av'), sub = linha.querySelector('.adm-pessoa-txt small');
      var quemHtml = '<span class="adm-av">' + (av ? av.innerHTML : '') + '</span><div><strong>'
        + esc(linha.getAttribute('data-nome')) + '</strong><small>' + esc(sub ? sub.textContent.trim() : '') + '</small></div>';
      var h = op('editar', 'Editar dados', 'Nome, login e tipo de acesso', false, '/admin/usuarios/' + id + '/editar');
      if (!eu) {
        if (sit === 'recusado') h += op('aprovar', 'Aprovar mesmo assim', 'O cadastro tinha sido recusado');
        if (sit === 'ativo') h += op('senha', 'Redefinir senha', 'Gera uma senha provisória para você passar');
        if (sit !== 'pendente') h += inativo ? op('ativar', 'Reativar acesso', 'A pessoa volta a conseguir entrar') : op('inativar', 'Inativar acesso', 'Desconecta e bloqueia a entrada');
        h += op('excluir', 'Excluir conta', 'Apaga a pessoa e tudo o que ela postou', true);
      }
      abrirOpcoes(quemHtml, h, function (acao) { executar(acao, linha); });
    }

    // Avisos: ⋯ de cada aviso (editar, desativar/publicar de novo, excluir) sem recarregar
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-adm-aviso-mais]');
      if (!b) return;
      var item = b.closest('[data-adm-linha]');
      if (!item) return;
      var id = item.getAttribute('data-adm-linha'), titulo = item.getAttribute('data-titulo'), ativo = item.hasAttribute('data-ativo');
      var ic = item.querySelector('.adm-aviso-ic'), sub = item.querySelector('.adm-pessoa-txt small');
      var quemHtml = '<span class="adm-av adm-aviso-ic ' + (ic ? ic.className.replace(/adm-av|adm-aviso-ic/g, '') : '') + '">' + esc(item.getAttribute('data-emoji')) + '</span><div><strong>'
        + esc(titulo) + '</strong><small>' + esc(sub ? sub.textContent.trim() : '') + '</small></div>';
      var h = op('editar', 'Editar aviso', 'Texto, cores, link e validade', false, '/admin/avisos?editar=' + id)
        + (ativo ? op('desativar', 'Desativar', 'Some da tela de todo mundo') : op('publicar', 'Publicar de novo', 'Volta a aparecer para todos'))
        + op('excluir', 'Excluir aviso', 'Apaga o aviso de vez', true);
      abrirOpcoes(quemHtml, h, function (acao) {
        var confirmar = window.__confirmar || function () { return Promise.resolve(true); };
        var passo = acao === 'excluir' ? confirmar('Excluir o aviso "' + titulo + '"?', { sub: 'Some da tela de todo mundo e da lista. Não dá para desfazer.', ok: 'Excluir' }) : Promise.resolve(true);
        passo.then(function (sim) {
          if (!sim) return;
          item.classList.add('enviando');
          postar('/admin/avisos/' + id + '/' + (acao === 'excluir' ? 'excluir' : 'alternar')).then(function (d) {
            if (!d || !d.ok) { toast((d && d.erro) || 'Não foi possível concluir.'); return; }
            if (acao === 'excluir') d.html = '';
            aplicarResposta(d, item);
          }).catch(function () { toast('Sem conexão. Tente de novo.'); })
            .finally(function () { item.classList.remove('enviando'); });
        });
      });
    });
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-adm-mais]');
      if (!b) return;
      var linha = b.closest('[data-adm-pessoa]');
      if (linha) abrirFolha(linha);
    });

    // Tela "Editar usuário": as mesmas ações, mas o resultado fica nesta tela
    function naEdicao(acao, d, tela) {
      if (d.msg) toast(d.msg);
      if (acao === 'excluir') { setTimeout(function () { location.href = '/admin/usuarios'; }, 700); return; }
      if (acao === 'inativar' || acao === 'ativar') {
        var inativo = acao === 'inativar';
        tela.toggleAttribute('data-inativo', inativo);
        var bi = tela.querySelector('[data-adm-ed-op="inativar"]'), ba = tela.querySelector('[data-adm-ed-op="ativar"]');
        if (bi) bi.hidden = inativo;
        if (ba) ba.hidden = !inativo;
        var sit = tela.querySelector('[data-adm-ed-sit]');
        if (sit) sit.textContent = inativo ? 'Inativo' : 'Ativo';
      }
      if (d.aviso) setTimeout(function () { avisar(d.aviso, d.link); }, 250);
    }
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-adm-ed-op]');
      if (!b) return;
      var tela = b.closest('[data-adm-ed]');
      if (tela) executar(b.getAttribute('data-adm-ed-op'), tela);
    });
    // Salvou nome/login: o topo da tela acompanha
    // Campanha salva: nome e descrição do topo acompanham
    var formCp = document.querySelector('[data-adm-cp] form[data-fluido]');
    if (formCp) formCp.addEventListener('fluido:salvo', function (e) {
      var d = e.detail || {}, tela = formCp.closest('[data-adm-cp]');
      var n = tela.querySelector('[data-adm-cp-nome]'), ds = tela.querySelector('[data-adm-cp-desc]');
      if (n && d.nome) n.textContent = d.nome;
      if (ds && d.descricao != null) { ds.textContent = d.descricao; ds.hidden = !d.descricao; }
    });
    var formEd = document.querySelector('[data-adm-ed] form[data-fluido]');
    if (formEd) formEd.addEventListener('fluido:salvo', function (e) {
      var tela = formEd.closest('[data-adm-ed]');
      var d = e.detail || {};
      if (!tela) return;
      var n = tela.querySelector('[data-adm-ed-nome]'), l = tela.querySelector('[data-adm-ed-login]');
      if (n && d.nome) { n.textContent = d.nome; tela.setAttribute('data-nome', d.nome); }
      if (l && d.usuario) l.textContent = '@' + d.usuario;
      if (d.aviso) setTimeout(function () { avisar(d.aviso); }, 250);
    });

    function executar(acao, linha) {
      if (!linha) return;
      var id = linha.getAttribute('data-adm-pessoa'), nome = linha.getAttribute('data-nome');
      var confirmar = window.__confirmar || function () { return Promise.resolve(true); };
      var passo;
      if (acao === 'senha') passo = confirmar('Redefinir a senha de ' + nome + '?', { sub: 'A senha atual deixa de valer na hora. O app cria uma senha provisória curta para você passar.', ok: 'Redefinir', perigo: false });
      else if (acao === 'inativar') passo = confirmar('Inativar ' + nome + '?', { sub: 'A pessoa é desconectada na hora e não consegue mais entrar. Dá para reativar depois.', ok: 'Inativar' });
      else if (acao === 'excluir') passo = confirmar('Excluir ' + nome + ' para sempre?', { sub: 'Apaga posts, fotos, mensagens e todos os dados da pessoa. Não dá para desfazer.', ok: 'Excluir' });
      else passo = Promise.resolve(true);
      passo.then(function (sim) {
        if (!sim) return;
        var url = {
          aprovar: '/admin/aprovacoes/' + id + '/aprovar',
          senha: '/admin/usuarios/' + id + '/resetar-senha',
          inativar: '/admin/usuarios/' + id + '/inativar',
          ativar: '/admin/usuarios/' + id + '/ativar',
          excluir: '/admin/usuarios/' + id + '/excluir',
        }[acao];
        if (!url) return;
        linha.classList.add('enviando');
        postar(url).then(function (d) {
          if (!d || !d.ok) { toast((d && d.erro) || 'Não foi possível concluir.'); return; }
          if (acao === 'excluir') d.html = '';
          if (linha.hasAttribute('data-adm-ed')) naEdicao(acao, d, linha);
          else aplicarResposta(d, linha);
          if (acao === 'senha' && d.senha) mostrarSenha(d.nome || nome, d.senha);
        }).catch(function () { toast('Sem conexão. Tente de novo.'); })
          .finally(function () { linha.classList.remove('enviando'); });
      });
    }
  })();


  /* ---------- Entrar / Criar conta / Criar senha: digitar sem estranhar ----------
     Olho para ver a senha (sem perder o cursor), aviso de Caps Lock, Enter vai para o próximo
     campo vazio (ou envia), login ajeitado enquanto digita (no cadastro, sugerido do nome e
     conferido na hora), regras da senha marcando ao vivo, teclado do celular que não abre
     sozinho e envio sem recarregar: o erro aparece no cartão e o cadastro vira "enviado". */
  (function () {
    var tela = document.querySelector('.auth-tela');
    var form = tela && tela.querySelector('form[data-auth-form]');
    if (!form) return;
    var tipo = form.getAttribute('data-auth-form');
    function semAc(v) { return String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
    function loginLimpo(v) { return semAc(v).replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').replace(/\.{2,}/g, '.').slice(0, 80); }
    function loginDoNome(n) {
      var p = semAc(n).trim().split(/\s+/).filter(function (x) { return x && !/^(da|de|do|das|dos|e)$/.test(x); });
      return p.length ? loginLimpo(p.length > 1 ? p[0] + '.' + p[p.length - 1] : p[0]) : '';
    }
    // Troca o valor mantendo o cursor no lugar certo (o texto antes dele passa pela mesma limpeza)
    function ajeitar(inp, fn) {
      var v = fn(inp.value);
      if (v === inp.value) return;
      var pos = fn(inp.value.slice(0, inp.selectionStart || 0)).length;
      inp.value = v;
      try { inp.setSelectionRange(pos, pos); } catch (x) {}
    }
    function dica(el, estado, txt) {
      if (!el) return;
      el.classList.toggle('ok', estado === 'ok');
      el.classList.toggle('ruim', estado === 'ruim');
      if (txt != null) el.querySelector('.auth-dica-txt').textContent = txt;
    }
    function campos() {
      return Array.prototype.filter.call(form.querySelectorAll('input:not([type="hidden"])'), function (c) { return c.offsetParent !== null; });
    }

    // Olho: mostra/esconde a senha; o toque não tira o foco do campo nem move o cursor
    form.addEventListener('mousedown', function (e) { if (e.target.closest('[data-auth-olho]')) e.preventDefault(); });
    form.addEventListener('click', function (e) {
      var b = e.target.closest('[data-auth-olho]');
      if (!b) return;
      e.preventDefault();
      var inp = b.parentNode.querySelector('input');
      if (!inp) return;
      var ini = inp.selectionStart, fim = inp.selectionEnd, ver = inp.type === 'password';
      inp.type = ver ? 'text' : 'password';
      b.classList.toggle('vendo', ver);
      b.setAttribute('aria-label', ver ? 'Esconder senha' : 'Mostrar senha');
      inp.focus();
      try { if (ini != null) inp.setSelectionRange(ini, fim); } catch (x) {}
    });

    // Caps Lock ligado no campo de senha
    function caps(e) {
      var t = e.target;
      if (!t.matches || !t.matches('[data-auth-senha]') || !e.getModifierState) return;
      var a = t.closest('.campo').querySelector('[data-auth-caps]');
      if (a) a.hidden = !e.getModifierState('CapsLock');
    }
    form.addEventListener('keydown', caps);
    form.addEventListener('keyup', caps);
    form.addEventListener('focusout', function (e) {
      var c = e.target.closest && e.target.closest('.campo');
      var a = c && c.querySelector('[data-auth-caps]');
      if (a) a.hidden = true;
    });

    // Cadastro: login conferido na hora (livre / em uso)
    var nomeIn = form.querySelector('[data-auth-nome]'), loginNovo = form.querySelector('[data-auth-login-novo]');
    var livre = form.querySelector('[data-auth-livre]');
    var livreTxt = livre ? livre.querySelector('.auth-dica-txt').textContent : '';
    var livreTimer = null, livreSeq = 0, livreOk = null;
    function conferirLogin() {
      if (!loginNovo || !livre) return;
      var v = loginNovo.value;
      clearTimeout(livreTimer);
      livreSeq++;
      livreOk = null;
      if (!v) { dica(livre, '', livreTxt); return; }
      if (v.length < 3) { dica(livre, '', 'Mínimo de 3 caracteres'); return; }
      dica(livre, '', 'Conferindo @' + v + '…');
      var meu = livreSeq;
      livreTimer = setTimeout(function () {
        fetch('/registrar/usuario-livre?u=' + encodeURIComponent(v), { headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json' } })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (meu !== livreSeq) return;
            livreOk = !!(d.valido && d.livre);
            if (!d.valido) dica(livre, 'ruim', 'Use só letras, números, ponto, hífen ou _');
            else if (d.livre) dica(livre, 'ok', '@' + v + ' está livre');
            else dica(livre, 'ruim', '@' + v + ' já está em uso. Tente outro');
          })
          .catch(function () { if (meu === livreSeq) dica(livre, '', livreTxt); });
      }, 350);
    }

    // Senha: regra do tamanho e "as senhas conferem" marcando enquanto digita
    var s1 = form.querySelector('input[name="senha"]'), s2 = form.querySelector('input[name="confirmarSenha"]');
    var regra = form.querySelector('[data-auth-regra]'), confere = form.querySelector('[data-auth-confere]');
    function regras() {
      if (regra && s1) dica(regra, s1.value.length >= 6 ? 'ok' : '');
      if (confere && s1 && s2) {
        confere.hidden = !s2.value;
        if (s2.value) dica(confere, s2.value === s1.value ? 'ok' : 'ruim', s2.value === s1.value ? 'As senhas conferem' : 'As senhas ainda não conferem');
      }
    }

    form.addEventListener('input', function (e) {
      var t = e.target;
      t.classList.remove('invalido');
      if (t.matches('[data-auth-login]')) ajeitar(t, function (v) { return v.toLowerCase().replace(/\s+/g, ''); });
      if (t === loginNovo) { ajeitar(t, loginLimpo); t.dataset.mexido = t.value ? '1' : ''; conferirLogin(); }
      if (t === nomeIn && loginNovo && !loginNovo.dataset.mexido) {
        var sug = loginDoNome(t.value);
        if (sug !== loginNovo.value) { loginNovo.value = sug; loginNovo.classList.remove('invalido'); conferirLogin(); }
      }
      if (t.matches('[data-auth-senha]')) regras();
    });

    // Enter: vai para o próximo campo ainda vazio; se não houver, envia
    form.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing) return;
      var t = e.target;
      if (!t.matches || !t.matches('input')) return;
      var lista = campos(), i = lista.indexOf(t);
      var prox = lista.slice(i + 1).filter(function (c) { return !c.value; })[0];
      if (prox) { e.preventDefault(); prox.focus(); }
    });

    // No computador o cursor já vem no primeiro campo vazio; no celular o teclado só abre no toque
    if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      var vazio = campos().filter(function (c) { return !c.value; })[0];
      if (vazio) try { vazio.focus({ preventScroll: true }); } catch (x) { vazio.focus(); }
    }
    // Teclado do celular abriu: o campo e o botão ficam à vista
    form.addEventListener('focusin', function (e) {
      var campo = e.target.closest && e.target.closest('.campo');
      if (!campo || !window.visualViewport) return;
      setTimeout(function () {
        if (window.innerHeight - window.visualViewport.height > 120) campo.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 320);
    });

    // Cadastro: ao escolher a filial, a bandeira da cidade aparece no lugar do alfinete do campo
    var filSel = form.querySelector('[data-filial-sel]');
    if (filSel) {
      var filImg = form.querySelector('[data-filial-bandeira]'), filPino = form.querySelector('[data-filial-ic]'), filCred = form.querySelector('[data-filial-credito]');
      var trocarBandeira = function () {
        var op = filSel.options[filSel.selectedIndex], b = op && op.getAttribute('data-bandeira');
        filImg.hidden = !b; filPino.style.display = b ? 'none' : '';
        if (b) filImg.src = b;
        if (filCred) filCred.hidden = filSel.value !== 'BAIXA_GRANDE';
      };
      filSel.addEventListener('change', trocarBandeira);
      trocarBandeira();
    }

    // Setor: o ícone ao lado do campo vira o do setor escolhido
    var setSel = form.querySelector('[data-setor-sel]');
    if (setSel) {
      var trocarSetorIc = function () {
        form.querySelectorAll('[data-setor-ic]').forEach(function (ic) { ic.hidden = ic.getAttribute('data-setor-ic') !== (setSel.value || ''); });
      };
      setSel.addEventListener('change', trocarSetorIc);
      trocarSetorIc();
    }

    // Filial e setor: tocar no campo abre uma folha (como as do app) com as opções em cartões, com a
    // bandeira/ícone de cada uma; a escolha vai para o <select> de verdade (que continua validando e enviando)
    var escolhaFolha = null, escolhaSel = null;
    form.addEventListener('click', function (e) {
      var b = e.target.closest('[data-escolha-abrir]'); if (!b) return;
      var nome = b.getAttribute('data-escolha-abrir');
      var tpl = form.querySelector('[data-escolha-ops="' + nome + '"]');
      escolhaSel = form.querySelector('select[name="' + nome + '"]');
      if (!tpl || !escolhaSel) return;
      if (escolhaFolha) escolhaFolha.remove();
      escolhaFolha = document.createElement('div');
      escolhaFolha.className = 'modal sheet-share'; escolhaFolha.hidden = true; escolhaFolha.setAttribute('aria-hidden', 'true');
      escolhaFolha.innerHTML = '<div class="modal-card share-card comp-mais-card adm-folha setor-folha escolha-folha">'
        + '<div class="sheet-cab sempre"><span class="sheet-grab" aria-hidden="true"></span><span class="sheet-titulo"></span>'
        + '<button type="button" class="sheet-x" data-fechar-modal aria-label="Fechar">&times;</button></div>'
        + '<div class="setor-folha-ops"></div></div>';
      escolhaFolha.querySelector('.sheet-titulo').textContent = tpl.getAttribute('data-titulo') || '';
      escolhaFolha.querySelector('.setor-folha-ops').appendChild(tpl.content.cloneNode(true));
      escolhaFolha.querySelectorAll('[data-escolha-op]').forEach(function (o) { o.classList.toggle('atual', o.getAttribute('data-escolha-op') === escolhaSel.value); });
      escolhaFolha.addEventListener('click', function (ev) {
        var op = ev.target.closest('[data-escolha-op]'); if (!op) return;
        escolhaSel.value = op.getAttribute('data-escolha-op');
        escolhaSel.classList.remove('invalido');
        escolhaSel.dispatchEvent(new Event('change', { bubbles: true }));
        fecharModal(escolhaFolha);
      });
      document.body.appendChild(escolhaFolha);
      abrirModal(escolhaFolha);
      var atual = escolhaFolha.querySelector('.setor-op.atual');
      if (atual) atual.scrollIntoView({ block: 'nearest' });
    });
    form.querySelectorAll('[data-escolha-abrir]').forEach(function (b) {
      var s = form.querySelector('select[name="' + b.getAttribute('data-escolha-abrir') + '"]');
      if (s) s.tabIndex = -1; // o teclado chega no botão, que abre a folha
    });

    // Envio sem recarregar
    var erroBox = tela.querySelector('[data-auth-erro]');
    var btn = form.querySelector('[data-auth-enviar]');
    var rotuloBtn = btn ? btn.textContent : '';
    var enviando = false;
    function mostrarErro(msg, campo) {
      tela.querySelectorAll('.auth-form-wrap > .alerta:not([data-auth-erro])').forEach(function (a) { a.remove(); });
      if (erroBox) { erroBox.querySelector('[data-auth-erro-txt]').textContent = msg; erroBox.hidden = false; }
      form.classList.remove('treme'); void form.offsetWidth; form.classList.add('treme');
      if (navigator.vibrate) try { navigator.vibrate(30); } catch (x) {}
      var inp = campo && form.querySelector('[name="' + campo + '"]');
      if (inp) { inp.classList.add('invalido'); inp.focus(); }
    }
    function carregando(sim) {
      if (!btn) return;
      btn.classList.toggle('carregando', sim);
      btn.textContent = sim ? (btn.getAttribute('data-carregando') || rotuloBtn) : rotuloBtn;
    }
    function enviado(d) {
      var cab = tela.querySelector('[data-auth-cab]'), ok = tela.querySelector('[data-auth-ok]');
      if (!ok) { location.href = '/login'; return; }
      if (cab) cab.hidden = true;
      if (erroBox) erroBox.hidden = true;
      form.hidden = true;
      ok.querySelector('[data-auth-ok-login]').textContent = '@' + d.usuario;
      ok.querySelector('[data-auth-ok-link]').setAttribute('href', '/login?u=' + encodeURIComponent(d.usuario));
      ok.hidden = false;
      ok.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (enviando) return;
      var vazio = Array.prototype.filter.call(form.querySelectorAll('input[required], select[required]'), function (c) { return !String(c.value || '').trim(); })[0];
      if (vazio) {
        var rot = form.querySelector('label[for="' + vazio.id + '"]');
        mostrarErro('Preencha ' + (rot ? rot.textContent.trim().replace(/\s*\(.*\)$/, '').toLowerCase() : 'todos os campos') + '.', vazio.name);
        return;
      }
      if (tipo !== 'login' && s1 && s1.value.length < 6) { mostrarErro('A senha precisa ter pelo menos 6 caracteres.', 'senha'); return; }
      if (s2 && s1 && s2.value !== s1.value) { mostrarErro('As senhas não conferem.', 'confirmarSenha'); return; }
      if (tipo === 'registrar' && livreOk === false) { mostrarErro('Esse usuário não está disponível. Escolha outro.', 'usuario'); return; }
      enviando = true;
      carregando(true);
      var tok = form.querySelector('input[name="_csrf"]');
      fetch(form.action, {
        method: 'POST',
        body: new URLSearchParams(new FormData(form)),
        headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'X-CSRF-Token': tok ? tok.value : '' },
      })
        .then(function (r) {
          // Resposta que não é JSON (ex.: sessão expirada): segue pelo envio normal da página
          if ((r.headers.get('content-type') || '').indexOf('json') < 0) throw new Error('semjson');
          return r.json();
        })
        .then(function (d) {
          if (d && d.ok && d.redirect) { location.href = d.redirect; return; } // continua "carregando" até a próxima tela
          enviando = false;
          carregando(false);
          if (d && d.ok) { enviado(d); return; }
          if (tipo === 'login' && d && d.campo === 'senha' && s1) s1.value = '';
          mostrarErro((d && d.erro) || 'Não foi possível continuar. Tente de novo.', d && d.campo);
        })
        .catch(function (err) {
          if (err && err.message === 'semjson') { form.submit(); return; }
          enviando = false;
          carregando(false);
          mostrarErro('Sem conexão. Confira a internet e tente de novo.');
        });
    });
    regras();
    if (loginNovo && loginNovo.value) { loginNovo.dataset.mexido = '1'; conferirLogin(); }
  })();


  /* ---------- Sorteio das equipes da arrecadação (Equipe A x Equipe B): revelação nome a nome ----------
     O roteiro (ordem, nome, foto, equipe e quanto já doou) vem do servidor: todo mundo assiste à mesma
     revelação. Cada nome gira como roleta (com tique), para, a equipe acende com um estouro na cor dela e o
     nome voa para a coluna. Começa devagar e acelera; "Pular" mostra tudo e "Ver de novo" repete.
     Som feito na hora com Web Audio (sem arquivo), com botão de ligar/desligar no topo. */
  (function () {
    var raiz = document.querySelector('[data-sq]');
    if (!raiz) return;
    var roteiro = [];
    try { roteiro = JSON.parse(raiz.getAttribute('data-sq-roteiro') || '[]'); } catch (e) { roteiro = []; }
    if (!roteiro.length) return;
    var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function q(s) { return raiz.querySelector(s); }
    function cada(s, fn) { Array.prototype.forEach.call(raiz.querySelectorAll(s), fn); }
    var palco = q('[data-sq-palco]'), label = q('[data-sq-label]'), av = q('[data-sq-av]'), avw = q('[data-sq-avw]');
    var nomeEl = q('[data-sq-nome]'), linha = q('[data-sq-linha]'), show = q('[data-sq-show]'), acoes = q('[data-sq-acoes]');
    var pular = q('[data-sq-pular]'), fim = q('[data-sq-fim]'), conf = q('[data-sq-conf]'), barra = q('[data-sq-barra]');
    var flash = q('[data-sq-flash]'), btnSom = q('[data-sq-som]');
    var linhaInicial = linha.innerHTML;
    var chips = {}, contas = {}, times = {}, nomeTime = {};
    cada('[data-sq-pessoa]', function (li) { chips[li.getAttribute('data-sq-pessoa')] = li; });
    cada('[data-sq-conta]', function (el) { contas[el.getAttribute('data-sq-conta')] = el; });
    cada('[data-sq-time]', function (el) {
      var k = el.getAttribute('data-sq-time');
      times[k] = el; nomeTime[k] = (el.querySelector('strong') || {}).textContent || ('Equipe ' + k);
    });
    var total = roteiro.length, i = 0, n = {}, timers = [], sessao = 0;
    var eu = roteiro.filter(function (p) { return p.eu; })[0] || null;
    function cor(e) { return getComputedStyle(raiz).getPropertyValue('--sq-' + e).trim() || '#e0a92e'; }

    // ---- Som: tique da roleta, plim ao parar, acorde de cada equipe, sopro do voo, moedinha da cesta e fanfarra ----
    // O sorteio começa sozinho, antes de qualquer toque: o navegador deixa o áudio travado até a pessoa tocar
    // na tela. Enquanto estiver travado, os sons são pulados (senão tocariam todos juntos ao destravar).
    var Som = (function () {
      var ctx = null, saida = null, ligado = true, liberado = false, aoMudar = null;
      try { ligado = localStorage.getItem('sqSom') !== '0'; } catch (e) { /* sem storage: fica ligado */ }
      function pronto() {
        if (!ligado) return null;
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!ctx) {
          ctx = new AC();
          var comp = ctx.createDynamicsCompressor();
          saida = ctx.createGain(); saida.gain.value = 0.6;
          saida.connect(comp); comp.connect(ctx.destination);
          ctx.onstatechange = function () { if (aoMudar) aoMudar(); };
        }
        if (ctx.state === 'suspended') { var r = ctx.resume(); if (r && r.catch) r.catch(function () { /* travado até o toque */ }); }
        return ctx;
      }
      function solto(c) { return c.state === 'running' || liberado; }
      function nota(f, quando, dur, tipo, vol, ateF) {
        var c = pronto(); if (!c || !solto(c)) return;
        var t0 = c.currentTime + (quando || 0);
        var o = c.createOscillator(), g = c.createGain();
        o.type = tipo || 'sine';
        o.frequency.setValueAtTime(f, t0);
        if (ateF) o.frequency.exponentialRampToValueAtTime(ateF, t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(saida);
        o.start(t0); o.stop(t0 + dur + 0.05);
      }
      function sopro(dur, vol) {
        var c = pronto(); if (!c || !solto(c)) return;
        var t0 = c.currentTime;
        var buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0);
        for (var k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
        var src = c.createBufferSource(); src.buffer = buf;
        var bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
        bp.frequency.setValueAtTime(450, t0); bp.frequency.exponentialRampToValueAtTime(3000, t0 + dur);
        var g = c.createGain();
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(bp); bp.connect(g); g.connect(saida); src.start(t0); src.stop(t0 + dur + 0.02);
      }
      var DO = 523.25, MI = 659.25, SOL = 783.99, DO2 = 1046.5, RE = 587.33, FAS = 739.99, LA = 880;
      return {
        ligado: function () { return ligado; },
        alternar: function () { ligado = !ligado; try { localStorage.setItem('sqSom', ligado ? '1' : '0'); } catch (e) { /* ok */ } if (ligado) pronto(); return ligado; },
        acordar: pronto,
        // Toque ou tecla: agora o navegador deixa tocar
        liberar: function () { liberado = true; pronto(); },
        // Som ligado, mas o navegador ainda não deixou tocar (falta um toque na tela)
        travado: function () { return ligado && !!ctx && ctx.state !== 'running' && !liberado; },
        aoMudar: function (fn) { aoMudar = fn; },
        tique: function () { nota(1400 + Math.random() * 600, 0, 0.03, 'square', 0.03); },
        conta: function (ja) { nota(ja ? 988 : 660, 0, ja ? 0.45 : 0.22, 'triangle', 0.24); },
        plim: function () { nota(1318.5, 0, 0.5, 'sine', 0.18); nota(1975.5, 0.02, 0.35, 'sine', 0.06); },
        equipe: function (e) { (e === 'A' ? [DO, MI, SOL, DO2] : [RE, FAS, LA, RE * 2]).forEach(function (f, k) { nota(f, k * 0.06, 0.32, 'triangle', 0.15); }); },
        voo: function () { sopro(0.3, 0.08); },
        cesta: function () { nota(1568, 0, 0.1, 'square', 0.045); nota(2093, 0.08, 0.25, 'square', 0.045); },
        voce: function () {
          [DO, MI, SOL, DO2].forEach(function (f, k) { nota(f, k * 0.1, 0.4, 'triangle', 0.2); });
          [DO2, MI * 2, SOL * 2].forEach(function (f) { nota(f, 0.42, 1.1, 'sine', 0.07); });
        },
        fim: function () {
          [392, DO, MI, SOL].forEach(function (f, k) { nota(f, k * 0.12, 0.3, 'triangle', 0.2); });
          [DO, MI, SOL, DO2].forEach(function (f) { nota(f, 0.5, 1.4, 'triangle', 0.1); });
          for (var k = 0; k < 7; k++) nota(2000 + Math.random() * 1400, 0.6 + k * 0.12, 0.18, 'sine', 0.035);
        }
      };
    })();
    var dica = raiz.querySelector('[data-sq-som-dica]'), destravouEm = 0;
    function pintarSom() {
      var on = Som.ligado();
      if (btnSom) {
        btnSom.setAttribute('aria-pressed', on ? 'true' : 'false');
        btnSom.setAttribute('aria-label', on ? 'Som ligado' : 'Som desligado');
      }
      if (dica) dica.hidden = !Som.travado();
    }
    pintarSom();
    Som.aoMudar(pintarSom);
    // O primeiro toque (ou tecla) em qualquer lugar destrava o som
    ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(function (ev) {
      document.addEventListener(ev, function () {
        if (dica && !dica.hidden) destravouEm = Date.now();
        Som.liberar(); pintarSom();
      }, { capture: true, passive: true });
    });

    function depois(ms, fn) { var s = sessao; timers.push(setTimeout(function () { if (s === sessao) fn(); }, ms)); }
    function limpar() {
      sessao++;
      timers.forEach(clearTimeout); timers = [];
      Array.prototype.forEach.call(document.querySelectorAll('.sq-voo, .sq-part'), function (v) { v.remove(); });
    }
    function reacender(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
    function inicial(nome) { return (String(nome || '?').trim().charAt(0) || '?').toUpperCase(); }
    function pintarAv(p, comFoto) {
      av.textContent = '';
      if (p && p.f && comFoto) { var img = document.createElement('img'); img.src = p.f; img.alt = ''; av.appendChild(img); return; }
      var s = document.createElement('span'); s.textContent = p ? inicial(p.c) : '?'; av.appendChild(s);
    }
    function pill(cls, texto) { var s = document.createElement('span'); s.className = 'sq-pill ' + cls; s.textContent = texto; return s; }
    function progresso() { if (barra) barra.style.width = Math.round((i / total) * 100) + '%'; }
    function confete(ms) {
      if (!conf || reduz) return;
      conf.hidden = false;
      depois(ms, function () { conf.hidden = true; });
    }
    // Estouro de bolinhas na cor da equipe (e douradas) saindo do centro de um elemento do palco
    function estourar(el, c, qtd) {
      if (reduz || !el || !el.animate) return;
      var box = palco.getBoundingClientRect(), r = el.getBoundingClientRect();
      var cx = r.left + r.width / 2 - box.left, cy = r.top + r.height / 2 - box.top;
      for (var k = 0; k < qtd; k++) {
        (function (k) {
          var s = document.createElement('span'), tam = 5 + Math.random() * 6;
          var ang = (Math.PI * 2 * k) / qtd + Math.random() * 0.5, dist = 50 + Math.random() * 60;
          s.className = 'sq-part';
          s.style.width = s.style.height = tam + 'px';
          s.style.left = (cx - tam / 2) + 'px'; s.style.top = (cy - tam / 2) + 'px';
          s.style.background = k % 3 === 0 ? 'var(--ouro)' : c;
          palco.appendChild(s);
          var a = s.animate([
            { transform: 'translate(0, 0) scale(1)', opacity: 1 },
            { transform: 'translate(' + (Math.cos(ang) * dist) + 'px, ' + (Math.sin(ang) * dist) + 'px) scale(0.3)', opacity: 0 }
          ], { duration: 650 + Math.random() * 300, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' });
          a.onfinish = function () { s.remove(); };
        })(k);
      }
    }
    function apagarPalco() {
      palco.classList.remove('acende-A', 'acende-B', 'eu', 'girando');
      palco.style.removeProperty('--sq-cor');
    }

    function zerar() {
      limpar(); i = 0; n = {};
      Object.keys(chips).forEach(function (k) { chips[k].classList.add('espera'); chips[k].classList.remove('chegou'); });
      Object.keys(contas).forEach(function (k) { contas[k].textContent = '0'; });
      raiz.classList.remove('sq-terminou');
      fim.hidden = true; show.hidden = false; acoes.hidden = false; pular.hidden = true;
      if (conf) conf.hidden = true;
      apagarPalco(); progresso();
      label.textContent = total + ' pessoas no sorteio';
      nomeEl.className = 'sq-nome intro'; nomeEl.textContent = 'Quem cai em qual equipe?';
      linha.innerHTML = linhaInicial;
      pintarAv(null);
    }

    // Ritmo: o 1º nome gira 1,6 s; cada um a seguir um pouco menos, até uns 0,5 s
    function ritmo() { return Math.max(0.3, Math.pow(0.88, i)); }

    function comecar() {
      zerar();
      Som.acordar(); setTimeout(pintarSom, 400);
      acoes.hidden = true; pular.hidden = false;
      window.scrollTo(0, 0);
      label.textContent = 'Valendo!';
      linha.textContent = ''; linha.appendChild(pill('espera', 'Equipe ?'));
      palco.classList.add('girando');
      var seq = reduz ? [] : ['3', '2', '1'];
      (function contagem(k) {
        if (k >= seq.length) { Som.conta(true); proximo(); return; }
        nomeEl.textContent = seq[k]; nomeEl.className = 'sq-nome'; reacender(nomeEl, 'conta');
        Som.conta(false);
        depois(750, function () { contagem(k + 1); });
      })(0);
    }

    function proximo() {
      if (i >= total) { terminar(); return; }
      var p = roteiro[i], t = ritmo();
      apagarPalco();
      palco.classList.add('girando');
      label.textContent = 'Sorteando ' + (i + 1) + ' de ' + total;
      linha.textContent = ''; linha.appendChild(pill('espera', 'Equipe ?'));
      nomeEl.className = 'sq-nome';
      if (reduz) { parar(p, t); return; }
      var ate = Date.now() + Math.max(450, 1600 * t), passo = 55, ultimo = -1;
      (function girar() {
        var k = Math.floor(Math.random() * total);
        if (k === ultimo && total > 1) k = (k + 1) % total;
        ultimo = k;
        nomeEl.textContent = roteiro[k].c; reacender(nomeEl, 'rola');
        pintarAv(roteiro[k], false);
        Som.tique();
        if (Date.now() >= ate) { depois(passo, function () { parar(p, t); }); return; }
        passo = Math.min(150, passo * 1.08);
        depois(passo, girar);
      })();
    }

    function parar(p, t) {
      palco.classList.remove('girando');
      nomeEl.textContent = p.c; nomeEl.className = 'sq-nome'; reacender(nomeEl, 'batido');
      pintarAv(p, true); reacender(av, 'batido'); reacender(palco, 'batida');
      Som.plim();
      if (p.eu) { label.textContent = 'É você!'; palco.classList.add('eu'); }
      if (p.d) { depois(160, function () { linha.appendChild(pill('doou', '🧺 já doou ' + p.d)); Som.cesta(); }); }
      depois(reduz ? 0 : (p.d ? 620 : 420) * Math.max(t, 0.55), function () {
        var c = cor(p.e);
        palco.style.setProperty('--sq-cor', c);
        palco.classList.add('acende-' + p.e);
        var espera = linha.querySelector('.sq-pill.espera');
        var time = pill(p.e, nomeTime[p.e]);
        if (espera) linha.replaceChild(time, espera); else linha.insertBefore(time, linha.firstChild);
        if (flash) reacender(flash, 'vai');
        estourar(avw, c, p.eu ? 22 : 14);
        Som.equipe(p.e);
        if (p.eu) { confete(2800); depois(250, Som.voce); }
        depois(p.eu ? 2100 : (reduz ? 300 : (p.d ? 900 : 700) * Math.max(t, 0.5)), function () {
          voar(p, t);
          i++; progresso();
          depois(reduz ? 0 : 160 * t, proximo);
        });
      });
    }

    function chegar(chip, p) {
      chip.classList.remove('espera'); reacender(chip, 'chegou');
      n[p.e] = (n[p.e] || 0) + 1;
      if (contas[p.e]) { contas[p.e].textContent = n[p.e]; reacender(contas[p.e], 'bump'); }
      if (times[p.e]) reacender(times[p.e], 'pulsa');
    }

    // O nome sai do palco e pousa no lugar dele na coluna da equipe (a lista desce junto para ficar à vista)
    function voar(p, t) {
      var chip = chips[p.id];
      if (!chip) return;
      var nav = document.querySelector('.barra-inferior'), topoNav = nav && nav.offsetParent ? nav.getBoundingClientRect().top : window.innerHeight;
      var limite = Math.min(window.innerHeight, topoNav) - 70; // acima da barra e do enfeite do tema
      var r = chip.getBoundingClientRect();
      if (r.bottom > limite) { window.scrollBy(0, r.bottom - limite + 8); r = chip.getBoundingClientRect(); }
      if (reduz || !chip.animate) { chegar(chip, p); return; }
      Som.voo();
      var de = nomeEl.getBoundingClientRect(), s = sessao;
      var voo = chip.cloneNode(true);
      voo.classList.remove('espera', 'chegou'); voo.classList.add('sq-voo');
      voo.removeAttribute('data-sq-pessoa');
      voo.style.setProperty('--sq-c', getComputedStyle(chip).getPropertyValue('--sq-c'));
      voo.style.left = r.left + 'px'; voo.style.top = r.top + 'px'; voo.style.width = r.width + 'px';
      document.body.appendChild(voo);
      var dx = (de.left + de.width / 2) - (r.left + r.width / 2), dy = (de.top + de.height / 2) - (r.top + r.height / 2);
      var a = voo.animate([
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(1.3) rotate(-4deg)', opacity: 0 },
        { transform: 'translate(' + (dx * 0.45) + 'px,' + (dy * 0.45 - 26) + 'px) scale(1.15) rotate(3deg)', opacity: 1, offset: 0.4 },
        { transform: 'translate(0, 0) scale(1) rotate(0)', opacity: 1 }
      ], { duration: Math.max(360, 660 * t), easing: 'cubic-bezier(0.45, 0, 0.25, 1)' });
      a.onfinish = function () { voo.remove(); if (s === sessao) chegar(chip, p); };
    }

    function terminar() {
      limpar();
      Som.acordar();
      i = total; progresso();
      Object.keys(chips).forEach(function (k) { chips[k].classList.remove('espera'); });
      Object.keys(contas).forEach(function (k) { contas[k].textContent = raiz.querySelectorAll('.sq-col-' + k + ' [data-sq-pessoa]').length; });
      apagarPalco();
      if (eu) { palco.style.setProperty('--sq-cor', cor(eu.e)); palco.classList.add('acende-' + eu.e); }
      show.hidden = true; pular.hidden = true; acoes.hidden = true;
      label.textContent = 'Sorteio feito';
      fim.hidden = false; reacender(fim, 'sq-fim');
      raiz.classList.add('sq-terminou');
      window.scrollTo(0, 0);
      confete(5000);
      Som.fim();
      var selo = fim.querySelector('.sq-selo'), c = eu ? cor(eu.e) : 'var(--ouro)';
      depois(250, function () { estourar(selo || label, c, 24); });
      depois(900, function () { estourar(selo || label, c, 18); });
    }

    zerar();
    raiz.addEventListener('click', function (e) {
      if (e.target.closest('[data-sq-som-dica]')) return; // o toque já destravou o som
      if (e.target.closest('[data-sq-som]')) {
        if (Date.now() - destravouEm < 1500) return; // tocou no som para ouvir, não para desligar
        Som.alternar(); pintarSom(); return;
      }
      if (e.target.closest('[data-sq-comecar]') || e.target.closest('[data-sq-denovo]')) comecar();
      else if (e.target.closest('[data-sq-pular]') || e.target.closest('[data-sq-ver]')) terminar();
    });

    // Entrou, começou: o sorteio roda sozinho (se a aba abriu em segundo plano, espera ela aparecer)
    function autoIniciar() { acoes.hidden = true; pular.hidden = false; depois(700, comecar); }
    if (document.hidden) {
      document.addEventListener('visibilitychange', function vis() {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', vis);
        autoIniciar();
      });
    } else autoIniciar();
  })();
})();
