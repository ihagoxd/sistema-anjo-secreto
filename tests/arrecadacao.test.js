'use strict';

// Testes das contas da campanha de arrecadação (funções puras: divisão da meta e placar).
// Rodar com: npm test   (node --test)
const { test } = require('node:test');
const assert = require('node:assert');
const { dividirMeta, montarPlacar } = require('../src/config/arrecadacao');

const soma = (l) => l.reduce((s, e) => s + e.meta, 0);

test('a meta é dividida pelo tamanho de cada equipe e a soma bate', () => {
  const r = dividirMeta(30, [
    { setor: 'ADM', membros: 20 }, { setor: 'PET', membros: 6 }, { setor: 'JUD', membros: 4 },
  ]);
  assert.strictEqual(soma(r), 30);
  assert.deepStrictEqual(r.map((e) => e.meta), [20, 6, 4]);
});

test('o resto vai para quem tem a maior fração (e a soma continua batendo)', () => {
  const r = dividirMeta(10, [
    { setor: 'ADM', membros: 15 }, { setor: 'PET', membros: 5 }, { setor: 'COPA', membros: 2 },
  ]);
  assert.strictEqual(soma(r), 10);
  // cotas: 6,82 · 2,27 · 0,91 → 7 · 2 · 1
  assert.deepStrictEqual(r.map((e) => e.meta), [7, 2, 1]);
});

test('toda equipe tem pelo menos 1 cesta de meta', () => {
  const r = dividirMeta(5, [
    { setor: 'ADM', membros: 40 }, { setor: 'COPA', membros: 1 }, { setor: 'RECEP', membros: 1 },
  ]);
  assert.ok(r.every((e) => e.meta >= 1));
  assert.strictEqual(soma(r), 5);
  assert.strictEqual(r[0].meta, 3);
});

test('meta menor que o número de equipes sobe até dar 1 para cada', () => {
  const r = dividirMeta(2, [{ setor: 'A', membros: 3 }, { setor: 'B', membros: 2 }, { setor: 'C', membros: 1 }]);
  assert.deepStrictEqual(r.map((e) => e.meta), [1, 1, 1]);
});

test('equipe sem ninguém fica de fora', () => {
  const r = dividirMeta(6, [{ setor: 'A', membros: 3 }, { setor: 'B', membros: 0 }, { setor: 'C', membros: 3 }]);
  assert.deepStrictEqual(r.map((e) => e.setor), ['A', 'C']);
  assert.strictEqual(soma(r), 6);
});

test('o placar ordena pela % da meta, não pelo total de cestas', () => {
  const p = montarPlacar([
    { setor: 'ADM', membros: 20, meta: 20, cestas: 10 }, // 50%
    { setor: 'COPA', membros: 2, meta: 2, cestas: 2 },   // 100%
    { setor: 'PET', membros: 6, meta: 6, cestas: 0 },    // 0%
  ]);
  assert.deepStrictEqual(p.map((e) => e.setor), ['COPA', 'ADM', 'PET']);
  assert.deepStrictEqual(p.map((e) => e.pct), [100, 50, 0]);
  assert.deepStrictEqual(p.map((e) => e.posicao), [1, 2, null]);
  assert.strictEqual(p[0].bateu, true);
});

test('empate na % divide a posição', () => {
  const p = montarPlacar([
    { setor: 'A', membros: 4, meta: 4, cestas: 2 },
    { setor: 'B', membros: 2, meta: 2, cestas: 1 },
    { setor: 'C', membros: 2, meta: 2, cestas: 2 },
  ]);
  assert.deepStrictEqual(p.map((e) => [e.setor, e.posicao]), [['C', 1], ['A', 2], ['B', 2]]);
});
