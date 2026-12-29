// A4: tratamento central de erros e validação de entrada.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, iniciar, parar, chamar, tokenDe } = require('./helpers');
const { r, aplicar, ErroValidacao } = require('../server/validacao');

before(iniciar);
after(parar);

const USUARIO = 1;
const VEICULO = 100;

// Banco onde o veículo 100 é do usuário 1 e todo INSERT/UPDATE dá certo
function bancoOk() {
    db.responder((sql) => {
        if (sql.startsWith('SELECT * FROM veiculos')) return [[{ id: VEICULO, usuario_id: USUARIO }]];
        if (sql.startsWith('SELECT')) return [[]];
        return [{ affectedRows: 1, insertId: 1 }];
    });
}

// Manda a requisição e garante que ela foi barrada antes de gravar qualquer coisa
async function esperarRecusa(metodo, rota, body, trechoErro) {
    bancoOk();
    const res = await chamar(metodo, rota, { token: tokenDe(USUARIO), body });
    assert.equal(res.status, 400, `esperava 400, veio ${res.status}: ${res.texto}`);
    if (trechoErro) assert.match(res.json.erro, trechoErro);
    assert.equal(db.chamadas.filter(c => /^(INSERT|UPDATE|DELETE)/.test(c.sql)).length, 0, 'nada deveria ser gravado');
}

// ==================== Erros centralizados ====================
test('rota /api desconhecida responde 404 em JSON', async () => {
    const res = await chamar('GET', '/api/nao-existe');
    assert.equal(res.status, 404);
    assert.equal(res.json.erro, 'Rota não encontrada.');
});

test('JSON malformado responde 400 em JSON', async () => {
    const res = await chamar('POST', '/api/auth/login', { bruto: '{"email": "a@example.com",' });
    assert.equal(res.status, 400);
    assert.equal(res.json.erro, 'Corpo da requisição inválido.');
});

test('falha inesperada no banco responde 500 em JSON, sem stack trace', async () => {
    db.responder((sql) => {
        if (sql.startsWith('SELECT * FROM veiculos')) return [[{ id: VEICULO, usuario_id: USUARIO }]];
        throw new Error('conexão perdida com o TiDB');
    });

    const res = await chamar('GET', `/api/dados/${VEICULO}/pendencias`, { token: tokenDe(USUARIO) });

    assert.equal(res.status, 500);
    assert.equal(res.json.erro, 'Erro interno. Tente novamente em instantes.');
    assert.doesNotMatch(res.texto, /TiDB|at .*\.js/);
});

test('verificar e-mail sem código responde 400 (antes era 500)', async () => {
    db.responder(() => { throw new Error('não deveria consultar'); });
    const semCodigo = await chamar('POST', '/api/auth/verificar-email', { body: { email: 'a@example.com' } });
    const codigoRuim = await chamar('POST', '/api/auth/verificar-email', { body: { email: 'a@example.com', codigo: '12ab' } });
    assert.equal(semCodigo.status, 400);
    assert.match(semCodigo.json.erro, /codigo/);
    assert.equal(codigoRuim.status, 400);
    assert.match(codigoRuim.json.erro, /6 dígitos/);
});

test('login com e-mail inválido responde 400 sem consultar o banco', async () => {
    db.responder(() => { throw new Error('não deveria consultar'); });
    const res = await chamar('POST', '/api/auth/login', { body: { email: 'nao-e-email', senha: 'x' } });
    assert.equal(res.status, 400);
});

// ==================== Validação dos dados do carro ====================
test('link javascript: é recusado', () =>
    esperarRecusa('POST', `/api/dados/${VEICULO}/manutencoes`,
        { titulo: 'Óleo', data_servico: '2026-12-01', link_comprovante: 'javascript:alert(1)' }, /link/));

test('prioridade fora da lista é recusada', () =>
    esperarRecusa('POST', `/api/dados/${VEICULO}/pendencias`, { titulo: 'Pneu', prioridade: 'URGENTISSIMA' }, /prioridade/));

test('título vazio ou só com espaços é recusado', () =>
    esperarRecusa('POST', `/api/dados/${VEICULO}/pendencias`, { titulo: '   ' }, /titulo/));

test('título maior que a coluna é recusado', () =>
    esperarRecusa('POST', `/api/dados/${VEICULO}/pendencias`, { titulo: 'x'.repeat(121) }, /120/));

test('valor negativo é recusado', () =>
    esperarRecusa('POST', `/api/dados/${VEICULO}/abastecimentos`, { data_abastecimento: '2026-12-01', valor: -50 }, /valor/));

test('dia de vencimento 45 é recusado', () =>
    esperarRecusa('POST', `/api/dados/${VEICULO}/fixos`, { titulo: 'Seguro', valor_padrao: 100, dia_vencimento: 45 }, /dia_vencimento/));

test('data inexistente (30/02) é recusada', () =>
    esperarRecusa('POST', `/api/dados/${VEICULO}/abastecimentos`, { data_abastecimento: '2026-02-30', valor: 50 }, /data/));

test('concluir pendência para o histórico exige a data do serviço', () =>
    esperarRecusa('POST', `/api/dados/${VEICULO}/pendencias/1/concluir`, { salvarHistorico: true }, /data_servico/));

test('mês inválido nos custos responde 400', async () => {
    bancoOk();
    const res = await chamar('GET', `/api/dados/${VEICULO}/custos/2026-13`, { token: tokenDe(USUARIO) });
    assert.equal(res.status, 400);
});

test('campos opcionais vazios do formulário viram null/0, como antes', async () => {
    bancoOk();
    const res = await chamar('POST', `/api/dados/${VEICULO}/manutencoes`, {
        token: tokenDe(USUARIO),
        body: { titulo: '  Troca de óleo  ', data_servico: '2026-12-01', valor: '', valor_mao_obra: 0, km_servico: '', km_proxima: null, data_proxima: null, link_comprovante: null }
    });

    assert.equal(res.status, 201);
    const [insert] = db.consultas('INSERT INTO manutencoes');
    assert.deepEqual(insert.params, [String(VEICULO), 'Troca de óleo', '2026-12-01', null, null, null, 0, 0, null]);
});

test('veículo enviado como o formulário envia (números em texto) é aceito e convertido', async () => {
    bancoOk();
    const res = await chamar('POST', '/api/veiculos', {
        token: tokenDe(USUARIO),
        body: { modelo: 'VW Gol G3', ano: '2004', financiado: false, valor_total_financiado: '', valor_parcela_base: '', parcelas_totais: '' }
    });

    assert.equal(res.status, 201);
    assert.deepEqual(db.consultas('INSERT INTO veiculos')[0].params, [USUARIO, 'VW Gol G3', 2004, null, false, 0, 0, 0]);
});

// ==================== Regras isoladas ====================
test('regras: dinheiro arredonda para centavos e link aceita http(s)', () => {
    const dados = aplicar({ v: r.dinheiro(), l: r.link() }, { v: '10.005', l: 'https://drive.google.com/x' });
    assert.equal(dados.v, 10.01);
    assert.equal(dados.l, 'https://drive.google.com/x');
    assert.throws(() => aplicar({ l: r.link() }, { l: 'data:text/html,oi' }), ErroValidacao);
});

test('regras: senha não sofre trim', () => {
    assert.equal(aplicar({ s: r.senha() }, { s: ' Senha@123 ' }).s, ' Senha@123 ');
});
