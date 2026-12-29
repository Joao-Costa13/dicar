const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { db, google, emails, iniciar, parar, chamar } = require('./helpers');

before(iniciar);
after(parar);
beforeEach(() => { emails.length = 0; google.payloads = {}; });

const payloadGoogle = (extra = {}) => ({ sub: 'g-123', email: 'vitima@example.com', name: 'Vítima', email_verified: true, ...extra });

// ==================== S1: vínculo com Google ====================
test('S1: conta nunca confirmada perde a senha ao ser vinculada via Google', async () => {
    google.payloads['cred-ok'] = payloadGoogle();
    db.responder((sql) => {
        if (sql.includes('WHERE google_id = ?')) return [[]];
        if (sql.includes('WHERE email = ?')) return [[{ id: 7, nome: 'Atacante', email: 'vitima@example.com', senha_hash: 'hash-do-atacante', google_id: null, verificado: 0 }]];
        if (sql.startsWith('UPDATE')) return [{ affectedRows: 1 }];
    });

    const res = await chamar('POST', '/api/auth/google', { body: { credential: 'cred-ok' } });

    assert.equal(res.status, 200);
    const [update] = db.consultas('UPDATE usuarios');
    assert.match(update.sql, /senha_hash = NULL/);
    assert.match(update.sql, /codigo_verificacao = NULL/);
    assert.deepEqual(update.params, ['g-123', 7]);
});

test('S1: conta já verificada mantém a senha e só ganha o google_id', async () => {
    google.payloads['cred-ok'] = payloadGoogle();
    db.responder((sql) => {
        if (sql.includes('WHERE google_id = ?')) return [[]];
        if (sql.includes('WHERE email = ?')) return [[{ id: 8, nome: 'Dono', email: 'vitima@example.com', senha_hash: 'hash-do-dono', google_id: null, verificado: 1 }]];
        if (sql.startsWith('UPDATE')) return [{ affectedRows: 1 }];
    });

    const res = await chamar('POST', '/api/auth/google', { body: { credential: 'cred-ok' } });

    assert.equal(res.status, 200);
    const [update] = db.consultas('UPDATE usuarios');
    assert.doesNotMatch(update.sql, /senha_hash/);
    assert.deepEqual(update.params, ['g-123', 8]);
});

test('S1: e-mail não verificado pelo Google é recusado sem tocar no banco', async () => {
    google.payloads['cred-nv'] = payloadGoogle({ email_verified: false });
    db.responder(() => { throw new Error('não deveria consultar'); });

    const res = await chamar('POST', '/api/auth/google', { body: { credential: 'cred-nv' } });

    assert.equal(res.status, 401);
    assert.equal(db.chamadas.length, 0);
});

test('S1: e-mail já vinculado a outro google_id é recusado', async () => {
    google.payloads['cred-ok'] = payloadGoogle();
    db.responder((sql) => {
        if (sql.includes('WHERE google_id = ?')) return [[]];
        if (sql.includes('WHERE email = ?')) return [[{ id: 9, email: 'vitima@example.com', google_id: 'g-outro', verificado: 1 }]];
    });

    const res = await chamar('POST', '/api/auth/google', { body: { credential: 'cred-ok' } });

    assert.equal(res.status, 401);
    assert.equal(db.consultas('UPDATE').length, 0);
});

// ==================== S3: redirect do Google ====================
test('S3: redirect sem g_csrf_token volta com erro e não autentica', async () => {
    google.payloads['cred-ok'] = payloadGoogle();
    // Banco e Google aceitariam o login: só a checagem de CSRF pode barrar
    db.responder((sql) => {
        if (sql.includes('FROM usuarios WHERE')) return [[{ id: 10, nome: 'Vítima', email: 'vitima@example.com', google_id: 'g-123', verificado: 1 }]];
    });

    const res = await chamar('POST', '/api/auth/google-redirect', { form: { credential: 'cred-ok', g_csrf_token: 'abc' } });

    assert.equal(res.status, 302);
    assert.match(res.location, /erro_google=/);
    assert.doesNotMatch(res.location, /google_token/);
});

test('S3: redirect com CSRF válido entrega o token no fragmento, nunca na query', async () => {
    google.payloads['cred-ok'] = payloadGoogle();
    db.responder((sql) => {
        if (sql.includes('WHERE google_id = ?')) return [[{ id: 10, nome: 'Vítima', email: 'vitima@example.com', google_id: 'g-123', verificado: 1 }]];
    });

    const res = await chamar('POST', '/api/auth/google-redirect', {
        form: { credential: 'cred-ok', g_csrf_token: 'abc' },
        cookie: 'outro=1; g_csrf_token=abc'
    });

    assert.equal(res.status, 302);
    assert.match(res.location, /^\/index\.html#google_token=/);
    assert.doesNotMatch(res.location, /\?/);
});

// ==================== S4: e-mail e nome ====================
test('S4: nome com HTML é escapado no e-mail e o e-mail tem versão texto', async () => {
    db.responder((sql) => {
        if (sql.startsWith('SELECT')) return [[]];
        return [{ affectedRows: 1, insertId: 1 }];
    });

    const res = await chamar('POST', '/api/auth/cadastro', {
        body: { nome: '<a href="https://golpe.example">Clique</a>', email: 'novo@example.com', senha: 'Senha@123' }
    });

    assert.equal(res.status, 200);
    assert.equal(emails.length, 1);
    assert.doesNotMatch(emails[0].html, /<a href/);
    assert.match(emails[0].html, /&lt;a href=&quot;/);
    assert.ok(emails[0].text, 'deve ter versão texto puro');
    assert.equal(emails[0].headers['Auto-Submitted'], 'auto-generated');
});

test('S4: nome com mais de 100 caracteres é recusado', async () => {
    db.responder(() => { throw new Error('não deveria consultar'); });

    const res = await chamar('POST', '/api/auth/cadastro', {
        body: { nome: 'a'.repeat(101), email: 'novo@example.com', senha: 'Senha@123' }
    });

    assert.equal(res.status, 400);
});

// ==================== Login tradicional ====================
test('login com senha errada responde 401 e com senha certa devolve token', async () => {
    const hash = await bcrypt.hash('Senha@123', 4);
    db.responder(() => [[{ id: 11, nome: 'Ana', email: 'ana@example.com', senha_hash: hash, verificado: 1 }]]);

    const errado = await chamar('POST', '/api/auth/login', { body: { email: 'ana@example.com', senha: 'Errada@123' } });
    const certo = await chamar('POST', '/api/auth/login', { body: { email: 'ana@example.com', senha: 'Senha@123' } });

    assert.equal(errado.status, 401);
    assert.equal(certo.status, 200);
    assert.ok(certo.json.token);
});

// ==================== A7: e-mail normalizado ====================
test('A7: login com e-mail em maiúsculas e espaços busca o e-mail normalizado', async () => {
    db.responder(() => [[]]);

    await chamar('POST', '/api/auth/login', { body: { email: '  Ana.Silva@Example.COM ', senha: 'Senha@123' } });

    assert.deepEqual(db.consultas('FROM usuarios WHERE email = ?')[0].params, ['ana.silva@example.com']);
});

test('A7: e-mail vindo do Google também é normalizado antes de buscar e de gravar', async () => {
    google.payloads['cred-maiusc'] = payloadGoogle({ email: 'Vitima@Example.com' });
    db.responder((sql) => {
        if (sql.startsWith('SELECT')) return [[]];
        return [{ insertId: 20 }];
    });

    const res = await chamar('POST', '/api/auth/google', { body: { credential: 'cred-maiusc' } });

    assert.equal(res.status, 200);
    assert.deepEqual(db.consultas('WHERE email = ?')[0].params, ['vitima@example.com']);
    assert.equal(db.consultas('INSERT INTO usuarios')[0].params[1], 'vitima@example.com');
});
