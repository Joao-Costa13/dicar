// Relatório anual de custos do veículo, por mês e por categoria.

const CATEGORIAS = ['combustivel', 'fixos', 'manutencoes', 'parcelas'];
const arred = (n) => Math.round(n * 100) / 100;

// linhas: [{ categoria, mes: 'AAAA-MM', total }] (uma por categoria e mês, vindas do banco)
// km: { min, max } das leituras de hodômetro dos abastecimentos do ano
// hoje: 'AAAA-MM-DD', para a média mensal do ano em andamento
function montarRelatorio(ano, linhas, km, hoje) {
    const meses = Array.from({ length: 12 }, (_, i) => {
        const mes = `${ano}-${String(i + 1).padStart(2, '0')}`;
        return { mes, ...Object.fromEntries(CATEGORIAS.map(c => [c, 0])), total: 0 };
    });
    const porMes = new Map(meses.map(m => [m.mes, m]));

    for (const linha of linhas) {
        const mes = porMes.get(linha.mes);
        if (!mes || !CATEGORIAS.includes(linha.categoria)) continue;
        mes[linha.categoria] = arred(mes[linha.categoria] + Number(linha.total));
    }
    for (const m of meses) m.total = arred(CATEGORIAS.reduce((s, c) => s + m[c], 0));

    const categorias = Object.fromEntries(CATEGORIAS.map(c => [c, arred(meses.reduce((s, m) => s + m[c], 0))]));
    const total = arred(Object.values(categorias).reduce((a, b) => a + b, 0));

    // Ano passado: média de 12 meses. Ano atual: só dos meses já decorridos. Ano futuro: sem média.
    const [anoHoje, mesHoje] = hoje.split('-').map(Number);
    const mesesDecorridos = ano < anoHoje ? 12 : ano === anoHoje ? mesHoje : 0;

    const kmRodados = km && km.min !== null && km.max !== null && Number(km.max) > Number(km.min)
        ? Number(km.max) - Number(km.min)
        : null;

    return {
        ano,
        total,
        media_mensal: mesesDecorridos ? arred(total / mesesDecorridos) : null,
        categorias,
        meses,
        km_rodados: kmRodados,
        custo_por_km: kmRodados ? arred(total / kmRodados) : null
    };
}

module.exports = { montarRelatorio, CATEGORIAS };
