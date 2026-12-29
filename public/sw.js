// Service worker do DiCar: deixa o app abrir e mostrar os últimos dados sem internet.
//
//   Arquivos do app (HTML, CSS, JS, ícones): guardados na instalação; rede primeiro (sempre a
//     versão nova quando há conexão) e cache quando não há.
//   Dados da API (GET): rede primeiro; sem conexão, a última resposta guardada, marcada com
//     X-DiCar-Offline: 1 (o app mostra a faixa "sem conexão").
//   Nunca guardados: login (/api/auth), downloads de extrato, qualquer coisa que não seja GET
//     e requisições de outros domínios (ex.: login do Google).
// Os dados da API são apagados ao sair da conta (public/js/pwa.js).

const VERSAO = 'v1';
const CACHE_APP = `dicar-app-${VERSAO}`;
const CACHE_DADOS = 'dicar-dados';

const ARQUIVOS_DO_APP = [
    '/', '/index.html', '/app.html', '/manifest.json', '/css/style.css',
    '/js/acoes.js', '/js/app.js', '/js/custos.js', '/js/login.js', '/js/manutencoes.js', '/js/modais.js',
    '/js/nucleo.js', '/js/painel.js', '/js/pendencias.js', '/js/pwa.js', '/js/relatorio.js', '/js/util.js', '/js/veiculos.js',
    '/img/favicon-32.png', '/img/apple-touch-icon.png', '/img/icon-192.png', '/img/icon-512.png', '/img/icon-512-maskable.png'
];

self.addEventListener('install', (evento) => {
    evento.waitUntil(caches.open(CACHE_APP).then(cache => cache.addAll(ARQUIVOS_DO_APP)).then(() => self.skipWaiting()));
});

// Versão nova do service worker: apaga o cache de arquivos das versões antigas
self.addEventListener('activate', (evento) => {
    evento.waitUntil(
        caches.keys()
            .then(nomes => Promise.all(nomes.filter(n => n.startsWith('dicar-app-') && n !== CACHE_APP).map(n => caches.delete(n))))
            .then(() => self.clients.claim())
    );
});

// O que fazer com cada requisição: 'app', 'dados' ou null (deixa o navegador seguir sem o service worker)
function estrategia(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== self.location.origin) return null;
    if (url.pathname.startsWith('/api/')) {
        if (url.pathname.startsWith('/api/auth/') || /\/extrato\.(csv|xlsx)$/.test(url.pathname)) return null;
        return 'dados';
    }
    return 'app';
}

async function redePrimeiro(request, nomeCache, { marcarOffline }) {
    const cache = await caches.open(nomeCache);
    try {
        const resposta = await fetch(request);
        // Só respostas de sucesso entram no cache (um 401 ou 500 não pode virar o "último dado bom")
        if (resposta.ok) await cache.put(request, resposta.clone());
        return resposta;
    } catch (erro) {
        const guardada = await cache.match(request, { ignoreSearch: nomeCache === CACHE_APP });
        if (!guardada) {
            // Sem cópia: página aberta pela primeira vez sem internet cai na tela de login guardada
            if (request.mode === 'navigate') {
                const inicio = await cache.match('/index.html');
                if (inicio) return inicio;
            }
            throw erro;
        }
        if (!marcarOffline) return guardada;
        const cabecalhos = new Headers(guardada.headers);
        cabecalhos.set('X-DiCar-Offline', '1');
        return new Response(guardada.body, { status: guardada.status, statusText: guardada.statusText, headers: cabecalhos });
    }
}

self.addEventListener('fetch', (evento) => {
    const tipo = estrategia(evento.request);
    if (tipo === 'app') evento.respondWith(redePrimeiro(evento.request, CACHE_APP, { marcarOffline: false }));
    else if (tipo === 'dados') evento.respondWith(redePrimeiro(evento.request, CACHE_DADOS, { marcarOffline: true }));
});
