// Funções utilitárias do frontend.
// Carregado no navegador via <script src="/js/util.js"> e importável nos testes (Node).

// Data de hoje no fuso do usuário, no formato AAAA-MM-DD.
// (toISOString() usa UTC: no Brasil, depois das 21h ele já devolve o dia seguinte.)
function dataLocalISO(d = new Date()) {
    const doisDigitos = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
}

// Escapa texto para ser inserido em HTML (conteúdo ou atributo entre aspas)
function esc(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Só devolve o link se ele for http(s); qualquer outro esquema (javascript:, data: ...) vira null
function urlSegura(valor) {
    try {
        const url = new URL(String(valor ?? ''));
        return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

if (typeof module !== 'undefined') {
    module.exports = { dataLocalISO, esc, urlSegura };
}
