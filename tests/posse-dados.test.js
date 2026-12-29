// Garante que um usuário só acessa dados dos próprios veículos (IDOR).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, iniciar, parar, chamar, tokenDe } = require('./helpers');

before(iniciar);
after(parar);

const USUARIO = 1;
const MEU_VEICULO = 100;

// Simula: o veículo 100 é do usuário 1; qualquer outro veículo não é.
function bancoComDono(outras = () => [[]]) {
    db.responder((sql, params) => {
        if (sql.startsWith('SELECT * FROM veiculos WHERE id = ? AND usuario_id = ?')) {
            const meu = Number(params[0]) === MEU_VEICULO && params[1] === USUARIO;
            return [meu ? [{ id: MEU_VEICULO, usuario_id: USUARIO, valor_total_financiado: '1000.00' }] : []];
        }
        return outras(sql, params);
    });
}

test('sem token responde 401 e com token inválido responde 403', async () => {
    db.responder(() => { throw new Error('não deveria consultar'); });

    const semToken = await chamar('GET', `/api/dados/${MEU_VEICULO}/pendencias`);
    const tokenRuim = await chamar('GET', `/api/dados/${MEU_VEICULO}/pendencias`, { token: 'abc.def.ghi' });

    assert.equal(semToken.status, 401);
    assert.equal(tokenRuim.status, 403);
});

// A3: todas as rotas com :veiculoId passam pela mesma checagem de dono
const ROTAS_DO_VEICULO = [
    ['GET', '/api/dados/999/pendencias'],
    ['POST', '/api/dados/999/pendencias'],
    ['PUT', '/api/dados/999/pendencias/1'],
    ['POST', '/api/dados/999/pendencias/1/concluir'],
    ['DELETE', '/api/dados/999/pendencias/1'],
    ['GET', '/api/dados/999/manutencoes'],
    ['POST', '/api/dados/999/manutencoes'],
    ['PUT', '/api/dados/999/manutencoes/1'],
    ['DELETE', '/api/dados/999/manutencoes/1'],
    ['GET', '/api/dados/999/custos/2026-12'],
    ['POST', '/api/dados/999/fixos'],
    ['PUT', '/api/dados/999/fixos/1'],
    ['DELETE', '/api/dados/999/fixos/1'],
    ['POST', '/api/dados/999/fixos/1/pagar'],
    ['DELETE', '/api/dados/999/pagamentos-fixos/1'],
    ['POST', '/api/dados/999/abastecimentos'],
    ['PUT', '/api/dados/999/abastecimentos/1'],
    ['DELETE', '/api/dados/999/abastecimentos/1'],
    ['GET', '/api/dados/999/consumo'],
    ['GET', '/api/dados/999/lembretes'],
    ['GET', '/api/dados/999/relatorio/2026'],
    ['GET', '/api/dados/999/extrato.csv'],
    ['GET', '/api/dados/999/extrato.xlsx'],
    ['GET', '/api/dados/999/resumo/2026-12'],
    ['PUT', '/api/veiculos/999/km'],
    ['GET', '/api/veiculos/999/financiamento'],
    ['POST', '/api/veiculos/999/parcelas'],
    ['DELETE', '/api/veiculos/999/parcelas/1']
];

for (const [metodo, rota] of ROTAS_DO_VEICULO) {
    test(`A3: ${metodo} ${rota} com veículo de outro usuário responde 404 sem tocar nos dados`, async () => {
        bancoComDono(() => { throw new Error('não deveria consultar'); });

        const res = await chamar(metodo, rota, { token: tokenDe(USUARIO), body: metodo === 'GET' ? undefined : {} });

        assert.equal(res.status, 404);
        assert.equal(db.chamadas.length, 1, 'só a checagem de dono deve rodar');
    });
}

test('A3: financiamento usa o veículo carregado pela checagem de dono', async () => {
    bancoComDono((sql) => {
        if (sql.startsWith('SELECT * FROM parcelas_pagas')) return [[{ valor_pago: '250.00' }]];
    });

    const res = await chamar('GET', `/api/veiculos/${MEU_VEICULO}/financiamento`, { token: tokenDe(USUARIO) });

    assert.equal(res.status, 200);
    assert.equal(res.json.totalPago, 250);
    assert.equal(res.json.restante, 750);
    assert.equal(db.chamadas.length, 2);
});

// ==================== S2: pagamentos de despesas fixas ====================
test('S2: pagar despesa fixa que não é do veículo responde 404 e não insere', async () => {
    bancoComDono((sql) => {
        if (sql.startsWith('SELECT id FROM despesas_fixas')) return [[]];
        throw new Error('não deveria inserir');
    });

    const res = await chamar('POST', `/api/dados/${MEU_VEICULO}/fixos/555/pagar`, {
        token: tokenDe(USUARIO),
        body: { mes_ano: '2026-12', valor_pago: 100, data_pagamento: '2026-12-10' }
    });

    assert.equal(res.status, 404);
    assert.deepEqual(db.consultas('SELECT id FROM despesas_fixas')[0].params, ['555', String(MEU_VEICULO)]);
    assert.equal(db.consultas('INSERT').length, 0);
});

test('S2: pagar duas vezes no mesmo mês responde 400 com mensagem clara', async () => {
    bancoComDono((sql) => {
        if (sql.startsWith('SELECT id FROM despesas_fixas')) return [[{ id: 5 }]];
        if (sql.startsWith('INSERT')) throw Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });
    });

    const res = await chamar('POST', `/api/dados/${MEU_VEICULO}/fixos/5/pagar`, {
        token: tokenDe(USUARIO),
        body: { mes_ano: '2026-12', valor_pago: 100, data_pagamento: '2026-12-10' }
    });

    assert.equal(res.status, 400);
    assert.match(res.json.erro, /já foi paga/);
});

test('S2: desfazer pagamento filtra pelo veículo e responde 404 quando não é dele', async () => {
    bancoComDono((sql) => {
        if (sql.startsWith('DELETE')) return [{ affectedRows: 0 }];
    });

    const res = await chamar('DELETE', `/api/dados/${MEU_VEICULO}/pagamentos-fixos/777`, { token: tokenDe(USUARIO) });

    assert.equal(res.status, 404);
    const [del] = db.consultas('DELETE');
    assert.match(del.sql, /JOIN despesas_fixas df/);
    assert.match(del.sql, /df\.veiculo_id = \?/);
    assert.deepEqual(del.params, ['777', String(MEU_VEICULO)]);
});

// ==================== Rotas de veículos ====================
test('alterar e excluir veículo sempre filtram pelo usuário do token', async () => {
    db.responder(() => [{ affectedRows: 0 }]);
    const token = tokenDe(USUARIO);

    await chamar('PUT', '/api/veiculos/999', { token, body: { modelo: 'X', ano: 2020 } });
    const del = await chamar('DELETE', '/api/veiculos/999', { token });

    for (const c of db.chamadas) {
        assert.match(c.sql, /AND usuario_id = \?$/);
        assert.equal(c.params[c.params.length - 1], USUARIO);
    }
    assert.equal(del.status, 404);
});
