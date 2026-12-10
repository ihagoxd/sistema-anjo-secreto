'use strict';

/**
 * Campanha de arrecadação de cestas básicas: o texto que explica a campanha, o que vai na cesta e a
 * leitura do peso que a pessoa digita ao registrar a doação. O ranking dos anjos usa o kg por pessoa de
 * cada setor (o serviço calcula); os alimentos são conferidos na entrega, pela administração.
 * O prazo (até quando juntar a cesta completa) vira a contagem regressiva do painel e do feed.
 * As funções são puras (testadas em tests/arrecadacao.test.js).
 */
const ic = (p) => '<svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';

// O básico da cesta e o toque de Natal (sem quantidade: cada um doa o que puder)
const ITENS = [
  { chave: 'arroz', emoji: '🍚', nome: 'Arroz', icone: ic('<path d="M6 8h12l-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z"/><path d="M8 8c0-2.5 1.8-5 4-5s4 2.5 4 5"/><line x1="9.5" y1="13" x2="14.5" y2="13"/>') },
  { chave: 'feijao', emoji: '🫘', nome: 'Feijão', icone: ic('<path d="M7 6h10l1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z"/><line x1="7" y1="3" x2="17" y2="3"/><ellipse cx="10.5" cy="14" rx="1.6" ry="2.2"/><ellipse cx="14" cy="16" rx="1.6" ry="2.2"/>') },
  { chave: 'oleo', emoji: '🫒', nome: 'Óleo', icone: ic('<path d="M10 2h4v3l2 3v12a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V8l2-3z"/><path d="M12 12c-1.2 1.5-1.2 3 0 4 1.2-1 1.2-2.5 0-4z"/>') },
  { chave: 'acucar', emoji: '🍬', nome: 'Açúcar', icone: ic('<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M12 12 20 7.5"/><path d="M12 12v9"/><path d="M12 12 4 7.5"/>') },
  { chave: 'cafe', emoji: '☕', nome: 'Café', icone: ic('<path d="M17 8h1a4 4 0 0 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/><path d="M7 2c-.7 1 .7 2 0 3"/><path d="M11 2c-.7 1 .7 2 0 3"/>') },
  { chave: 'macarrao', emoji: '🍝', nome: 'Macarrão', icone: ic('<path d="M3 11h18"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M8 11c0-3 1-6 2-8"/><path d="M12 11c0-3 .6-6 1-8"/><path d="M16 11c0-3-.4-6-1-8"/>') },
];
const NATAL = [
  { chave: 'panetone', emoji: '🍞', nome: 'Panetone ou chocotone', curto: 'Panetone', icone: ic('<path d="M4 20h16"/><path d="M5 20v-7a7 7 0 0 1 14 0v7"/><path d="M5 13h14"/><circle cx="9" cy="9.5" r=".6" fill="currentColor"/><circle cx="13" cy="8" r=".6" fill="currentColor"/><circle cx="15" cy="10.5" r=".6" fill="currentColor"/>') },
  { chave: 'bombons', emoji: '🍫', nome: 'Caixa de bombons', curto: 'Bombons', icone: ic('<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M3 12h18"/><path d="M12 8v12"/><path d="M12 8c-1.5-3-5-3-5-1s3 1 5 1z"/><path d="M12 8c1.5-3 5-3 5-1s-3 1-5 1z"/>') },
];

// Como funciona (lista curta que aparece no painel e no admin)
const REGRAS = [
  'Ninguém tira ninguém: o escritório inteiro vira anjo e arrecada junto.',
  'Cada setor virou um anjo: ADM, PET, JUD, FIN e Parceiros, e a Recepção com a Copa num anjo só.',
  'Comprou ou separou os alimentos? Tire uma foto e registre quantos quilos são.',
  'O ranking vale pelo kg por pessoa de cada anjo (total ÷ pessoas do setor), para ser justo com setores grandes e pequenos.',
  'Entregue os alimentos na administração, onde eles são conferidos.',
  'Combine com o pessoal do seu anjo no grupo da campanha, no Direct.',
  'Vai ter premiação! Capriche nas doações e anime o pessoal do seu anjo.',
];

// Texto que já vem na descrição da campanha (o admin pode mudar)
const DESCRICAO_PADRAO = 'Neste Natal, ninguém tira ninguém: o escritório inteiro vira anjo para arrecadar alimentos '
  + 'para cestas básicas de quem mais precisa. Cada setor virou um anjo. Registre aqui a foto e o peso (em kg) '
  + 'do que você doar; o ranking conta os kg por pessoa de cada setor, para ser justo com '
  + 'todo mundo. Na cesta: arroz, feijão, óleo, açúcar, café e macarrão, com o toque de Natal de um panetone '
  + '(ou chocotone) e uma caixa de bombons.';

const KG_MAX = 1000;

/**
 * Lê o peso digitado: "2,5", "2.5", "2,5 kg", "1.250,5" → número com até 2 casas, ou null se não der
 * (vazio, zero, negativo ou acima de KG_MAX).
 */
function lerKg(valor) {
  let t = String(valor == null ? '' : valor).trim().toLowerCase().replace(/kg|quilos?|\s/g, '');
  if (!t) return null;
  // "1.250,5" (milhar com ponto e decimal com vírgula) e "2,5" (decimal com vírgula)
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Math.round(Number(t) * 100) / 100;
  return n > 0 && n <= KG_MAX ? n : null;
}

// 2.5 → "2,5 kg" · 3 → "3 kg" · 0.25 → "0,25 kg"
function formatarKg(n) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg`;
}

// ---------- Prazo: até quando o pessoal tem para juntar a cesta completa ----------
const FUSO = 'America/Sao_Paulo';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const DIA_MS = 24 * 60 * 60 * 1000;

// Dia (no fuso do escritório) de uma data/hora, como "AAAA-MM-DD"
function diaISO(quando = new Date()) {
  return new Date(quando).toLocaleDateString('en-CA', { timeZone: FUSO });
}

// "AAAA-MM-DD" válido → { a, m, d, t } (t = meia-noite UTC do dia); senão null
function partes(iso) {
  const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!r) return null;
  const a = Number(r[1]); const m = Number(r[2]); const d = Number(r[3]);
  const t = Date.UTC(a, m - 1, d);
  const x = new Date(t);
  if (x.getUTCFullYear() !== a || x.getUTCMonth() !== m - 1 || x.getUTCDate() !== d) return null;
  return { a, m, d, t };
}

// Data do formulário ("2026-12-15") → a mesma string se for um dia de verdade; senão null
function lerData(valor) {
  return partes(valor) ? String(valor).trim() : null;
}

// Prazo de uma arrecadação nova: dia 15 deste mês (ou do próximo, se o dia 15 já passou)
function prazoPadrao(hoje = diaISO()) {
  const p = partes(hoje);
  let a = p.a; let m = p.m;
  if (p.d > 15) { m += 1; if (m > 12) { m = 1; a += 1; } }
  return a + '-' + String(m).padStart(2, '0') + '-15';
}

/**
 * Tudo que o card do prazo mostra: o dia (calendário), quantos dias faltam, a barra do tempo
 * (do começo da campanha até o prazo) e o recado do momento. O dia do prazo ainda vale ("Hoje é o último dia").
 * estado: longe | perto (3 dias ou menos) | hoje | fim
 */
function prazoInfo(prazo, inicio = null, hoje = diaISO()) {
  const p = partes(prazo); const h = partes(hoje);
  if (!p || !h) return null;
  const faltam = Math.round((p.t - h.t) / DIA_MS);
  let estado = 'longe';
  if (faltam < 0) estado = 'fim';
  else if (faltam === 0) estado = 'hoje';
  else if (faltam <= 3) estado = 'perto';
  const i = partes(inicio);
  let pct = null;
  if (i) {
    const total = Math.max(1, Math.round((p.t - i.t) / DIA_MS) + 1);
    const passou = total - Math.max(0, faltam);
    pct = faltam < 0 ? 100 : Math.min(100, Math.max(4, Math.round((passou / total) * 100)));
  }
  const contagem = { fim: 'O prazo terminou', hoje: 'Hoje é o último dia' }[estado]
    || (faltam === 1 ? 'Amanhã é o último dia' : 'Faltam ' + faltam + ' dias');
  const chamada = {
    longe: 'Dá tempo de juntar a cesta completa',
    perto: 'Reta final: complete a cesta',
    hoje: 'Entregue a cesta completa até o fim do dia',
    fim: 'Agora os alimentos são conferidos',
  }[estado];
  return {
    iso: String(prazo).trim(),
    dia: String(p.d),
    mes: MESES[p.m - 1].slice(0, 3).toUpperCase(),
    dataTxt: p.d + ' de ' + MESES[p.m - 1],
    semana: SEMANA[new Date(p.t).getUTCDay()],
    curta: String(p.d).padStart(2, '0') + '/' + String(p.m).padStart(2, '0'),
    faltam,
    numero: faltam > 0 ? faltam : null,
    numeroRot: faltam === 1 ? 'dia' : 'dias',
    estado,
    pct,
    contagem,
    chamada,
  };
}

// ---------- O que a pessoa doou: cada item com os seus kg (o total da doação é a soma) ----------
const OUTROS = { chave: 'outros', emoji: '🥫', nome: 'Outros alimentos', curto: 'Outros', icone: ic('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>') };
const ITENS_DOACAO = [...ITENS, ...NATAL, OUTROS].map((i) => ({ chave: i.chave, nome: i.nome, curto: i.curto || i.nome, emoji: i.emoji, icone: i.icone }));
const POR_CHAVE = new Map(ITENS_DOACAO.map((i) => [i.chave, i]));

// Campos do formulário "kg_<item>" → [{ chave, kg }] (só os itens com peso válido, na ordem da cesta)
function lerItens(corpo = {}) {
  const itens = [];
  for (const it of ITENS_DOACAO) {
    const kg = lerKg(corpo['kg_' + it.chave]);
    if (kg) itens.push({ chave: it.chave, kg });
  }
  return itens;
}

// Soma dos kg dos itens (2 casas)
function somaKg(itens) {
  return Math.round((itens || []).reduce((s, i) => s + Number(i.kg || 0), 0) * 100) / 100;
}

// [{ chave, kg }] → com nome, ícone e "2 kg" (para o post, o painel e o admin); item desconhecido sai
function itensInfo(itens) {
  return (Array.isArray(itens) ? itens : [])
    .filter((i) => POR_CHAVE.has(i.chave) && Number(i.kg) > 0)
    .map((i) => ({ ...POR_CHAVE.get(i.chave), kg: Number(i.kg), kgTxt: formatarKg(Number(i.kg)) }));
}

// "Feijão 2 kg + Macarrão 1 kg"
function itensTexto(itens) {
  return itensInfo(itens).map((i) => i.curto + ' ' + i.kgTxt).join(' + ');
}

// ---------- Ranking: kg por pessoa de cada anjo, ou o total de cada equipe sorteada ----------
const MEDALHAS = ['🥇', '🥈', '🥉'];
const PODIO = ['ouro', 'prata', 'bronze'];

/**
 * Ordena os anjos pelo kg POR PESSOA (total do anjo ÷ pessoas do setor), para setores grandes e pequenos
 * disputarem de igual para igual. Com { total: true } (Equipe A x Equipe B, divididas certinho no sorteio) vale
 * o kg arrecadado por cada equipe. equipes: [{ setor, kg, membros, ... }]; setorMeu marca o anjo de quem vê.
 * Empate no que aparece na tela (2 casas) divide a posição e a medalha; anjo sem doação fica sem posição.
 * Desempate na ordem: mais kg no total, depois a ordem que veio (a dos setores).
 */
function rankear(equipes, setorMeu = null, { total = false } = {}) {
  const lista = (equipes || []).map((e) => {
    const porPessoa = e.membros > 0 ? e.kg / e.membros : 0;
    return { ...e, porPessoa, valor: total ? e.kg : porPessoa, porTotal: total };
  });
  const max = lista.reduce((m, e) => Math.max(m, e.valor), 0);
  lista.sort((a, b) => b.valor - a.valor || b.kg - a.kg);
  let pos = 0; let anterior = null;
  lista.forEach((e, i) => {
    const naTela = Math.round(e.valor * 100);
    if (e.kg > 0) {
      if (naTela !== anterior) { pos = i + 1; anterior = naTela; }
      e.posicao = pos;
    } else e.posicao = null;
    e.pct = max && e.valor > 0 ? Math.max(4, Math.round((e.valor / max) * 100)) : 0;
    e.porPessoaTxt = formatarKg(e.porPessoa);
    e.valorTxt = formatarKg(e.valor); // o número que vale no ranking (kg por pessoa ou o total da equipe)
    e.doadoresTxt = `${e.doadores || 0} ${e.doadores === 1 ? 'doou' : 'doaram'}`;
    e.pessoasTxt = `${e.membros} ${e.membros === 1 ? 'pessoa' : 'pessoas'}`;
    e.minha = !!setorMeu && setorMeu === e.setor;
    e.medalha = MEDALHAS[e.posicao - 1] || null;
    e.podio = PODIO[e.posicao - 1] || null; // cor da linha: ouro, prata ou bronze
  });
  return lista;
}

/**
 * Faixa do grupo do anjo: onde o MEU anjo está no ranking (lista já rankeada, com "minha") e uma frase curta:
 * quanto falta (por pessoa, ou em kg no total das equipes sorteadas) para subir uma posição, ou a vantagem de
 * quem lidera. null se não tenho anjo.
 */
function situacaoDoAnjo(lista) {
  const i = (lista || []).findIndex((e) => e.minha);
  if (i < 0) return null;
  const eu = lista[i];
  const base = { posicao: eu.posicao, medalha: eu.medalha, podio: eu.podio, porPessoaTxt: eu.porPessoaTxt, valorTxt: eu.valorTxt, porTotal: !!eu.porTotal, kgTxt: eu.kgTxt, pessoasTxt: eu.pessoasTxt };
  if (!eu.posicao) return { ...base, titulo: 'Ainda fora do ranking', frase: `Registre a primeira doação ${eu.info && eu.info.sorteio ? 'da equipe' : 'do anjo'}` };
  const titulo = `${eu.posicao}º lugar no ranking`;
  const pouco = (n) => (n < 0.005 ? 'muito pouco' : formatarKg(n) + (eu.porTotal ? '' : ' por pessoa'));
  const acima = lista.slice(0, i).filter((e) => e.posicao && e.posicao < eu.posicao).pop();
  if (acima) return { ...base, titulo, frase: `Faltam ${pouco(acima.valor - eu.valor)} para o ${acima.posicao}º lugar` };
  const empatados = lista.filter((e) => e.posicao === eu.posicao).length;
  if (empatados > 1) return { ...base, titulo, frase: `Empatado no ${eu.posicao}º lugar` };
  const atras = lista.find((e) => e.posicao && e.posicao > eu.posicao);
  return { ...base, titulo, frase: atras ? `Na frente por ${pouco(eu.valor - atras.valor)}` : 'Na liderança' };
}

/**
 * Sorteio das equipes: embaralha todo mundo e divide em duas metades do mesmo tamanho (com número ímpar, a
 * pessoa a mais cai numa equipe sorteada). A ordem da revelação é sorteada de novo, à parte, para ninguém
 * adivinhar a equipe do próximo nome. sortear(n) devolve um inteiro de 0 a n-1 (crypto.randomInt).
 * → [{ id, equipe: 'A' | 'B', ordem: 1..n }] na ordem da revelação
 */
function dividirEquipes(ids, sortear) {
  const embaralhar = (lista) => {
    const a = lista.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = sortear(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const todos = embaralhar([...new Set(ids)]);
  const metade = Math.floor(todos.length / 2) + (todos.length % 2 && sortear(2) === 0 ? 1 : 0);
  const equipe = new Map(todos.map((id, i) => [id, i < metade ? 'A' : 'B']));
  return embaralhar(todos).map((id, i) => ({ id, equipe: equipe.get(id), ordem: i + 1 }));
}

module.exports = {
  dividirEquipes,
  ITENS, NATAL, OUTROS, ITENS_DOACAO, REGRAS, DESCRICAO_PADRAO, KG_MAX,
  lerKg, formatarKg, lerItens, somaKg, itensInfo, itensTexto, diaISO, lerData, prazoPadrao, prazoInfo, rankear,
  situacaoDoAnjo,
};
