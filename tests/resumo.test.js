// B5: resumo de gastos do mês com todas as categorias.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, iniciar, parar, chamar, tokenDe } = require('./helpers');

before(iniciar);
after(parar);

const USUARIO = 1;
const VEICULO = 100;

function banco(totais) {
    db.responder((sql) => {
        if (sql.startsWith('SELECT * FROM veiculos')) {
            return [[{ id: VEICULO, usuario_id: USUARIO }]];
        }
        return [[totais]];
    });
}

test('B5: soma combustível, fixos pagos, manutenções (com mão de obra) e parcelas', async () => {
    banco({ combustivel: '300.50', fixos: '150.00', manutencoes: '420.00', parcelas: '899.90' });

    const res = await chamar('GET', `/api/dados/${VEICULO}/resumo/2026-12`, { token: tokenDe(USUARIO) });

    assert.equal(res.status, 200);
    assert.deepEqual(res.json, {
        mes: '2026-12',
        total: 1770.4,
        categorias: { combustivel: 300.5, fixos: 150, manutencoes: 420, parcelas: 899.9 }
    });
    const [consulta] = db.consultas('FROM abastecimentos');
    assert.match(consulta.sql, /SUM\(valor \+ COALESCE\(valor_mao_obra, 0\)\)/);
});

test('B5: o intervalo do mês vira o ano corretamente em dezembro', async () => {
    banco({ combustivel: '0', fixos: '0', manutencoes: '0', parcelas: '0' });

    await chamar('GET', `/api/dados/${VEICULO}/resumo/2026-12`, { token: tokenDe(USUARIO) });

    const params = db.consultas('FROM abastecimentos')[0].params;
    assert.deepEqual(params.slice(0, 3), [String(VEICULO), '2026-12-01', '2027-01-01']);
    assert.deepEqual(params.slice(3, 5), [String(VEICULO), '2026-12']);
});

test('B5: mês sem gastos devolve total zero', async () => {
    banco({ combustivel: '0', fixos: '0', manutencoes: '0', parcelas: '0' });

    const res = await chamar('GET', `/api/dados/${VEICULO}/resumo/2027-02`, { token: tokenDe(USUARIO) });

    assert.equal(res.json.total, 0);
    assert.deepEqual(db.consultas('FROM abastecimentos')[0].params.slice(1, 3), ['2027-02-01', '2027-03-01']);
});

test('B5: mês inválido responde 400 e veículo de outro usuário responde 404', async () => {
    banco({});
    const invalido = await chamar('GET', `/api/dados/${VEICULO}/resumo/2026-13`, { token: tokenDe(USUARIO) });
    db.responder(() => [[]]);
    const deOutro = await chamar('GET', '/api/dados/999/resumo/2026-12', { token: tokenDe(USUARIO) });

    assert.equal(invalido.status, 400);
    assert.equal(deOutro.status, 404);
});
