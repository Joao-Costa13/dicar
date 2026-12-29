// Cálculo de consumo pelo método tanque cheio a tanque cheio.
//
// Entre dois abastecimentos com tanque cheio, o carro gastou exatamente os litros
// colocados do segundo em diante até ele (inclusive os parciais no meio). Assim:
//   km/l = (km do tanque cheio final - km do tanque cheio inicial) / soma desses litros
// Um trecho só conta se todos os abastecimentos dele tiverem km e litros; se faltar
// algum dado, o trecho é descartado e a contagem recomeça no próximo tanque cheio.

const arred = (n, casas) => Math.round(n * 10 ** casas) / 10 ** casas;
// O mysql2 devolve colunas DATE como Date; nos testes elas chegam como texto
const dataISO = (v) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);

function calcularConsumo(abastecimentos) {
    const ordenados = abastecimentos
        .filter(a => a.km !== null && a.km !== undefined)
        .map(a => ({
            ...a,
            km: Number(a.km),
            litros: a.litros === null || a.litros === undefined ? null : Number(a.litros),
            valor: Number(a.valor),
            data_abastecimento: dataISO(a.data_abastecimento)
        }))
        .sort((a, b) => a.km - b.km || a.data_abastecimento.localeCompare(b.data_abastecimento) || a.id - b.id);

    const trechos = [];
    let inicio = null;
    let litros = 0;
    let valor = 0;
    let completo = true;

    for (const a of ordenados) {
        if (inicio) {
            if (a.litros === null || a.litros <= 0) completo = false;
            litros += a.litros || 0;
            valor += a.valor || 0;
        }
        if (!a.tanque_cheio) continue;

        if (inicio && completo && litros > 0 && a.km > inicio.km) {
            const km = a.km - inicio.km;
            trechos.push({
                km_inicio: inicio.km,
                km_fim: a.km,
                data_fim: a.data_abastecimento,
                km_rodados: km,
                litros: arred(litros, 2),
                valor: arred(valor, 2),
                km_por_litro: arred(km / litros, 2),
                custo_por_km: arred(valor / km, 2)
            });
        }
        // Todo tanque cheio vira o novo ponto de partida
        inicio = a;
        litros = 0;
        valor = 0;
        completo = true;
    }

    const kmTotal = trechos.reduce((s, t) => s + t.km_rodados, 0);
    const litrosTotal = trechos.reduce((s, t) => s + t.litros, 0);
    const valorTotal = trechos.reduce((s, t) => s + t.valor, 0);

    return {
        media_km_por_litro: kmTotal > 0 ? arred(kmTotal / litrosTotal, 2) : null,
        custo_por_km: kmTotal > 0 ? arred(valorTotal / kmTotal, 2) : null,
        ultimo: trechos.length ? trechos[trechos.length - 1] : null,
        // Mais recentes primeiro, para a tela
        trechos: trechos.slice(-10).reverse()
    };
}

module.exports = { calcularConsumo };
