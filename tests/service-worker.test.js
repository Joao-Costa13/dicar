// Service worker (public/sw.js), executado numa sandbox com Cache Storage e fetch simulados.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ORIGEM = 'https://dicar.example';
const codigo = fs.readFileSync(path.join(__dirname, '../public/sw.js'), 'utf8');

// Cache Storage em memória (só o que o sw.js usa)
function criarCaches() {
    const lojas = new Map();
    const chave = (req) => (typeof req === 'string' ? new URL(req, ORIGEM).href : req.url);
    const semQuery = (url) => url.split('?')[0];
    const abrir = (nome) => {
        if (!lojas.has(nome)) lojas.set(nome, new Map());
        const loja = lojas.get(nome);
        return {
            addAll: async (urls) => { for (const u of urls) loja.set(chave(u), new Response(`conteúdo de ${u}`, { status: 200 })); },
            put: async (req, res) => { loja.set(chave(req), res); },
            match: async (req, opcoes = {}) => {
                const alvo = chave(req);
                if (loja.has(alvo)) return loja.get(alvo).clone();
                if (opcoes.ignoreSearch) for (const [k, v] of loja) if (semQuery(k) === semQuery(alvo)) return v.clone();
                return undefined;
            }
        };
    };
    return {
        lojas,
        api: {
            open: async (nome) => abrir(nome),
            keys: async () => [...lojas.keys()],
            delete: async (nome) => lojas.delete(nome)
        }
    };
}

// Carrega o sw.js com um fetch controlado pelo teste e guarda os listeners que ele registra
function carregarSw({ rede }) {
    const caches = criarCaches();
    const ouvintes = {};
    const self = {
        location: new URL(ORIGEM),
        addEventListener: (tipo, fn) => { ouvintes[tipo] = fn; },
        skipWaiting: async () => {},
        clients: { claim: async () => {} }
    };
    vm.runInNewContext(codigo, { self, caches: caches.api, fetch: rede, Response, Headers, Request, URL, Promise, console });
    return { ouvintes, caches };
}

// Dispara um evento de fetch e devolve a resposta escolhida pelo service worker (ou null se ele não interceptar)
async function buscar(sw, url, { method = 'GET', mode = 'cors' } = {}) {
    let resposta = null;
    const request = new Request(new URL(url, ORIGEM).href, { method });
    Object.defineProperty(request, 'mode', { value: mode });
    sw.ouvintes.fetch({ request, respondWith: (p) => { resposta = p; } });
    return resposta === null ? null : await resposta;
}

const redeOk = async (req) => new Response(`novo: ${req.url}`, { status: 200, headers: { 'Content-Type': 'application/json' } });
const semRede = async () => { throw new TypeError('Failed to fetch'); };

test('SW: a lista de arquivos guardados na instalação existe toda em public/', () => {
    const lista = JSON.parse(codigo.match(/const ARQUIVOS_DO_APP = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
    for (const arquivo of lista.filter(a => a !== '/')) {
        assert.ok(fs.existsSync(path.join(__dirname, '../public', arquivo)), `${arquivo} não existe em public/`);
    }
    // Todo módulo JS do app precisa estar na lista, senão o app não abre offline
    const js = fs.readdirSync(path.join(__dirname, '../public/js')).filter(f => f.endsWith('.js')).map(f => `/js/${f}`);
    for (const arquivo of js) assert.ok(lista.includes(arquivo), `${arquivo} fora da lista do service worker`);
});

test('SW: instalação guarda os arquivos do app; ativação apaga só o cache de versões antigas', async () => {
    const sw = carregarSw({ rede: redeOk });
    await new Promise((resolve) => sw.ouvintes.install({ waitUntil: (p) => p.then(resolve) }));
    const [nomeApp] = [...sw.caches.lojas.keys()];
    assert.match(nomeApp, /^dicar-app-/);
    assert.ok(sw.caches.lojas.get(nomeApp).has(`${ORIGEM}/js/app.js`));

    sw.caches.lojas.set('dicar-app-v0', new Map());
    sw.caches.lojas.set('dicar-dados', new Map());
    await new Promise((resolve) => sw.ouvintes.activate({ waitUntil: (p) => p.then(resolve) }));
    assert.ok(!sw.caches.lojas.has('dicar-app-v0'), 'cache antigo apagado');
    assert.ok(sw.caches.lojas.has(nomeApp) && sw.caches.lojas.has('dicar-dados'), 'cache atual e dados preservados');
});

test('SW: com internet, os dados vêm da rede e ficam guardados', async () => {
    const sw = carregarSw({ rede: redeOk });
    const res = await buscar(sw, '/api/dados/1/pendencias');

    assert.equal(await res.text(), `novo: ${ORIGEM}/api/dados/1/pendencias`);
    assert.ok(sw.caches.lojas.get('dicar-dados').has(`${ORIGEM}/api/dados/1/pendencias`));
});

test('SW: sem internet, devolve os últimos dados guardados marcados como offline', async () => {
    let online = true;
    const sw = carregarSw({ rede: (req) => (online ? redeOk(req) : semRede()) });
    await buscar(sw, '/api/dados/1/pendencias');
    online = false;

    const res = await buscar(sw, '/api/dados/1/pendencias');

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('X-DiCar-Offline'), '1');
    assert.equal(await res.text(), `novo: ${ORIGEM}/api/dados/1/pendencias`);
});

test('SW: sem internet e sem cópia guardada, a requisição falha normalmente', async () => {
    const sw = carregarSw({ rede: semRede });
    await assert.rejects(buscar(sw, '/api/dados/1/manutencoes'));
});

test('SW: resposta de erro (401, 500) nunca vira o "último dado bom"', async () => {
    const sw = carregarSw({ rede: async () => new Response('{"erro":"x"}', { status: 401 }) });
    const res = await buscar(sw, '/api/dados/1/pendencias');
    assert.equal(res.status, 401);
    assert.ok(!sw.caches.lojas.get('dicar-dados').has(`${ORIGEM}/api/dados/1/pendencias`));
});

test('SW: login, extratos, escritas e outros domínios passam direto, sem cache', async () => {
    const sw = carregarSw({ rede: redeOk });
    assert.equal(await buscar(sw, '/api/auth/login', { method: 'POST' }), null);
    assert.equal(await buscar(sw, '/api/auth/google'), null);
    assert.equal(await buscar(sw, '/api/dados/1/extrato.csv'), null);
    assert.equal(await buscar(sw, '/api/dados/1/extrato.xlsx'), null);
    assert.equal(await buscar(sw, '/api/dados/1/pendencias', { method: 'POST' }), null);
    assert.equal(await buscar(sw, 'https://accounts.google.com/gsi/client'), null);
});

test('SW: sem internet, as páginas do app abrem do cache (e uma página desconhecida cai no login)', async () => {
    const sw = carregarSw({ rede: semRede });
    await new Promise((resolve) => sw.ouvintes.install({ waitUntil: (p) => p.then(resolve) }));

    const app = await buscar(sw, '/app.html', { mode: 'navigate' });
    const comQuery = await buscar(sw, '/index.html?erro_google=x', { mode: 'navigate' });
    const desconhecida = await buscar(sw, '/qualquer-coisa', { mode: 'navigate' });

    assert.equal(await app.text(), 'conteúdo de /app.html');
    assert.equal(await comQuery.text(), 'conteúdo de /index.html');
    assert.equal(await desconhecida.text(), 'conteúdo de /index.html');
    assert.equal(app.headers.get('X-DiCar-Offline'), null, 'arquivos do app não levam a marca de offline');
});

test('SW: pwa.js apaga o mesmo cache de dados que o sw.js usa', () => {
    const pwa = fs.readFileSync(path.join(__dirname, '../public/js/pwa.js'), 'utf8');
    const nomeNoPwa = pwa.match(/CACHE_DADOS = '([^']+)'/)[1];
    const nomeNoSw = codigo.match(/CACHE_DADOS = '([^']+)'/)[1];
    assert.equal(nomeNoPwa, nomeNoSw);
});
