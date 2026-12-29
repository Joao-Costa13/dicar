// Fase 4: lembretes de manutenção (km_proxima / data_proxima).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { calcularLembretes } = require('../server/lembretes');
const { db, iniciar, parar, chamar, tokenDe } = require('./helpers');

before(iniciar);
after(parar);

const HOJE = '2026-12-28';
let id = 1;
const manut = (titulo, data_servico, extra = {}) => ({ id: id++, titulo, data_servico, km_proxima: null, data_proxima: null, ...extra });
const status = (lista) => Object.fromEntries(lista.map(l => [l.titulo, l.status]));

test('lembretes: status por km (vencido, próximo até 1.000 km, ok)', () => {
    const r = calcularLembretes([
        manut('Óleo', '2026-06-01', { km_proxima: 149000 }),
        manut('Correia', '2026-06-01', { km_proxima: 150800 }),
        manut('Pneus', '2026-06-01', { km_proxima: 160000 })
    ], 150000, HOJE);

    assert.deepEqual(status(r), { 'Óleo': 'vencido', 'Correia': 'proximo', 'Pneus': 'ok' });
    assert.equal(r.find(l => l.titulo === 'Óleo').faltam_km, -1000);
});

test('lembretes: status por mês previsto (passado, este/próximo mês, depois)', () => {
    const r = calcularLembretes([
        manut('Licenciamento', '2025-11-01', { data_proxima: '2026-11' }),
        manut('Seguro', '2026-01-10', { data_proxima: '2027-01' }),
        manut('Revisão', '2026-06-01', { data_proxima: '2027-06' })
    ], null, HOJE);

    assert.deepEqual(status(r), { 'Licenciamento': 'vencido', 'Seguro': 'proximo', 'Revisão': 'ok' });
});

test('lembretes: com km e mês, vale o que vencer primeiro', () => {
    const r = calcularLembretes([manut('Óleo', '2026-06-01', { km_proxima: 160000, data_proxima: '2026-10' })], 150000, HOJE);
    assert.equal(r[0].status, 'vencido');
});

test('lembretes: só o serviço mais recente de cada tipo conta (sem diferenciar maiúsculas e acentos)', () => {
    const r = calcularLembretes([
        manut('Troca de óleo', '2026-01-10', { km_proxima: 140000 }),
        manut('  troca de OLEO ', '2026-11-20', { km_proxima: 155000 })
    ], 150000, HOJE);

    assert.equal(r.length, 1);
    assert.equal(r[0].km_proxima, 155000);
    assert.equal(r[0].status, 'ok');
});

test('lembretes: serviço novo sem "próxima troca" encerra o lembrete do anterior', () => {
    const r = calcularLembretes([
        manut('Bateria', '2025-01-10', { data_proxima: '2026-01' }),
        manut('Bateria', '2026-12-01')
    ], null, HOJE);
    assert.equal(r.length, 0);
});

test('lembretes: sem km atual, o lembrete por km aparece sem status de km', () => {
    const r = calcularLembretes([manut('Óleo', '2026-06-01', { km_proxima: 155000 })], null, HOJE);
    assert.equal(r[0].faltam_km, null);
    assert.equal(r[0].status, 'ok');
});

test('lembretes: ordena vencidos primeiro e, dentro do status, o mais urgente', () => {
    const r = calcularLembretes([
        manut('A', '2026-06-01', { km_proxima: 159000 }),
        manut('B', '2026-06-01', { km_proxima: 150500 }),
        manut('C', '2026-06-01', { km_proxima: 149000 }),
        manut('D', '2026-06-01', { km_proxima: 150100 })
    ], 150000, HOJE);
    assert.deepEqual(r.map(l => l.titulo), ['C', 'D', 'B', 'A']);
});

test('lembretes: aceita data_servico como Date (como o mysql2 devolve)', () => {
    const r = calcularLembretes([
        manut('Óleo', new Date('2026-01-10T00:00:00Z'), { km_proxima: 140000 }),
        manut('Óleo', new Date('2026-11-20T00:00:00Z'), { km_proxima: 155000 })
    ], 150000, HOJE);
    assert.equal(r[0].km_proxima, 155000);
});

test('lembretes: GET /lembretes usa o km_atual do veículo', async () => {
    db.responder((sql) => {
        if (sql.startsWith('SELECT * FROM veiculos')) return [[{ id: 100, usuario_id: 1, km_atual: 150000 }]];
        return [[{ id: 1, titulo: 'Óleo', data_servico: '2026-06-01', km_proxima: 150500, data_proxima: null }]];
    });

    const res = await chamar('GET', '/api/dados/100/lembretes', { token: tokenDe(1) });

    assert.equal(res.status, 200);
    assert.equal(res.json.km_atual, 150000);
    assert.equal(res.json.lembretes[0].status, 'proximo');
    assert.equal(res.json.lembretes[0].faltam_km, 500);
});
