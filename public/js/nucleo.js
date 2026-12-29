// Núcleo do app: estado compartilhado, chamada à API, avisos e envio de formulários.
// Não importa nenhum módulo de tela, então todos podem importar daqui sem ciclo.
import { dataLocalISO, esc, urlSegura } from './util.js';
import { limparDadosOffline } from './pwa.js';
import { mostrarAviso } from './modais.js';

export { mostrarAviso };

export const token = localStorage.getItem('dicar_token');
if (!token) window.location.href = '/index.html';

// Estado compartilhado entre os módulos (objeto, porque um `let` exportado não pode ser alterado por quem importa)
export const estado = {
    veiculosLista: [],
    veiculoAtivoId: localStorage.getItem('dicar_veiculo_id')
};

// Calculada a cada uso (e não uma vez no carregamento) para não ficar velha se o app passar da meia-noite aberto
export const hoje = () => dataLocalISO();

// Registros carregados da API, por id. Os botões das listas passam só o id (data-id),
// nunca o objeto em JSON: um apóstrofo no título ("Troca d'óleo") quebrava o botão.
export const registros = { pendencias: new Map(), manutencoes: new Map(), fixos: new Map(), abastecimentos: new Map() };
export function guardar(mapa, lista) {
    mapa.clear();
    lista.forEach(item => mapa.set(item.id, item));
}
export const buscar = (mapa, id) => (id === null || id === undefined || id === '' ? null : mapa.get(Number(id)) || null);

// Link externo seguro (só http/https), aberto em nova aba sem dar acesso a esta página
export function linkExterno(url, texto) {
    const seguro = urlSegura(url);
    return seguro ? `<a href="${esc(seguro)}" target="_blank" rel="noopener noreferrer" class="link-btn">${texto}</a>` : '';
}

export const svgEdit = `<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
export const svgDel = `<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`;

export function moeda(v) { return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
export function decimal(v, casas = 1) { return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }); }

// Esqueleto exibido nas listas enquanto os dados chegam
export const ESQUELETO = '<div class="carregando" aria-hidden="true"><span></span><span></span></div>';

// Lista vazia com uma ação para sair dela, em vez de só um texto. Textos e ações são constantes do código.
// `acao.acao` é o nome de uma ação registrada em app.js (o clique chega pelo data-acao).
export function estadoVazio(texto, acao = null) {
    const botao = acao ? `<button type="button" class="link-btn" data-acao="${acao.acao}">${acao.texto}</button>` : '';
    return `<div class="estado-vazio"><p>${texto}</p>${botao}</div>`;
}

export async function sair() {
    localStorage.clear();
    // Os dados guardados para uso offline são do usuário que está saindo
    await limparDadosOffline();
    window.location.href = '/index.html';
}

// Faixa "sem conexão" quando a resposta veio do cache do service worker
function marcarOffline(offline) {
    document.body.classList.toggle('offline', offline);
}
window.addEventListener('online', () => marcarOffline(false));

export async function api(url, method = 'GET', body = null) {
    const opts = { method, headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' } };
    if (body) opts.body = JSON.stringify(body);

    let res;
    try {
        res = await fetch(url, opts);
    } catch {
        throw new Error(navigator.onLine
            ? 'Sem conexão com o servidor. Verifique sua internet e tente de novo.'
            : 'Você está sem internet. Os registros novos só podem ser salvos com conexão.');
    }
    if (method === 'GET') marcarOffline(res.headers.get('X-DiCar-Offline') === '1');
    if (res.status === 401 || res.status === 403) {
        sair();
        // Silencioso: a página já está indo para o login, não há o que mostrar
        throw Object.assign(new Error('Sessão expirada.'), { silencioso: true });
    }
    const ehJson = (res.headers.get('content-type') || '').includes('application/json');
    const data = ehJson ? await res.json() : null;
    if (!res.ok) throw new Error((data && data.erro) || 'Erro inesperado. Tente novamente em instantes.');
    return data;
}

// Qualquer erro não tratado (carregar listas, excluir etc.) aparece para o usuário em vez de sumir no console
window.addEventListener('unhandledrejection', (e) => {
    e.preventDefault();
    if (!(e.reason && e.reason.silencioso)) mostrarAviso((e.reason && e.reason.message) || 'Erro inesperado.');
});

// Envio de formulário: trava o botão enquanto a requisição está em andamento (evita registro
// duplicado por clique duplo) e mostra o erro sem fechar o modal, para o usuário corrigir.
export function aoEnviar(formId, acao) {
    const form = document.getElementById(formId);
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const botao = form.querySelector('button[type="submit"]');
        if (botao.disabled) return;
        botao.disabled = true;
        try {
            await acao();
        } catch (err) {
            if (!err.silencioso) mostrarAviso(err.message);
        } finally {
            botao.disabled = false;
        }
    });
}
