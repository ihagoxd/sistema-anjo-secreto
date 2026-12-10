'use strict';

/**
 * Setores do escritório. Cada pessoa tem o seu (o admin define em Usuários → Setores). Na campanha de
 * arrecadação cada setor vira um anjo (os pequenos se juntam: veja JUNTAR). A sigla é o que aparece nos chips e
 * no placar; o emoji, no ranking.
 */
// Ícones (SVG, traço na cor do texto, tamanho 1em: acompanham o tamanho de onde entram)
const ic = (p) => '<svg class="setor-ic" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';

const SETORES = [
  { chave: 'ADM', sigla: 'ADM', emoji: '💼', nome: 'Administrativo',
    icone: ic('<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><line x1="2" y1="13" x2="22" y2="13"/>') },
  { chave: 'PET', sigla: 'PET', emoji: '📝', nome: 'Peticionamento',
    icone: ic('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>') },
  { chave: 'JUD', sigla: 'JUD', emoji: '⚖️', nome: 'Judicial',
    icone: ic('<path d="M12 3v18"/><path d="M8 21h8"/><path d="M5 7h14"/><path d="M5 7 2 13a3 3 0 0 0 6 0z"/><path d="M19 7l-3 6a3 3 0 0 0 6 0z"/>') },
  { chave: 'FIN', sigla: 'FIN', emoji: '💰', nome: 'Financeiro',
    icone: ic('<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>') },
  { chave: 'RECEP', sigla: 'RECEP', emoji: '🛎️', nome: 'Recepção',
    icone: ic('<path d="M4 17a8 8 0 0 1 16 0"/><line x1="2" y1="17" x2="22" y2="17"/><line x1="12" y1="6" x2="12" y2="9"/><line x1="10" y1="6" x2="14" y2="6"/><line x1="3" y1="20.5" x2="21" y2="20.5"/>') },
  { chave: 'PARC', sigla: 'PARC', emoji: '🤝', nome: 'Parceiros',
    icone: ic('<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/>') },
  { chave: 'COPA', sigla: 'COPA', emoji: '☕', nome: 'Copa',
    icone: ic('<path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/>') },
];

const POR_CHAVE = Object.fromEntries(SETORES.map((s) => [s.chave, s]));

function porChave(chave) {
  return POR_CHAVE[String(chave || '').toUpperCase()] || null;
}

// Valor vindo de formulário: a chave do setor (normalizada) ou null para "sem setor".
function chaveValida(valor) {
  const s = porChave(valor);
  return s ? s.chave : null;
}

// ---------- Anjos da arrecadação: cada setor vira um anjo; setores pequenos se juntam num só ----------
// setor → setor do anjo em que ele entra (a Copa e a Recepção têm pouca gente: viram um anjo só)
const JUNTAR = { COPA: 'RECEP' };

// Rótulos prontos para as telas: "Anjo Jurídico" (titulo), "Anjo JUD" (curto) e "seu anjo"
const comRotulos = (a) => ({ ...a, titulo: `Anjo ${a.nome}`, curto: `Anjo ${a.sigla}`, seu: 'seu anjo' });

const ANJOS = SETORES.filter((s) => !JUNTAR[s.chave]).map((s) => {
  const todos = [s, ...SETORES.filter((o) => JUNTAR[o.chave] === s.chave)];
  if (todos.length === 1) return comRotulos({ ...s, setores: [s.chave] });
  return comRotulos({
    ...s,
    sigla: todos.map((o) => o.sigla).join(' e '),
    nome: todos.map((o) => o.nome).join(' e '),
    setores: todos.map((o) => o.chave),
  });
});
const ANJO_POR_CHAVE = Object.fromEntries(ANJOS.map((a) => [a.chave, a]));

// Chave do anjo da pessoa (pelo setor dela) ou null para quem não tem setor
function anjoDe(setor) {
  const s = porChave(setor);
  return s ? (JUNTAR[s.chave] || s.chave) : null;
}

// ---------- Equipes por sorteio: Equipe A x Equipe B, todo mundo entra sem olhar o setor ----------
const bolinha = (cor) => `<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="${cor}"/></svg>`;
const EQUIPES_SORTEIO = [
  { chave: 'A', cor: '#e5484d', emoji: '🔴' },
  { chave: 'B', cor: '#3e7bfa', emoji: '🔵' },
].map((e) => {
  const nome = `Equipe ${e.chave}`;
  return { ...e, letra: e.chave, sigla: nome, nome, titulo: nome, curto: nome, seu: 'sua equipe', sorteio: true, icone: bolinha(e.cor) };
});
const EQUIPE_POR_CHAVE = Object.fromEntries(EQUIPES_SORTEIO.map((e) => [e.chave, e]));

// Nome, sigla, emoji e ícone do anjo ("Recepção e Copa") ou da equipe sorteada ("Equipe A");
// chave antiga de setor cai no próprio setor
function anjoInfo(chave) {
  const k = String(chave || '').toUpperCase();
  if (EQUIPE_POR_CHAVE[k]) return EQUIPE_POR_CHAVE[k];
  if (ANJO_POR_CHAVE[k]) return ANJO_POR_CHAVE[k];
  const s = porChave(k);
  return s ? comRotulos(s) : null;
}

module.exports = { SETORES, porChave, chaveValida, JUNTAR, ANJOS, EQUIPES_SORTEIO, anjoDe, anjoInfo };
