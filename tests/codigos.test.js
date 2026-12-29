// S5: códigos de verificação (geração, hash, tentativas, tipo) e rate limit.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { db, emails, iniciar, parar, chamar } = require('./helpers');

before(iniciar);
after(parar);
beforeEach(() => { emails.length = 0; });

const sha256 = (t) => crypto.createHash('sha256').update(t).digest('hex');

// Usuário com um código pendente; `estado` é alterado pelos UPDATEs simulados
function bancoComCodigo(estado) {
    db.responder((sql, params) => {
        if (sql.includes('codigo_no_prazo')) {
            // Se a query deixar de filtrar pelo tipo, o banco devolve o usuário de qualquer jeito
            const filtraTipo = sql.includes('codigo_tipo = ?');
            const bate = params[0] === estado.email && (!filtraTipo || params[1] === estado.codigo_tipo);
            return [bate ? [{ ...estado, codigo_no_prazo: estado.no_prazo ? 1 : 0 }] : []];
        }
        if (sql.startsWith('UPDATE usuarios SET codigo_tentativas = codigo_tentativas + 1')) {
            if (estado.codigo_tentativas >= params[1]) return [{ affectedRows: 0 }];
            estado.codigo_tentativas++;
            return [{ affectedRows: 1 }];
        }
        if (sql.startsWith('UPDATE')) return [{ affectedRows: 1 }];
        return [[]];
    });
}

const pendente = (extra = {}) => ({
    id: 3, nome: 'Ana', email: 'ana@example.com', verificado: 0,
    codigo_verificacao: sha256('123456'), codigo_tipo: 'CADASTRO', codigo_tentativas: 0, no_prazo: true, ...extra
});

// ==================== Geração ====================
test('S5: código é gravado só como hash SHA-256 e enviado em claro apenas no e-mail', async () => {
    db.responder((sql) => sql.startsWith('SELECT') ? [[]] : [{ affectedRows: 1, insertId: 1 }]);

    const res = await chamar('POST', '/api/auth/cadastro', { body: { nome: 'Ana', email: 'ana@example.com', senha: 'Senha@123' } });

    assert.equal(res.status, 200);
    const codigoEnviado = emails[0].text.match(/\b(\d{6})\b/)[1];
    const [insert] = db.consultas('INSERT INTO usuarios');
    const gravado = insert.params[3];
    assert.match(gravado, /^[0-9a-f]{64}$/);
    assert.equal(gravado, sha256(codigoEnviado));
    assert.match(insert.sql, /'CADASTRO', 0,/);
    assert.ok(!insert.params.includes(codigoEnviado), 'o código em claro não pode ir para o banco');
});

test('S5: recuperação de senha grava código do tipo RESET com tentativas zeradas', async () => {
    db.responder((sql) => sql.startsWith('SELECT') ? [[{ id: 3, nome: 'Ana' }]] : [{ affectedRows: 1 }]);

    await chamar('POST', '/api/auth/esqueci-senha', { body: { email: 'ana@example.com' } });

    const [update] = db.consultas('UPDATE usuarios');
    assert.match(update.sql, /codigo_tipo = 'RESET', codigo_tentativas = 0/);
    assert.match(update.params[0], /^[0-9a-f]{64}$/);
});

// ==================== Conferência ====================
test('S5: código certo confirma o cadastro e limpa todos os campos de código', async () => {
    const estado = pendente();
    bancoComCodigo(estado);

    const res = await chamar('POST', '/api/auth/verificar-email', { body: { email: 'ana@example.com', codigo: '123456' } });

    assert.equal(res.status, 200);
    assert.ok(res.json.token);
    const final = db.consultas('UPDATE usuarios SET verificado = TRUE')[0];
    assert.match(final.sql, /codigo_verificacao = NULL, codigo_tipo = NULL, codigo_tentativas = 0/);
});

test('S5: código errado consome uma tentativa e é recusado', async () => {
    const estado = pendente();
    bancoComCodigo(estado);

    const res = await chamar('POST', '/api/auth/verificar-email', { body: { email: 'ana@example.com', codigo: '000000' } });

    assert.equal(res.status, 400);
    assert.equal(estado.codigo_tentativas, 1);
    assert.equal(db.consultas('SET verificado = TRUE').length, 0);
});

test('S5: depois de 5 erros nem o código certo é aceito', async () => {
    const estado = pendente();
    bancoComCodigo(estado);

    for (let i = 0; i < 5; i++) {
        await chamar('POST', '/api/auth/verificar-email', { body: { email: 'ana@example.com', codigo: '00000' + i } });
    }
    const certo = await chamar('POST', '/api/auth/verificar-email', { body: { email: 'ana@example.com', codigo: '123456' } });

    assert.equal(certo.status, 400);
    assert.equal(estado.codigo_tentativas, 5);
});

test('S5: código de cadastro não serve para redefinir senha', async () => {
    bancoComCodigo(pendente({ codigo_tipo: 'CADASTRO' }));

    const res = await chamar('POST', '/api/auth/redefinir-senha', { body: { email: 'ana@example.com', codigo: '123456', novaSenha: 'Nova@1234' } });

    assert.equal(res.status, 400);
    assert.equal(db.consultas('senha_hash = ?').length, 0);
});

test('S5: código vencido é recusado sem consumir tentativa', async () => {
    const estado = pendente({ no_prazo: false });
    bancoComCodigo(estado);

    const res = await chamar('POST', '/api/auth/verificar-email', { body: { email: 'ana@example.com', codigo: '123456' } });

    assert.equal(res.status, 400);
    assert.equal(estado.codigo_tentativas, 0);
});

test('S5: código pendente no formato antigo (texto puro) é recusado sem erro', async () => {
    bancoComCodigo(pendente({ codigo_verificacao: '123456' }));

    const res = await chamar('POST', '/api/auth/verificar-email', { body: { email: 'ana@example.com', codigo: '123456' } });

    assert.equal(res.status, 400);
});

test('S5: código certo de RESET redefine a senha', async () => {
    bancoComCodigo(pendente({ codigo_tipo: 'RESET', verificado: 1 }));

    const res = await chamar('POST', '/api/auth/redefinir-senha', { body: { email: 'ana@example.com', codigo: '123456', novaSenha: 'Nova@1234' } });

    assert.equal(res.status, 200);
    assert.match(db.consultas('SET senha_hash = ?')[0].sql, /codigo_tipo = NULL/);
});

// ==================== Rate limit ====================
test('S5: no máximo 5 códigos por hora para o mesmo e-mail', async () => {
    db.responder((sql) => sql.startsWith('SELECT') ? [[{ id: 3, nome: 'Ana' }]] : [{ affectedRows: 1 }]);

    const status = [];
    for (let i = 0; i < 6; i++) {
        status.push((await chamar('POST', '/api/auth/esqueci-senha', { body: { email: i % 2 ? 'ANA@example.com' : 'ana@example.com' } })).status);
    }

    assert.deepEqual(status, [200, 200, 200, 200, 200, 429]);
    assert.equal(emails.length, 5);
});

test('S5: no máximo 15 tentativas de login por IP a cada 15 minutos', async () => {
    db.responder(() => [[]]);

    let ultima;
    for (let i = 0; i < 16; i++) {
        ultima = await chamar('POST', '/api/auth/login', { body: { email: `u${i}@example.com`, senha: 'x' } });
    }

    assert.equal(ultima.status, 429);
    assert.match(ultima.json.erro, /Aguarde 15 minutos/);
});

test('S5: se a tabela do rate limit falhar, o login continua funcionando', async () => {
    db.responder(() => [[]]);
    db.rateLimitFalhando = true;

    const res = await chamar('POST', '/api/auth/login', { body: { email: 'ana@example.com', senha: 'x' } });

    assert.equal(res.status, 401);
});
