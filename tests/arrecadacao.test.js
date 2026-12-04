'use strict';

// Testes da campanha de arrecadação: leitura do peso (kg) que a pessoa digita ao registrar a doação.
// Rodar com: npm test   (node --test)
const { test } = require('node:test');
const assert = require('node:assert');
const { lerKg, formatarKg } = require('../src/config/arrecadacao');

test('lê o peso com vírgula, ponto ou com "kg" no fim', () => {
  assert.strictEqual(lerKg('2,5'), 2.5);
  assert.strictEqual(lerKg('2.5'), 2.5);
  assert.strictEqual(lerKg(' 3 kg '), 3);
  assert.strictEqual(lerKg('1,25 quilos'), 1.25);
  assert.strictEqual(lerKg(5), 5);
});

test('com vírgula, o ponto é separador de milhar', () => {
  assert.strictEqual(lerKg('1.000,0'), 1000);
  assert.strictEqual(lerKg('1.000,5'), null); // acima do limite
  assert.strictEqual(lerKg('12,75'), 12.75);
});

test('arredonda em 2 casas', () => {
  assert.strictEqual(lerKg('0,333'), 0.33);
  assert.strictEqual(lerKg('2,005'), 2.01);
});

test('recusa vazio, zero, negativo, texto e acima do limite', () => {
  for (const v of ['', '   ', '0', '0,00', '-2', 'dois', '2,5,1', '1001', null, undefined]) {
    assert.strictEqual(lerKg(v), null, `deveria recusar ${JSON.stringify(v)}`);
  }
});

test('formata no jeito brasileiro', () => {
  assert.strictEqual(formatarKg(2.5), '2,5 kg');
  assert.strictEqual(formatarKg(3), '3 kg');
  assert.strictEqual(formatarKg(0.25), '0,25 kg');
  assert.strictEqual(formatarKg(1250.5), '1.250,5 kg');
});
