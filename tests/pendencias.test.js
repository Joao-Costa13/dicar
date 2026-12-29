// B6: concluir pendência é atômico (transação + trava da linha).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, iniciar, parar, chamar, tokenDe } = require('./helpers');

before(iniciar);
after(parar);

const USUARIO = 1;
const VEICULO = 100;
const ROTA = `/api/dados/${VEICULO}/pendencias/7/concluir`;
const comHistorico = { salvarHistorico: true, data_servico: '2026-12-20', valor: '150' };

// `falharEm`: trecho de SQL que deve lançar erro (simula queda no meio da operação)
function banco({ pendenciaExiste = true, falharEm = null } = {}) {
    db.responder((sql) => {
        if (falharEm && sql.includes(falharEm)) throw new Error('falha simulada');
        if (sql.startsWith('SELECT * FROM veiculos')) return [[{ id: VEICULO, usuario_id: USUARIO }]];
        if (sql.startsWith('SELECT * FROM pendencias')) return [pendenciaExiste ? [{ id: 7, titulo: "Troca d'óleo" }] : []];
        return [{ affectedRows: 1, insertId: 1 }];
    });
}

// Sequência de comandos (duas primeiras palavras), sem a checagem de dono do veículo, que vem antes
const sequencia = () => db.chamadas.slice(1).map(c => c.sql.split(' ').slice(0, 2).join(' '));

test('B6: com histórico, grava a manutenção e apaga a pendência na mesma transação', async () => {
    banco();

    const res = await chamar('POST', ROTA, { token: tokenDe(USUARIO), body: comHistorico });

    assert.equal(res.status, 200);
    assert.deepEqual(sequencia(), ['BEGIN', 'SELECT *', 'INSERT INTO', 'DELETE FROM', 'COMMIT', 'RELEASE']);
    assert.match(db.consultas('FROM pendencias WHERE id = ? AND veiculo_id = ?')[0].sql, /FOR UPDATE$/);
    assert.equal(db.consultas('INSERT INTO manutencoes')[0].params[1], "Troca d'óleo");
});

test('B6: sem histórico, só apaga a pendência', async () => {
    banco();

    const res = await chamar('POST', ROTA, { token: tokenDe(USUARIO), body: { salvarHistorico: false } });

    assert.equal(res.status, 200);
    assert.deepEqual(sequencia(), ['BEGIN', 'SELECT *', 'DELETE FROM', 'COMMIT', 'RELEASE']);
});

test('B6: se apagar a pendência falhar, a manutenção já inserida é desfeita', async () => {
    banco({ falharEm: 'DELETE FROM pendencias' });

    const res = await chamar('POST', ROTA, { token: tokenDe(USUARIO), body: comHistorico });

    assert.equal(res.status, 500);
    assert.deepEqual(sequencia(), ['BEGIN', 'SELECT *', 'INSERT INTO', 'DELETE FROM', 'ROLLBACK', 'RELEASE']);
});

test('B6: pendência já concluída (ex.: clique duplo) responde 404 sem gravar nada', async () => {
    banco({ pendenciaExiste: false });

    const res = await chamar('POST', ROTA, { token: tokenDe(USUARIO), body: comHistorico });

    assert.equal(res.status, 404);
    assert.deepEqual(sequencia(), ['BEGIN', 'SELECT *', 'ROLLBACK', 'RELEASE']);
});
