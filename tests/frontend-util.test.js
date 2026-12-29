// Funções utilitárias do frontend (public/js/util.js), testadas no Node.
const { test } = require('node:test');
const assert = require('node:assert/strict');

// Fuso do Brasil para reproduzir o bug do B2 (precisa vir antes de criar qualquer Date)
process.env.TZ = 'America/Sao_Paulo';
const { dataLocalISO } = require('../public/js/util.js');

test('B2: às 22h no Brasil a data de hoje continua sendo hoje', () => {
    const noite = new Date(2026, 11, 28, 22, 30); // 28/12/2026 22:30 no horário de Brasília
    assert.equal(noite.toISOString().slice(0, 10), '2026-12-29', 'confirma o bug antigo (UTC já virou o dia)');
    assert.equal(dataLocalISO(noite), '2026-12-28');
});

test('B2: virada de mês e de ano no horário local', () => {
    assert.equal(dataLocalISO(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
    assert.equal(dataLocalISO(new Date(2027, 0, 1, 0, 0)), '2027-01-01');
});
