// B7: alterar ou excluir um registro que não existe responde 404, não "sucesso".
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, iniciar, parar, chamar, tokenDe } = require('./helpers');

before(iniciar);
after(parar);

const USUARIO = 1;
const VEICULO = 100;
const token = tokenDe(USUARIO);

// `existe`: se o registro existe quando a rota confere (SELECT id ...) depois de 0 linhas afetadas
function banco({ afetadas, existe }) {
    db.responder((sql) => {
        if (sql.startsWith('SELECT * FROM veiculos')) return [[{ id: VEICULO, usuario_id: USUARIO }]];
        if (sql.startsWith('SELECT id FROM')) return [existe ? [{ id: 1 }] : []];
        return [{ affectedRows: afetadas }];
    });
}

const corpos = {
    pendencias: { titulo: 'Pneu', prioridade: 'ALTA' },
    manutencoes: { titulo: 'Óleo', data_servico: '2026-12-01' },
    fixos: { titulo: 'Seguro', valor_padrao: 100 },
    abastecimentos: { data_abastecimento: '2026-12-01', valor: 50 }
};

for (const [recurso, body] of Object.entries(corpos)) {
    test(`B7: PUT de ${recurso} inexistente responde 404`, async () => {
        banco({ afetadas: 0, existe: false });
        const res = await chamar('PUT', `/api/dados/${VEICULO}/${recurso}/999`, { token, body });
        assert.equal(res.status, 404);
    });

    test(`B7: PUT de ${recurso} sem mudar nenhum valor continua respondendo 200`, async () => {
        banco({ afetadas: 0, existe: true });
        const res = await chamar('PUT', `/api/dados/${VEICULO}/${recurso}/1`, { token, body });
        assert.equal(res.status, 200);
    });

    test(`B7: DELETE de ${recurso} inexistente responde 404`, async () => {
        banco({ afetadas: 0, existe: false });
        const res = await chamar('DELETE', `/api/dados/${VEICULO}/${recurso}/999`, { token });
        assert.equal(res.status, 404);
    });
}

test('B7: PUT de registro existente que mudou responde 200 sem consulta extra', async () => {
    banco({ afetadas: 1, existe: true });
    const res = await chamar('PUT', `/api/dados/${VEICULO}/pendencias/1`, { token, body: corpos.pendencias });
    assert.equal(res.status, 200);
    assert.equal(db.consultas('SELECT id FROM').length, 0);
});

test('B7: veículo inexistente no PUT responde 404; com os mesmos valores responde 200', async () => {
    const corpo = { modelo: 'Gol', ano: 2004 };

    banco({ afetadas: 0, existe: false });
    const inexistente = await chamar('PUT', '/api/veiculos/999', { token, body: corpo });
    banco({ afetadas: 0, existe: true });
    const igual = await chamar('PUT', '/api/veiculos/1', { token, body: corpo });

    assert.equal(inexistente.status, 404);
    assert.equal(igual.status, 200);
});

test('B7: excluir parcela inexistente responde 404', async () => {
    banco({ afetadas: 0, existe: false });
    const res = await chamar('DELETE', `/api/veiculos/${VEICULO}/parcelas/999`, { token });
    assert.equal(res.status, 404);
});
