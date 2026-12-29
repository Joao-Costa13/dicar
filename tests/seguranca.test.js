// S7: cabeçalhos de segurança (helmet na API, vercel.json nas páginas) e CORS restrito.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { iniciar, parar, base } = require('./helpers');

before(iniciar);
after(parar);

const get = (rota, headers = {}) => fetch(base() + rota, { headers });

test('S7: a API responde com os cabeçalhos do helmet e sem X-Powered-By', async () => {
    const res = await get('/api/health');

    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
    assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.ok(res.headers.get('strict-transport-security'));
    assert.equal(res.headers.get('x-powered-by'), null);
});

test('S7: outra origem não recebe permissão de CORS', async () => {
    const res = await get('/api/health', { Origin: 'https://site-malicioso.example' });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
});

test('S7: vercel.json aplica cabeçalhos às páginas, mas não às rotas da API', () => {
    const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
    const [regra] = config.headers;
    const nomes = Object.fromEntries(regra.headers.map(h => [h.key, h.value]));

    // A mesma expressão que a Vercel usa para casar o caminho
    const casa = (caminho) => new RegExp('^' + regra.source + '$').test(caminho);
    assert.ok(casa('/app.html'));
    assert.ok(casa('/'));
    assert.ok(!casa('/api/health'));

    assert.equal(nomes['X-Frame-Options'], 'DENY');
    assert.equal(nomes['X-Content-Type-Options'], 'nosniff');
    // A5: CSP bloqueante (não mais Report-Only) e sem 'unsafe-inline' para scripts
    assert.equal(nomes['Content-Security-Policy-Report-Only'], undefined);
    const csp = nomes['Content-Security-Policy'];
    const scriptSrc = csp.match(/script-src ([^;]*)/)[1];
    assert.doesNotMatch(scriptSrc, /'unsafe-inline'|'unsafe-eval'/);
    assert.match(csp, /worker-src 'self'/);
    assert.match(csp, /script-src [^;]*https:\/\/accounts\.google\.com\/gsi\/client/);
    assert.match(csp, /frame-src [^;]*https:\/\/accounts\.google\.com\/gsi\//);
    assert.match(csp, /object-src 'none'/);
});
