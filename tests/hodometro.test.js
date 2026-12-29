// Fase 4: hodômetro (km_atual) do veículo.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, iniciar, parar, chamar, tokenDe } = require('./helpers');

before(iniciar);
after(parar);

const USUARIO = 1;
const VEICULO = 100;
const token = tokenDe(USUARIO);

function banco() {
    db.responder((sql) => {
        if (sql.startsWith('SELECT * FROM veiculos')) return [[{ id: VEICULO, usuario_id: USUARIO, km_atual: 50000 }]];
        if (sql.startsWith('SELECT')) return [[{ id: 7, titulo: 'Óleo' }]];
        return [{ affectedRows: 1, insertId: 1 }];
    });
}
const subidasDeKm = () => db.consultas('UPDATE veiculos SET km_atual = ? WHERE id = ? AND (km_atual IS NULL OR km_atual < ?)');

test('hodômetro: cadastro e edição do veículo aceitam km_atual (opcional)', async () => {
    banco();
    await chamar('POST', '/api/veiculos', { token, body: { modelo: 'Gol', ano: 2004, km_atual: '145000' } });
    await chamar('PUT', '/api/veiculos/100', { token, body: { modelo: 'Gol', ano: 2004 } });

    assert.equal(db.consultas('INSERT INTO veiculos')[0].params[3], 145000);
    assert.equal(db.consultas('UPDATE veiculos SET modelo')[0].params[2], null);
});

test('hodômetro: PUT /km atualiza só a quilometragem e aceita corrigir para baixo', async () => {
    banco();
    const res = await chamar('PUT', `/api/veiculos/${VEICULO}/km`, { token, body: { km_atual: 49000 } });

    assert.equal(res.status, 200);
    assert.deepEqual(db.consultas('UPDATE veiculos SET km_atual = ? WHERE id = ?')[0].params, [49000, VEICULO]);
});

test('hodômetro: KM inválido ou de veículo de outro usuário é recusado', async () => {
    banco();
    const negativo = await chamar('PUT', `/api/veiculos/${VEICULO}/km`, { token, body: { km_atual: -5 } });
    const vazio = await chamar('PUT', `/api/veiculos/${VEICULO}/km`, { token, body: {} });
    db.responder(() => [[]]);
    const deOutro = await chamar('PUT', '/api/veiculos/999/km', { token, body: { km_atual: 1000 } });

    assert.equal(negativo.status, 400);
    assert.equal(vazio.status, 400);
    assert.equal(deOutro.status, 404);
});

test('hodômetro: manutenção com KM sobe o km_atual (só se for maior)', async () => {
    banco();
    await chamar('POST', `/api/dados/${VEICULO}/manutencoes`, { token, body: { titulo: 'Óleo', data_servico: '2026-12-01', km_servico: 51000 } });

    const [subida] = subidasDeKm();
    assert.deepEqual(subida.params, [51000, String(VEICULO), 51000]);
});

test('hodômetro: manutenção sem KM não mexe no km_atual', async () => {
    banco();
    await chamar('POST', `/api/dados/${VEICULO}/manutencoes`, { token, body: { titulo: 'Lavagem', data_servico: '2026-12-01' } });
    assert.equal(subidasDeKm().length, 0);
});

test('hodômetro: concluir pendência salvando no histórico com KM também sobe o km_atual', async () => {
    banco();
    await chamar('POST', `/api/dados/${VEICULO}/pendencias/7/concluir`, {
        token, body: { salvarHistorico: true, data_servico: '2026-12-01', km_servico: 52000 }
    });
    assert.equal(subidasDeKm()[0].params[0], 52000);
});
