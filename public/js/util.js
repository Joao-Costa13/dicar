// Funções utilitárias do frontend (puras: sem DOM e sem rede).
// Módulo ES: importado pelos outros módulos de public/js e pelos testes (Node).

// Data de hoje no fuso do usuário, no formato AAAA-MM-DD.
// (toISOString() usa UTC: no Brasil, depois das 21h ele já devolve o dia seguinte.)
export function dataLocalISO(d = new Date()) {
    const doisDigitos = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
}

// Escapa texto para ser inserido em HTML (conteúdo ou atributo entre aspas)
export function esc(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Só devolve o link se ele for http(s); qualquer outro esquema (javascript:, data: ...) vira null
export function urlSegura(valor) {
    try {
        const url = new URL(String(valor ?? ''));
        return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

// Próximo número de parcela: maior número já pago + 1.
// (Contar as parcelas pagas sugeria um número já usado quando uma do meio era apagada.)
export function proximaParcela(parcelas) {
    return parcelas.reduce((maior, p) => Math.max(maior, Number(p.numero_parcela) || 0), 0) + 1;
}

// "Nenhuma pendência", "1 pendência", "3 pendências" (antes: "0 pendência(s)")
export function contarPendencias(n) {
    if (n === 0) return 'Nenhuma pendência';
    return n === 1 ? '1 pendência' : `${n} pendências`;
}

// O banco guarda ALTA/MEDIA/BAIXA; a tela mostra com acento e sem caixa alta
const NOMES_PRIORIDADE = { ALTA: 'Alta', MEDIA: 'Média', BAIXA: 'Baixa' };
export function nomePrioridade(prioridade) {
    return NOMES_PRIORIDADE[prioridade] || prioridade;
}

// 150000 -> "150.000 km"
export function formatarKm(km) {
    return `${Number(km).toLocaleString('pt-BR')} km`;
}

// Status do lembrete (API) -> texto do selo e classe de cor já existente nos badges
export const STATUS_LEMBRETE = {
    vencido: { texto: 'Vencido', classe: 'ALTA' },
    proximo: { texto: 'Em breve', classe: 'MEDIA' },
    ok: { texto: 'Em dia', classe: 'OK' }
};

// Linha explicativa do lembrete: "Faltam 500 km · Previsto para 01/2027"
export function textoLembrete(l) {
    const partes = [];
    if (l.faltam_km !== null && l.faltam_km !== undefined) {
        if (l.faltam_km > 0) partes.push(`Faltam ${formatarKm(l.faltam_km)}`);
        else if (l.faltam_km === 0) partes.push('Chegou no km previsto');
        else partes.push(`Passou ${formatarKm(-l.faltam_km)} do previsto`);
    } else if (l.km_proxima !== null && l.km_proxima !== undefined) {
        partes.push(`Aos ${formatarKm(l.km_proxima)} (atualize o KM do carro)`);
    }
    if (l.data_proxima) {
        const mesAno = l.data_proxima.split('-').reverse().join('/');
        if (l.meses_restantes < 0) partes.push(`Venceu em ${mesAno}`);
        else if (l.meses_restantes === 0) partes.push('Previsto para este mês');
        else partes.push(`Previsto para ${mesAno}`);
    }
    return partes.join(' · ');
}

// Leitura de painel: número com tipo de verdade e a unidade menor ao lado (CSS: .leitura / .unidade).
// Recebem só números e unidades fixas do código, nunca texto do usuário.
export function leitura(numero, unidade, { antes = false } = {}) {
    const un = `<span class="unidade">${unidade}</span>`;
    return `<span class="leitura">${antes ? un : ''}${numero}${antes ? '' : un}</span>`;
}

// 1290 -> R$ 1.290,00 com o "R$" como unidade
export function leituraMoeda(valor) {
    const numero = Number(valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return leitura(numero, 'R$', { antes: true });
}

// 150000 -> 150.000 km
export function leituraKm(km) {
    return leitura(Number(km).toLocaleString('pt-BR'), 'km');
}

// Topo "redondo" do eixo do gráfico: o menor 1, 2, 2,5 ou 5 × 10^n que cobre o maior valor (1.730 -> 2.000)
export function topoDoEixo(maximo) {
    if (!(maximo > 0)) return 0;
    const ordem = 10 ** Math.floor(Math.log10(maximo));
    const passo = [1, 2, 2.5, 5, 10].find(p => p * ordem >= maximo);
    return passo * ordem;
}

