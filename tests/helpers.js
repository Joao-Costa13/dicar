// Infraestrutura de testes: carrega o app real com banco, Google e e-mail simulados.
// Nada aqui conecta em banco, no Google ou em servidor SMTP.
const path = require('path');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'segredo-de-teste';
process.env.GOOGLE_CLIENT_ID = 'client-id-de-teste';
process.env.EMAIL_USER = 'dicar@example.com';
process.env.EMAIL_PASS = 'senha-de-teste';

// ---------- Banco simulado ----------
// Cada teste define `db.responder((sql, params) => resultado)` e pode inspecionar `db.chamadas`.
// A tabela rate_limits tem uma simulação própria em memória, que zera a cada db.responder()
// e não aparece em `db.chamadas`.
const db = {
    chamadas: [],
    rateLimits: new Map(),
    rateLimitFalhando: false,
    handler: () => { throw new Error('Consulta inesperada no banco simulado'); },
    responder(fn) { this.handler = fn; this.chamadas = []; this.rateLimits.clear(); this.rateLimitFalhando = false; },
    async query(sql, params = []) {
        const sqlLimpo = sql.replace(/\s+/g, ' ').trim();
        if (sqlLimpo.includes('rate_limits')) return this.rateLimit(sqlLimpo, params);
        this.chamadas.push({ sql: sqlLimpo, params });
        return this.handler(sqlLimpo, params);
    },
    rateLimit(sql, params) {
        if (this.rateLimitFalhando) throw new Error('rate_limits indisponível (simulado)');
        const agora = Date.now() / 1000;
        if (sql.startsWith('INSERT')) {
            const [chave, janela] = params;
            const atual = this.rateLimits.get(chave);
            if (!atual || atual.expira <= agora) this.rateLimits.set(chave, { total: 1, expira: agora + janela });
            else atual.total++;
            return [{ affectedRows: 1 }];
        }
        if (sql.startsWith('SELECT')) {
            const atual = this.rateLimits.get(params[0]);
            return [[{ total: atual.total, expira: atual.expira }]];
        }
        if (sql.startsWith('UPDATE')) {
            const atual = this.rateLimits.get(params[0]);
            if (atual) atual.total = Math.max(atual.total - 1, 0);
            return [{ affectedRows: atual ? 1 : 0 }];
        }
        if (sql.startsWith('DELETE') && sql.includes('chave = ?')) this.rateLimits.delete(params[0]);
        return [{ affectedRows: 0 }];
    },
    consultas(trecho) { return this.chamadas.filter(c => c.sql.includes(trecho)); },
    // Conexão dedicada (transações): as consultas passam pelo mesmo handler e
    // BEGIN/COMMIT/ROLLBACK/RELEASE aparecem em `db.chamadas`
    async getConnection() {
        const registrar = (sql) => { this.chamadas.push({ sql, params: [] }); };
        return {
            query: (sql, params) => this.query(sql, params),
            beginTransaction: async () => registrar('BEGIN'),
            commit: async () => registrar('COMMIT'),
            rollback: async () => registrar('ROLLBACK'),
            release: () => registrar('RELEASE')
        };
    }
};
const dbPath = require.resolve('../server/config/db.js');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: db };

// ---------- Google simulado ----------
// O "credential" enviado no teste é a chave de um payload registrado em `google.payloads`.
const { OAuth2Client } = require('google-auth-library');
const google = { payloads: {} };
OAuth2Client.prototype.verifyIdToken = async function ({ idToken }) {
    const payload = google.payloads[idToken];
    if (!payload) throw new Error('Token Google inválido (simulado)');
    return { getPayload: () => payload };
};

// ---------- E-mail simulado ----------
const nodemailer = require('nodemailer');
const emails = [];
nodemailer.createTransport = () => ({ sendMail: async (msg) => { emails.push(msg); } });

// Silencia os console.error esperados das rotas durante os testes
console.error = () => {};

const app = require('../api/index.js');

// ---------- Servidor HTTP ----------
let servidor;
let base;
async function iniciar() {
    await new Promise(resolve => { servidor = app.listen(0, resolve); });
    base = `http://127.0.0.1:${servidor.address().port}`;
}
async function parar() {
    await new Promise(resolve => servidor.close(resolve));
}

async function chamar(metodo, rota, { body, token, form, cookie, bruto } = {}) {
    const headers = {};
    let corpo;
    if (bruto !== undefined) {
        // Texto enviado como está, declarado como JSON (para testar JSON malformado)
        headers['Content-Type'] = 'application/json';
        corpo = bruto;
    } else if (form) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
        corpo = new URLSearchParams(form).toString();
    } else if (body) {
        headers['Content-Type'] = 'application/json';
        corpo = JSON.stringify(body);
    }
    if (token) headers['Authorization'] = 'Bearer ' + token;
    if (cookie) headers['Cookie'] = cookie;

    const res = await fetch(base + rota, { method: metodo, headers, body: corpo, redirect: 'manual' });
    const texto = await res.text();
    let json = null;
    try { json = JSON.parse(texto); } catch { /* resposta não é JSON */ }
    return { status: res.status, json, texto, location: res.headers.get('location') };
}

function tokenDe(usuarioId) {
    return jwt.sign({ id: usuarioId, email: `u${usuarioId}@example.com` }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

module.exports = { db, google, emails, iniciar, parar, chamar, tokenDe, base: () => base, raiz: path.join(__dirname, '..') };
