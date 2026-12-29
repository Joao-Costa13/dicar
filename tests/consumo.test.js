// Fase 4: consumo km/l (tanque cheio a tanque cheio) e abastecimentos com km/litros.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { calcularConsumo } = require('../server/consumo');
const { db, iniciar, parar, chamar, tokenDe } = require('./helpers');

before(iniciar);
after(parar);

let proximoId = 1;
const abast = (km, litros, valor, tanque_cheio, data = '2026-12-01') =>
    ({ id: proximoId++, km, litros, valor, tanque_cheio: tanque_cheio ? 1 : 0, data_abastecimento: data });

// ==================== Cálculo (função pura) ====================
test('consumo: menos de dois tanques cheios não tem média', () => {
    assert.equal(calcularConsumo([]).media_km_por_litro, null);
    assert.equal(calcularConsumo([abast(1000, 40, 240, true)]).media_km_por_litro, null);
});

test('consumo: dois tanques cheios dão km/l e custo por km', () => {
    const r = calcularConsumo([abast(10000, 40, 240, true), abast(10450, 37.5, 225, true)]);
    assert.equal(r.media_km_por_litro, 12); // 450 km / 37,5 l
    assert.equal(r.custo_por_km, 0.5); // R$ 225 / 450 km
    assert.equal(r.ultimo.km_rodados, 450);
});

test('consumo: parciais no meio somam litros até o próximo tanque cheio', () => {
    const r = calcularConsumo([
        abast(10000, 40, 240, true),
        abast(10200, 15, 90, false),
        abast(10500, 25, 150, true)
    ]);
    assert.equal(r.ultimo.litros, 40);
    assert.equal(r.ultimo.km_por_litro, 12.5); // 500 km / 40 l
});

test('consumo: trecho com abastecimento sem litros é descartado, e a contagem recomeça', () => {
    const r = calcularConsumo([
        abast(10000, 40, 240, true),
        abast(10200, null, 90, false), // sem litros: trecho 10000→10500 não é confiável
        abast(10500, 25, 150, true),
        abast(11000, 50, 300, true)
    ]);
    assert.equal(r.trechos.length, 1);
    assert.equal(r.ultimo.km_inicio, 10500);
    assert.equal(r.media_km_por_litro, 10);
});

test('consumo: abastecimentos sem km são ignorados e a ordem é pelo km, não pela data', () => {
    const r = calcularConsumo([
        abast(10500, 35, 210, true, '2026-12-10'),
        abast(null, 20, 120, false, '2026-12-05'),
        abast(10000, 40, 240, true, '2026-12-20') // data errada, km certo
    ]);
    assert.equal(r.ultimo.km_inicio, 10000);
    assert.equal(r.ultimo.km_por_litro, 14.29);
});

test('consumo: média geral pondera pelos km de cada trecho', () => {
    const r = calcularConsumo([
        abast(0, 40, 200, true),
        abast(400, 40, 200, true), // 10 km/l
        abast(1000, 40, 200, true) // 15 km/l
    ]);
    assert.equal(r.media_km_por_litro, 12.5); // 1000 km / 80 l
    assert.equal(r.trechos[0].km_fim, 1000, 'mais recente primeiro');
});

// ==================== API ====================
const USUARIO = 1;
const VEICULO = 100;
const token = tokenDe(USUARIO);

test('consumo: abastecimento grava km, litros e tanque cheio, e sobe o hodômetro', async () => {
    db.responder((sql) => sql.startsWith('SELECT * FROM veiculos') ? [[{ id: VEICULO, usuario_id: USUARIO }]] : [{ affectedRows: 1 }]);

    const res = await chamar('POST', `/api/dados/${VEICULO}/abastecimentos`, {
        token, body: { data_abastecimento: '2026-12-01', valor: '240', km: '10450', litros: '37.5', tanque_cheio: true }
    });

    assert.equal(res.status, 201);
    const [insert] = db.consultas('INSERT INTO abastecimentos');
    assert.deepEqual(insert.params, [String(VEICULO), '2026-12-01', 240, 10450, 37.5, true]);
    assert.equal(db.consultas('UPDATE veiculos SET km_atual')[0].params[0], 10450);
});

test('consumo: abastecimento só com data e valor continua funcionando', async () => {
    db.responder((sql) => sql.startsWith('SELECT * FROM veiculos') ? [[{ id: VEICULO, usuario_id: USUARIO }]] : [{ affectedRows: 1 }]);

    const res = await chamar('POST', `/api/dados/${VEICULO}/abastecimentos`, { token, body: { data_abastecimento: '2026-12-01', valor: 100 } });

    assert.equal(res.status, 201);
    assert.deepEqual(db.consultas('INSERT INTO abastecimentos')[0].params.slice(3), [null, null, false]);
    assert.equal(db.consultas('UPDATE veiculos SET km_atual').length, 0);
});

test('consumo: GET /consumo calcula a partir dos abastecimentos do veículo', async () => {
    db.responder((sql) => {
        if (sql.startsWith('SELECT * FROM veiculos')) return [[{ id: VEICULO, usuario_id: USUARIO }]];
        return [[
            { id: 1, km: 10000, litros: '40.00', valor: '240.00', tanque_cheio: 1, data_abastecimento: '2026-11-01' },
            { id: 2, km: 10450, litros: '37.50', valor: '225.00', tanque_cheio: 1, data_abastecimento: '2026-11-15' }
        ]];
    });

    const res = await chamar('GET', `/api/dados/${VEICULO}/consumo`, { token });

    assert.equal(res.status, 200);
    assert.equal(res.json.media_km_por_litro, 12);
    assert.match(db.consultas('FROM abastecimentos')[0].sql, /km IS NOT NULL/);
});
