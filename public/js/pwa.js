// PWA: registro do service worker (public/sw.js) e limpeza dos dados guardados para uso offline.

// Mesmo nome usado no sw.js para as respostas da API guardadas para uso offline
export const CACHE_DADOS = 'dicar-dados';

export function registrarServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(err => console.error('Service worker não registrado:', err));
    });
}

// Os dados da API ficam guardados no aparelho para o app abrir sem internet; ao sair (ou ao
// chegar no login sem sessão) eles são apagados, para o próximo usuário do aparelho não vê-los.
export async function limparDadosOffline() {
    try {
        if ('caches' in window) await caches.delete(CACHE_DADOS);
    } catch {
        // Sem Cache Storage (ex.: navegação privada em alguns navegadores): não há o que apagar
    }
}
