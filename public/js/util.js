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

// Próximo número de parcela: maior número já pago + 1.
// (Contar as parcelas pagas sugeria um número já usado quando uma do meio era apagada.)
function proximaParcela(parcelas) {
    return parcelas.reduce((maior, p) => Math.max(maior, Number(p.numero_parcela) || 0), 0) + 1;
}

// "Nenhuma pendência", "1 pendência", "3 pendências" (antes: "0 pendência(s)")
function contarPendencias(n) {
    if (n === 0) return 'Nenhuma pendência';
    return n === 1 ? '1 pendência' : `${n} pendências`;
}

// O banco guarda ALTA/MEDIA/BAIXA; a tela mostra com acento e sem caixa alta
const NOMES_PRIORIDADE = { ALTA: 'Alta', MEDIA: 'Média', BAIXA: 'Baixa' };
function nomePrioridade(prioridade) {
    return NOMES_PRIORIDADE[prioridade] || prioridade;
}

if (typeof module !== 'undefined') {
    module.exports = { dataLocalISO, esc, urlSegura, proximaParcela, contarPendencias, nomePrioridade };
}
