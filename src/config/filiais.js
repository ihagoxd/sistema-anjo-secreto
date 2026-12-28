'use strict';

/**
 * Filiais do escritório (Admin → Filiais). Cada pessoa é de uma filial (quem já tinha conta ficou em
 * Araguaína, a matriz). O feed tem duas abas: Geral (todas as filiais, com a cidade em cada post, como a
 * localização) e a da cidade da pessoa. No sorteio do Anjo Secreto cada filial sorteia entre si, e só a
 * que tem pelo menos MIN_SORTEIO pessoas: as menores acompanham o Anjo pelo feed.
 */
const FILIAIS = [
  { chave: 'ARAGUAINA', nome: 'Araguaína', uf: 'TO', estado: 'Tocantins' },
  { chave: 'ANANAS', nome: 'Ananás', uf: 'TO', estado: 'Tocantins' },
  { chave: 'XAMBIOA', nome: 'Xambioá', uf: 'TO', estado: 'Tocantins' },
  { chave: 'ARAGUATINS', nome: 'Araguatins', uf: 'TO', estado: 'Tocantins' },
  { chave: 'DIANOPOLIS', nome: 'Dianópolis', uf: 'TO', estado: 'Tocantins' },
  { chave: 'BALSAS', nome: 'Balsas', uf: 'MA', estado: 'Maranhão' },
  { chave: 'CAROLINA', nome: 'Carolina', uf: 'MA', estado: 'Maranhão' },
  { chave: 'ESTREITO', nome: 'Estreito', uf: 'MA', estado: 'Maranhão' },
  { chave: 'BAIXA_GRANDE', nome: 'Baixa Grande do Ribeiro', uf: 'PI', estado: 'Piauí',
    // Única bandeira com licença que pede crédito (CC BY-SA 4.0): aparece na tela "De qual filial você é?"
    credito: 'Bandeira de Baixa Grande do Ribeiro: Janir Gomes da Silva, CC BY-SA 4.0, via Wikimedia Commons' },
];

// Bandeira de cada cidade (Wikimedia Commons, reduzidas para PNG de 72 px de altura em /img/filiais)
FILIAIS.forEach((f) => { f.bandeira = '/img/filiais/' + f.chave.toLowerCase() + '.png'; });

const PADRAO = 'ARAGUAINA';
// Menos que isso, a filial não tem sorteio (com 2 pessoas um saberia na hora quem é o anjo do outro)
const MIN_SORTEIO = 3;

const POR_CHAVE = Object.fromEntries(FILIAIS.map((f) => [f.chave, f]));

function porChave(chave) {
  return POR_CHAVE[String(chave || '').toUpperCase()] || null;
}

// Valor vindo de formulário: a chave da filial (normalizada) ou null se não existe
function chaveValida(valor) {
  const f = porChave(valor);
  return f ? f.chave : null;
}

// As filiais agrupadas por estado (cadastro e telas do admin), na ordem do catálogo
function porEstado() {
  const grupos = [];
  FILIAIS.forEach((f) => {
    let g = grupos.find((x) => x.uf === f.uf);
    if (!g) { g = { uf: f.uf, estado: f.estado, filiais: [] }; grupos.push(g); }
    g.filiais.push(f);
  });
  return grupos;
}

module.exports = { FILIAIS, PADRAO, MIN_SORTEIO, porChave, chaveValida, porEstado };
