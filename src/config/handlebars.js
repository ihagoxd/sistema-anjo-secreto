'use strict';

/**
 * Configuração da engine de templates Handlebars.
 * Helpers utilitários ficam aqui (formatação de datas, badges de status, etc.).
 */
const { create } = require('express-handlebars');
const Handlebars = require('handlebars');
const path = require('path');
const humores = require('./humores');
const mencoes = require('./mencoes');
const { fuso } = require('./fuso');
const setores = require('./setores');

const viewsDir = path.join(__dirname, '..', 'views');

// Todas as horas/datas exibidas saem no fuso da aplicação (Brasília por padrão),
// independentemente do fuso do servidor.
const PT = 'pt-BR';
const tz = (opts) => Object.assign({ timeZone: fuso }, opts);

// "aaaa-mm-dd" de um instante, no fuso da aplicação (p/ comparar "mesmo dia").
function diaLocal(d) {
  return d.toLocaleDateString('en-CA', { timeZone: fuso });
}

// Rótulo do separador de dia do Direct: Hoje, Ontem, o dia da semana (até 6 dias) ou "4 de dezembro"
function rotuloDia(iso, hojeIso = diaLocal(new Date())) {
  const dias = Math.round((Date.parse(hojeIso) - Date.parse(iso)) / 864e5);
  if (dias === 0) return 'Hoje';
  if (dias === 1) return 'Ontem';
  const d = new Date(iso + 'T12:00:00Z');
  if (dias > 1 && dias < 7) {
    const s = d.toLocaleDateString(PT, tz({ weekday: 'long' }));
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  const mesmoAno = iso.slice(0, 4) === hojeIso.slice(0, 4);
  return d.toLocaleDateString(PT, tz(mesmoAno ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' }));
}

const helpers = {
  // Separador de dia antes da mensagem i quando o dia muda (a primeira sempre ganha): { iso, rotulo } ou null
  diaSep(lista, i) {
    const m = Array.isArray(lista) ? lista[i] : null;
    if (!m || !m.criado_em) return null;
    const iso = diaLocal(new Date(m.criado_em));
    const ant = i > 0 && lista[i - 1] && lista[i - 1].criado_em ? diaLocal(new Date(lista[i - 1].criado_em)) : null;
    return iso === ant ? null : { iso, rotulo: rotuloDia(iso) };
  },

  // Ano atual (rodapé)
  anoAtual() {
    return new Date().getFullYear();
  },

  // Igualdade simples para uso em {{#if (eq a b)}}
  eq(a, b) {
    return a === b;
  },

  // {{#if (comeca caminhoAtual "/admin/usuarios")}} — link ativo da sidebar
  comeca(valor, prefixo) {
    return typeof valor === 'string' && valor.indexOf(prefixo) === 0;
  },

  // OU lógico para uso em {{#if (ou a b)}}
  ou(a, b) {
    return a || b;
  },

  // Junta textos: {{#if (eq caminhoAtual (concat "/u/" usuario.usuario))}}
  concat(...partes) {
    partes.pop(); // último argumento é o objeto "options" do Handlebars
    return partes.join('');
  },

  // Primeiro item de uma lista / quantos além do primeiro / lista unida (post em dupla "e +N")
  primeiro(arr) {
    return Array.isArray(arr) && arr.length ? arr[0] : '';
  },
  // Primeiro nome de um nome completo ("Ana Souza" → "Ana")
  nomeCurto(nome) {
    return String(nome || '').trim().split(/\s+/)[0] || '';
  },
  alemDoPrimeiro(arr) {
    return Array.isArray(arr) && arr.length > 1 ? arr.length - 1 : 0;
  },
  juntar(arr) {
    return Array.isArray(arr) ? arr.join(', ') : '';
  },
  // Ids separados por vírgula, sem espaço (querystring/data-attr)
  lista(arr) {
    return Array.isArray(arr) ? arr.join(',') : '';
  },

  // JSON num atributo (o Handlebars escapa as aspas) — ex.: lista de chips num input hidden
  json(valor) {
    return JSON.stringify(valor == null ? [] : valor);
  },

  // Últimos N itens de uma lista (prévia de comentários no card do post)
  ultimos(lista, n) {
    return Array.isArray(lista) ? lista.slice(-n) : [];
  },
  // Primeiros N itens (avatares de quem votou na enquete)
  primeiros(lista, n) {
    return Array.isArray(lista) ? lista.slice(0, n) : [];
  },

  // Número inteiro (COUNT do pg chega como string; 0 vira falsy para {{#if}})
  num(n) {
    return parseInt(n, 10) || 0;
  },

  // Contador abreviado estilo Instagram: 96 → "96", 2200 → "2,2 mil"; zero vira vazio (some)
  abrevia(n) {
    n = parseInt(n, 10) || 0;
    if (!n) return '';
    if (n < 1000) return String(n);
    const v = n / 1000;
    const s = v % 1 === 0 || v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace('.', ',');
    return `${s} mil`;
  },

  // Linha de curtidas estilo Instagram: "Curtido por fulano e outras pessoas"
  // "Curtido por" no padrão do Instagram: até 3 fotinhas empilhadas + "fulano e outras N pessoas"
  // (2 curtidas: os dois nomes). Aceita a lista [{usuario, nome, foto}] ou só o @ (formato antigo).
  linhaCurtidas(curtidores, total) {
    const n = parseInt(total, 10) || 0;
    if (!n) return '';
    const e = Handlebars.escapeExpression;
    const lista = Array.isArray(curtidores) ? curtidores.filter(Boolean)
      : (curtidores && typeof curtidores === 'string' ? [{ usuario: curtidores }] : []);
    if (!lista.length) return new Handlebars.SafeString(`<strong>${n}</strong> curtida${n === 1 ? '' : 's'}`);
    const avs = lista.slice(0, 3).map((c) => `<span class="ig-curt-av">${c.foto ? `<img src="${e(c.foto)}" alt="" loading="lazy">` : e((String(c.nome || c.usuario || '?').trim()[0] || '?').toUpperCase())}</span>`).join('');
    const a = `<strong>${e(lista[0].usuario)}</strong>`;
    let txt;
    if (n === 1) txt = `Curtido por ${a}`;
    else if (n === 2 && lista[1]) txt = `Curtido por ${a} e <strong>${e(lista[1].usuario)}</strong>`;
    else txt = `Curtido por ${a} e <strong>${n - 1 === 1 ? 'outra pessoa' : `outras ${n - 1} pessoas`}</strong>`;
    return new Handlebars.SafeString(`<span class="ig-curt-avs" aria-hidden="true">${avs}</span><span class="ig-curt-txt">${txt}</span>`);
  },

  // Inicial do nome (avatar)
  inicial(nome) {
    return (String(nome || '').trim()[0] || '?').toUpperCase();
  },

  // Texto com @menções viradas em links (escapa o resto do conteúdo).
  comMencoes(texto) {
    if (!texto) return '';
    const esc = Handlebars.escapeExpression(String(texto));
    const html = esc.replace(mencoes.novaRegex(), (full, pre, user) =>
      `${pre}<a href="/u/${user.toLowerCase()}" class="mencao">@${user}</a>`);
    return new Handlebars.SafeString(html);
  },

  // Data no formato YYYY-MM-DD (para <input type="date">)
  dataISO(data) {
    if (!data) return '';
    const d = new Date(data);
    if (Number.isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
  },

  // "22 de agosto" (usa UTC p/ não deslocar o dia da data de nascimento)
  diaMesExtenso(data) {
    if (!data) return '';
    const d = new Date(data);
    if (Number.isNaN(d.getTime())) return '';
    const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    return `${d.getUTCDate()} de ${meses[d.getUTCMonth()]}`;
  },

  // "julho de 2026"
  mesAnoExtenso(data) {
    if (!data) return '';
    const d = new Date(data);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(PT, tz({ month: 'long', year: 'numeric' }));
  },

  // Setor da pessoa (ADM, PET…): o objeto do catálogo, ou null para "sem setor"
  // 2.5 → "2,5 kg" (doação da arrecadação de cestas)
  kg(n) {
    return require('./arrecadacao').formatarKg(n);
  },

  // Post da doação: os itens com ícone e kg para a soma em cima da foto ("Feijão 2 kg + Macarrão 1 kg = 3 kg")
  somaDoacao(itens, total) {
    const a = require('./arrecadacao');
    const lista = a.itensInfo(itens);
    return lista.length ? { itens: lista, varios: lista.length > 1, totalTxt: a.formatarKg(total) } : null;
  },

  // Filial (Araguaína, Balsas…): nome, UF e estado. filiaisPorEstado = o catálogo agrupado (cadastro, admin)
  filialInfo(chave) {
    return require('./filiais').porChave(chave);
  },
  filiaisPorEstado() {
    return require('./filiais').porEstado();
  },

  setorInfo(chave) {
    return setores.porChave(chave);
  },
  // Catálogo de setores (escolha do setor no cadastro)
  listaSetores() {
    return setores.SETORES;
  },

  // Anjo da arrecadação ("Recepção e Copa" quando setores se juntam)
  anjoInfo(chave) {
    return setores.anjoInfo(chave);
  },

  // Emoji / rótulo do status do dia (humor)
  emojiHumor(chave) {
    return humores.emojiDe(chave);
  },
  rotuloHumor(chave) {
    return humores.rotuloDe(chave);
  },

  // Tempo relativo ("agora", "há 5 min", "há 2 h", "há 3 d")
  // Hora curta da lista do Direct (Instagram): agora · 3 min · 2 h · 4 d · 2 sem
  tempoCurto(data) {
    if (!data) return '';
    const seg = Math.floor((Date.now() - new Date(data).getTime()) / 1000);
    if (seg < 60) return 'agora';
    if (seg < 3600) return `${Math.floor(seg / 60)} min`;
    if (seg < 86400) return `${Math.floor(seg / 3600)} h`;
    if (seg < 604800) return `${Math.floor(seg / 86400)} d`;
    return `${Math.floor(seg / 604800)} sem`;
  },
  isoData(data) {
    const d = data ? new Date(data) : null;
    return d && !Number.isNaN(d.getTime()) ? d.toISOString() : '';
  },

  tempoRel(data) {
    if (!data) return '';
    const d = new Date(data);
    const seg = Math.floor((Date.now() - d.getTime()) / 1000);
    if (seg < 60) return 'agora';
    if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
    if (seg < 86400) return `há ${Math.floor(seg / 3600)} h`;
    if (seg < 604800) return `há ${Math.floor(seg / 86400)} d`;
    return d.toLocaleDateString(PT, tz({ day: '2-digit', month: 'short' }));
  },

  // Hora da mensagem no chat (estilo WhatsApp): hoje → "14:32"; outro dia → "28/08 14:32"
  horaMsg(data) {
    if (!data) return '';
    const d = new Date(data);
    if (Number.isNaN(d.getTime())) return '';
    // o dia já aparece no separador entre as mensagens (Hoje, Ontem, 4 de dezembro)
    return d.toLocaleTimeString(PT, tz({ hour: '2-digit', minute: '2-digit' }));
  },

  // Só a hora ("11:59"), no fuso da aplicação (logs separados por dia)
  hora(data) {
    if (!data) return '';
    const d = new Date(data);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(PT, tz({ hour: '2-digit', minute: '2-digit' }));
  },

  // Quanto a é de b, em % inteiro de 0 a 100 (barras de progresso)
  porcento(a, b) {
    const x = Number(a) || 0, y = Number(b) || 0;
    return y > 0 ? Math.max(0, Math.min(100, Math.round((x / y) * 100))) : 0;
  },

  // Texto de post longo (mais de 80 letras): o tema pode trocar a letra enfeitada pela normal, que lê melhor
  textoLongo(t) {
    return String(t || '').length > 80;
  },

  // Formata TIMESTAMP para pt-BR (dd/mm/aaaa hh:mm)
  formatarData(data) {
    if (!data) return '-';
    const d = new Date(data);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleString(PT, tz({ dateStyle: 'short', timeStyle: 'short' }));
  },

  // Rótulo amigável para os códigos de ação dos logs.
  rotuloAcao(acao) {
    const mapa = {
      LOGIN_SUCESSO: 'Login', LOGIN_FALHA: 'Falha de login', LOGOUT: 'Logout',
      SENHA_TROCADA: 'Trocou a senha', SENHA_RESETADA: 'Resetou senha',
      CADASTRO_SOLICITADO: 'Solicitou cadastro', CADASTRO_APROVADO: 'Aprovou cadastro', CADASTRO_RECUSADO: 'Recusou cadastro',
      USUARIO_CRIADO: 'Criou usuário', USUARIO_EDITADO: 'Editou usuário', USUARIO_ATIVADO: 'Ativou usuário', USUARIO_INATIVADO: 'Inativou usuário', USUARIO_EXCLUIDO: 'Excluiu usuário',
      CAMPANHA_CRIADA: 'Criou campanha', CAMPANHA_EDITADA: 'Editou campanha', CAMPANHA_ENCERRADA: 'Encerrou campanha',
      CAMPANHA_APAGADA: 'Apagou campanha',
      PARTICIPANTE_ADICIONADO: 'Adicionou participante', PARTICIPANTE_REMOVIDO: 'Removeu participante',
      SORTEIO_INICIADO: 'Iniciou sorteio', SORTEIO_REFEITO: 'Refez sorteio', SORTEIO_REVELADO: 'Revelou sorteio',
      ANJO_REVELADO: 'Revelou o anjo de alguém',
      AVISO_CRIADO: 'Criou aviso', AVISO_EDITADO: 'Editou aviso', AVISO_EXCLUIDO: 'Excluiu aviso',
      AVISO_PUBLICADO: 'Republicou aviso', AVISO_DESATIVADO: 'Desativou aviso',
      TEMA_ALTERADO: 'Trocou o tema da rede',
      SETOR_DEFINIDO: 'Definiu o setor de alguém',
      ARRECADACAO_INICIADA: 'Começou a arrecadação', DOACAO_REMOVIDA: 'Removeu uma doação da arrecadação',
    };
    return mapa[acao] || acao;
  },

  // Ações dos logs que merecem atenção (a bolinha fica de alerta): falha de login, exclusões, inativações,
  // recusas, desativações e revelações do sorteio (o segredo foi aberto)
  logAlerta(acao) {
    return ['LOGIN_FALHA', 'USUARIO_EXCLUIDO', 'USUARIO_INATIVADO', 'CADASTRO_RECUSADO', 'CAMPANHA_APAGADA',
      'PARTICIPANTE_REMOVIDO', 'AVISO_EXCLUIDO', 'AVISO_DESATIVADO', 'SORTEIO_REVELADO', 'ANJO_REVELADO'].includes(acao);
  },

  // Classe de badge Bootstrap conforme status da campanha
  badgeStatus(status) {
    const mapa = {
      RASCUNHO: 'bg-secondary',
      EM_ANDAMENTO: 'bg-success',
      ENCERRADA: 'bg-dark',
    };
    return mapa[status] || 'bg-light text-dark';
  },
};

// A instância fica exposta (exphbs) para renderizar partials fora de uma requisição
// (bolha do Direct por SSE, card de post por AJAX) — ver services/render.service.js.
const exphbs = create({
  extname: '.handlebars',
  defaultLayout: 'main',
  layoutsDir: path.join(viewsDir, 'layouts'),
  partialsDir: path.join(viewsDir, 'partials'),
  helpers,
});

const hbs = exphbs.engine;

module.exports = { hbs, exphbs, viewsDir };