'use strict';

/**
 * Campanha de arrecadação de cestas básicas: o texto que explica a campanha, o que vai na cesta e a
 * leitura do peso que a pessoa digita ao registrar a doação. A conta final (kg por pessoa de cada
 * setor) é feita pessoalmente pela administração, então aqui não tem meta nem placar.
 * As funções são puras (testadas em tests/arrecadacao.test.js).
 */
const ic = (p) => '<svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';

// O básico da cesta (sugestão de quantidade) e o toque de Natal
const ITENS = [
  { nome: 'Arroz', qtd: '5 kg', icone: ic('<path d="M6 8h12l-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z"/><path d="M8 8c0-2.5 1.8-5 4-5s4 2.5 4 5"/><line x1="9.5" y1="13" x2="14.5" y2="13"/>') },
  { nome: 'Feijão', qtd: '1 kg', icone: ic('<path d="M7 6h10l1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z"/><line x1="7" y1="3" x2="17" y2="3"/><ellipse cx="10.5" cy="14" rx="1.6" ry="2.2"/><ellipse cx="14" cy="16" rx="1.6" ry="2.2"/>') },
  { nome: 'Óleo', qtd: '900 ml', icone: ic('<path d="M10 2h4v3l2 3v12a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V8l2-3z"/><path d="M12 12c-1.2 1.5-1.2 3 0 4 1.2-1 1.2-2.5 0-4z"/>') },
  { nome: 'Açúcar', qtd: '1 kg', icone: ic('<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M12 12 20 7.5"/><path d="M12 12v9"/><path d="M12 12 4 7.5"/>') },
  { nome: 'Café', qtd: '500 g', icone: ic('<path d="M17 8h1a4 4 0 0 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/><path d="M7 2c-.7 1 .7 2 0 3"/><path d="M11 2c-.7 1 .7 2 0 3"/>') },
  { nome: 'Macarrão', qtd: '500 g', icone: ic('<path d="M3 11h18"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M8 11c0-3 1-6 2-8"/><path d="M12 11c0-3 .6-6 1-8"/><path d="M16 11c0-3-.4-6-1-8"/>') },
];
const NATAL = [
  { nome: 'Panetone ou chocotone', icone: ic('<path d="M4 20h16"/><path d="M5 20v-7a7 7 0 0 1 14 0v7"/><path d="M5 13h14"/><circle cx="9" cy="9.5" r=".6" fill="currentColor"/><circle cx="13" cy="8" r=".6" fill="currentColor"/><circle cx="15" cy="10.5" r=".6" fill="currentColor"/>') },
  { nome: 'Caixa de bombons', icone: ic('<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M3 12h18"/><path d="M12 8v12"/><path d="M12 8c-1.5-3-5-3-5-1s3 1 5 1z"/><path d="M12 8c1.5-3 5-3 5-1s-3 1-5 1z"/>') },
];

// Como funciona (lista curta que aparece no painel e no admin)
const REGRAS = [
  'Ninguém tira ninguém: o escritório inteiro vira anjo e arrecada junto.',
  'Cada setor é uma equipe: ADM, PET, JUD, FIN, Recepção, Parceiros e Copa.',
  'Comprou ou separou os alimentos? Tire uma foto e registre quantos quilos são.',
  'Entregue na administração. A conta final, kg por pessoa de cada setor, é feita lá, pessoalmente, para ser justa com equipes grandes e pequenas.',
  'Combine com a sua equipe no grupo da campanha, no Direct.',
];

// Texto que já vem na descrição da campanha (o admin pode mudar)
const DESCRICAO_PADRAO = 'Neste Natal, ninguém tira ninguém: o escritório inteiro vira anjo para arrecadar alimentos '
  + 'para cestas básicas de quem mais precisa. Cada setor é uma equipe. Registre aqui a foto e o peso (em kg) '
  + 'do que você doar; a conta final, kg por pessoa de cada setor, é feita pessoalmente para ser justa com '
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

module.exports = { ITENS, NATAL, REGRAS, DESCRICAO_PADRAO, KG_MAX, lerKg, formatarKg };
