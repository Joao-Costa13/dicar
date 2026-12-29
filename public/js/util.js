// Funções utilitárias do frontend.
// Carregado no navegador via <script src="/js/util.js"> e importável nos testes (Node).

// Data de hoje no fuso do usuário, no formato AAAA-MM-DD.
// (toISOString() usa UTC: no Brasil, depois das 21h ele já devolve o dia seguinte.)
function dataLocalISO(d = new Date()) {
    const doisDigitos = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
}

if (typeof module !== 'undefined') {
    module.exports = { dataLocalISO };
}
