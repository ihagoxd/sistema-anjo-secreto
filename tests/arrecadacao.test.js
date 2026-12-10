'use strict';

// Testes da campanha de arrecadação: leitura do peso (kg) que a pessoa digita ao registrar a doação.
// Rodar com: npm test   (node --test)
const { test } = require('node:test');
const assert = require('node:assert');
const { lerKg, formatarKg, lerData, prazoPadrao, prazoInfo, lerItens, somaKg, itensTexto, rankear, situacaoDoAnjo, dividirEquipes } = require('../src/config/arrecadacao');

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

test('prazo: contagem regressiva até o dia 15', () => {
  const p = prazoInfo('2026-12-15', '2026-12-01', '2026-12-04');
  assert.strictEqual(p.faltam, 11);
  assert.strictEqual(p.estado, 'longe');
  assert.strictEqual(p.contagem, 'Faltam 11 dias');
  assert.strictEqual(p.semana, 'terça');
  assert.strictEqual(p.mes, 'DEZ');
  assert.strictEqual(p.dataTxt, '15 de dezembro');
  assert.strictEqual(p.pct, 27);
});

test('prazo: reta final, último dia e prazo encerrado', () => {
  assert.strictEqual(prazoInfo('2026-12-15', null, '2026-12-13').estado, 'perto');
  assert.strictEqual(prazoInfo('2026-12-15', null, '2026-12-14').contagem, 'Amanhã é o último dia');
  const hoje = prazoInfo('2026-12-15', '2026-12-01', '2026-12-15');
  assert.strictEqual(hoje.estado, 'hoje');
  assert.strictEqual(hoje.numero, null);
  const fim = prazoInfo('2026-12-15', '2026-12-01', '2026-12-16');
  assert.strictEqual(fim.estado, 'fim');
  assert.strictEqual(fim.pct, 100);
  assert.strictEqual(prazoInfo(null), null);
});

test('prazo: data do formulário e prazo padrão (dia 15)', () => {
  assert.strictEqual(lerData('2026-12-15'), '2026-12-15');
  assert.strictEqual(lerData('2026-02-30'), null);
  assert.strictEqual(lerData('15/12/2026'), null);
  assert.strictEqual(prazoPadrao('2026-12-04'), '2026-12-15');
  assert.strictEqual(prazoPadrao('2026-12-15'), '2026-12-15');
  assert.strictEqual(prazoPadrao('2026-12-20'), '2027-01-15');
});

test('itens da doação: lê os kg de cada item e soma', () => {
  const itens = lerItens({ kg_macarrao: '1', kg_feijao: '2,0', kg_arroz: '', kg_oleo: 'abc', kg_inventado: '9' });
  assert.deepStrictEqual(itens, [{ chave: 'feijao', kg: 2 }, { chave: 'macarrao', kg: 1 }]);
  assert.strictEqual(somaKg(itens), 3);
  assert.strictEqual(somaKg([{ chave: 'cafe', kg: 0.5 }, { chave: 'acucar', kg: 1.25 }]), 1.75);
  assert.strictEqual(itensTexto(itens), 'Feijão 2 kg + Macarrão 1 kg');
  assert.strictEqual(itensTexto([{ chave: 'panetone', kg: 0.5 }, { chave: 'sumiu', kg: 1 }]), 'Panetone 0,5 kg');
  assert.deepStrictEqual(lerItens({}), []);
});

test('rankear: vale o kg por pessoa, não o total (setor pequeno passa o grande)', () => {
  const r = rankear([
    { setor: 'ADM', kg: 20, membros: 10 },
    { setor: 'COPA', kg: 6, membros: 2 },
    { setor: 'JUD', kg: 0, membros: 8 },
  ], 'ADM');
  assert.deepStrictEqual(r.map((e) => e.setor), ['COPA', 'ADM', 'JUD']);
  assert.deepStrictEqual(r.map((e) => e.posicao), [1, 2, null]);
  assert.deepStrictEqual(r.map((e) => e.medalha), ['🥇', '🥈', null]);
  assert.strictEqual(r[0].porPessoaTxt, '3 kg');
  assert.strictEqual(r[1].porPessoaTxt, '2 kg');
  assert.strictEqual(r[1].pessoasTxt, '10 pessoas');
  assert.strictEqual(r[0].pct, 100);
  assert.strictEqual(r[2].pct, 0);
  assert.deepStrictEqual(r.map((e) => e.minha), [false, true, false]);
});

test('rankear: empate no kg por pessoa divide a posição e a medalha', () => {
  const r = rankear([
    { setor: 'ADM', kg: 4, membros: 4 },
    { setor: 'PET', kg: 2, membros: 2 },
    { setor: 'FIN', kg: 1, membros: 2 },
  ]);
  assert.deepStrictEqual(r.map((e) => e.setor), ['ADM', 'PET', 'FIN']); // desempate: mais kg no total
  assert.deepStrictEqual(r.map((e) => e.posicao), [1, 1, 3]);
  assert.deepStrictEqual(r.map((e) => e.medalha), ['🥇', '🥇', '🥉']);
  assert.deepStrictEqual(r.map((e) => e.podio), ['ouro', 'ouro', 'bronze']);
});

test('rankear: anjo sem pessoas não divide por zero', () => {
  const r = rankear([{ setor: 'RECEP', kg: 3, membros: 0 }, { setor: 'COPA', kg: 1, membros: 1 }]);
  assert.strictEqual(r[0].setor, 'COPA');
  assert.strictEqual(r[1].porPessoaTxt, '0 kg');
  assert.ok(Number.isFinite(r[1].pct));
});

test('anjos: Copa entra no anjo da Recepção', () => {
  const { anjoDe, anjoInfo, ANJOS } = require('../src/config/setores');
  assert.strictEqual(anjoDe('COPA'), 'RECEP');
  assert.strictEqual(anjoDe('recep'), 'RECEP');
  assert.strictEqual(anjoDe('JUD'), 'JUD');
  assert.strictEqual(anjoDe(null), null);
  assert.strictEqual(anjoInfo('RECEP').nome, 'Recepção e Copa');
  assert.strictEqual(anjoInfo('RECEP').sigla, 'RECEP e COPA');
  assert.deepStrictEqual(anjoInfo('RECEP').setores, ['RECEP', 'COPA']);
  assert.strictEqual(anjoInfo('COPA').nome, 'Copa'); // chave antiga cai no setor
  assert.ok(!ANJOS.some((a) => a.chave === 'COPA'));
});

test('situacaoDoAnjo: quanto falta para subir, a vantagem de quem lidera e quem ainda não doou', () => {
  const equipes = [
    { setor: 'ADM', kg: 20, membros: 10 }, // 2 kg por pessoa
    { setor: 'COPA', kg: 6, membros: 2 }, // 3
    { setor: 'JUD', kg: 0, membros: 8 },
  ];
  const lider = situacaoDoAnjo(rankear(equipes, 'COPA'));
  assert.strictEqual(lider.titulo, '1º lugar no ranking');
  assert.strictEqual(lider.frase, 'Na frente por 1 kg por pessoa');
  assert.strictEqual(lider.podio, 'ouro');
  const segundo = situacaoDoAnjo(rankear(equipes, 'ADM'));
  assert.strictEqual(segundo.frase, 'Faltam 1 kg por pessoa para o 1º lugar');
  const fora = situacaoDoAnjo(rankear(equipes, 'JUD'));
  assert.strictEqual(fora.titulo, 'Ainda fora do ranking');
  assert.strictEqual(situacaoDoAnjo(rankear(equipes, null)), null);
  const empate = situacaoDoAnjo(rankear([{ setor: 'A', kg: 2, membros: 2 }, { setor: 'B', kg: 1, membros: 1 }], 'B'));
  assert.strictEqual(empate.frase, 'Empatado no 1º lugar');
});

test('rankear com total (Equipe A x Equipe B): vale o kg arrecadado, não a divisão', () => {
  const equipes = [
    { setor: 'A', kg: 10.5, membros: 21, doadores: 3 },
    { setor: 'B', kg: 12, membros: 21, doadores: 1 },
  ];
  const r = rankear(equipes, 'A', { total: true });
  assert.deepStrictEqual(r.map((e) => e.setor), ['B', 'A']);
  assert.deepStrictEqual(r.map((e) => e.valorTxt), ['12 kg', '10,5 kg']);
  assert.deepStrictEqual(r.map((e) => e.doadoresTxt), ['1 doou', '3 doaram']);
  assert.ok(r.every((e) => e.porTotal));
  assert.strictEqual(r[0].pct, 100);
  const s = situacaoDoAnjo(r);
  assert.strictEqual(s.titulo, '2º lugar no ranking');
  assert.strictEqual(s.frase, 'Faltam 1,5 kg para o 1º lugar');
  assert.strictEqual(s.valorTxt, '10,5 kg');
  assert.strictEqual(situacaoDoAnjo(rankear(equipes, 'B', { total: true })).frase, 'Na frente por 1,5 kg');
  // Sem total continua valendo a divisão (anjos por setor)
  assert.strictEqual(rankear(equipes, 'A')[0].valorTxt, formatarKg(12 / 21));
});

test('sorteio das equipes: todo mundo uma vez, metades do mesmo tamanho e ordem 1..n', () => {
  const crypto = require('crypto');
  for (const n of [2, 3, 7, 40, 41]) {
    for (let k = 0; k < 30; k++) {
      const ids = Array.from({ length: n }, (_, i) => i + 10);
      const r = dividirEquipes(ids, (m) => crypto.randomInt(m));
      assert.strictEqual(r.length, n);
      assert.deepStrictEqual(r.map((s) => s.id).sort((a, b) => a - b), ids);
      assert.deepStrictEqual(r.map((s) => s.ordem), ids.map((_, i) => i + 1));
      const a = r.filter((s) => s.equipe === 'A').length;
      assert.ok(Math.abs(a - (n - a)) <= 1, `n=${n}: ${a} x ${n - a}`);
      assert.ok(r.every((s) => s.equipe === 'A' || s.equipe === 'B'));
    }
  }
  // id repetido conta uma vez só
  assert.strictEqual(dividirEquipes([1, 1, 2], (m) => crypto.randomInt(m)).length, 2);
});
