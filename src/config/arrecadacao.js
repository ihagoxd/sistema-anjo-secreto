'use strict';

/**
 * Campanha de arrecadação de cestas básicas: o texto que explica a campanha, o que vai na cesta e as
 * contas da disputa (meta de cada equipe proporcional ao tamanho dela e o placar pela % da meta).
 * Nada aqui toca o banco: as funções são puras (testadas em tests/arrecadacao.test.js).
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
  'A meta de cada equipe é do tamanho dela: quem tem mais gente tem meta maior.',
  'Ganha quem chegar mais longe na própria meta (em %), não quem tem mais pessoas.',
  'Combine com a sua equipe no grupo da campanha, no Direct.',
  'Entregue as cestas na administração: cada entrega entra no placar.',
];

// Texto que já vem na descrição da campanha (o admin pode mudar)
const DESCRICAO_PADRAO = 'Neste Natal, ninguém tira ninguém: o escritório inteiro vira anjo para arrecadar cestas básicas '
  + 'para quem mais precisa. Cada setor é uma equipe, e cada equipe tem uma meta do tamanho dela. Ganha quem '
  + 'chegar mais longe na própria meta. Na cesta: arroz, feijão, óleo, açúcar, café e macarrão, com o toque de '
  + 'Natal de um panetone (ou chocotone) e uma caixa de bombons.';

/**
 * Divide a meta do escritório entre as equipes, proporcional ao número de pessoas de cada uma (método do
 * maior resto, para a soma bater com a meta). Toda equipe tem pelo menos 1 cesta de meta; se a meta for
 * menor que o número de equipes, ela sobe até dar 1 para cada.
 * equipes: [{ setor, membros }] → [{ setor, membros, meta }] (na mesma ordem)
 */
function dividirMeta(metaTotal, equipes) {
  const validas = equipes.filter((e) => e.membros > 0);
  const pessoas = validas.reduce((s, e) => s + e.membros, 0);
  if (!pessoas) return [];
  const total = Math.max(Math.floor(Number(metaTotal) || 0), validas.length);
  const lista = validas.map((e, i) => {
    const cota = (total * e.membros) / pessoas;
    return { ...e, meta: Math.floor(cota), resto: cota - Math.floor(cota), i };
  });
  // o mínimo de 1 para cada equipe sai das sobras
  lista.forEach((e) => { if (e.meta < 1) { e.meta = 1; e.resto = -1; } });
  let sobra = total - lista.reduce((s, e) => s + e.meta, 0);
  // sobrou: vai para quem tem o maior resto (empate: a equipe maior)
  const porResto = [...lista].sort((a, b) => b.resto - a.resto || b.membros - a.membros || a.i - b.i);
  for (let k = 0; sobra > 0; k = (k + 1) % porResto.length) { porResto[k].meta++; sobra--; }
  // passou (por causa do mínimo de 1): tira de quem tem a meta maior e o menor resto
  while (sobra < 0) {
    const alvo = [...lista].filter((e) => e.meta > 1).sort((a, b) => b.meta - a.meta || a.resto - b.resto || b.i - a.i)[0];
    if (!alvo) break;
    alvo.meta--; sobra++;
  }
  return lista.map(({ resto, i, ...e }) => e);
}

/**
 * Placar: % da meta de cada equipe (pode passar de 100%) e a posição. Empate na % divide a posição.
 * equipes: [{ setor, membros, meta, cestas }] → mesma lista ordenada, com pct, porPessoa e posicao.
 */
function montarPlacar(equipes) {
  const lista = equipes.map((e) => {
    const cestas = Number(e.cestas) || 0;
    const pct = e.meta > 0 ? Math.round((cestas / e.meta) * 100) : 0;
    return { ...e, cestas, pct, bateu: cestas >= e.meta, porPessoa: e.membros ? Math.round((cestas / e.membros) * 100) / 100 : 0 };
  });
  lista.sort((a, b) => (b.cestas / b.meta) - (a.cestas / a.meta) || b.cestas - a.cestas || String(a.setor).localeCompare(String(b.setor)));
  let pos = 0, anterior = null;
  lista.forEach((e, k) => {
    const razao = e.cestas / e.meta;
    if (anterior === null || razao !== anterior) pos = k + 1;
    e.posicao = e.cestas > 0 ? pos : null; // sem nenhuma cesta ainda: sem posição
    anterior = razao;
  });
  return lista;
}

// Meta sugerida ao criar a campanha: 1 cesta a cada 3 pessoas (pelo menos 1 por equipe)
function metaSugerida(pessoas, equipes) {
  return Math.max(Math.ceil((Number(pessoas) || 0) / 3), Number(equipes) || 1, 1);
}

module.exports = { ITENS, NATAL, REGRAS, DESCRICAO_PADRAO, dividirMeta, montarPlacar, metaSugerida };
