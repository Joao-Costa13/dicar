// Extrato completo do veículo em CSV para o Excel brasileiro:
// UTF-8 com BOM, separador ";", decimal com vírgula, datas dd/mm/aaaa e linhas CRLF.

const COLUNAS = [
    'Data', 'Tipo', 'Descrição', 'KM', 'Litros', 'Preço/L (R$)', 'Tanque Cheio',
    'Valor Peça/Serviço (R$)', 'Valor Mão de Obra (R$)', 'Valor Total (R$)',
    'Próxima Troca (KM ou Data)', 'Link/Observação'
];
const ORDEM_TIPO = { 'Manutenção': 0, 'Combustível': 1, 'Despesa fixa': 2, 'Parcela': 3 };

// O mysql2 devolve colunas DATE como Date; nos testes elas chegam como texto
const dataISO = (v) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
const dataBR = (v) => dataISO(v).split('-').reverse().join('/');
const mesAnoBR = (mesAno) => mesAno.split('-').reverse().join('/');
const vazio = (v) => v === null || v === undefined || v === '';

// 1234.5 -> "1234,50" (sem separador de milhar, para o Excel reconhecer como número)
const numero = (v, casas = 2) => (vazio(v) ? '' : Number(v).toFixed(casas).replace('.', ','));
const inteiro = (v) => (vazio(v) ? '' : String(Math.round(Number(v))));

// Texto digitado pelo usuário: aspas quando precisa e proteção contra fórmula
// (célula começando com = + - @ é executada pelo Excel; o apóstrofo a mantém como texto)
function texto(v) {
    if (vazio(v)) return '';
    let t = String(v);
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

function proximaTroca(m) {
    return [
        vazio(m.km_proxima) ? '' : `${inteiro(m.km_proxima)} km`,
        m.data_proxima ? mesAnoBR(m.data_proxima) : ''
    ].filter(Boolean).join(' ou ');
}

function gerarExtratoCsv({ manutencoes = [], abastecimentos = [], pagamentosFixos = [], parcelas = [], parcelasTotais = 0 }) {
    const linhas = [];

    for (const m of manutencoes) {
        const peca = Number(m.valor || 0);
        const maoDeObra = Number(m.valor_mao_obra || 0);
        linhas.push({
            data: dataISO(m.data_servico), tipo: 'Manutenção', id: m.id,
            campos: [texto(m.titulo), inteiro(m.km_servico), '', '', '',
                numero(peca), numero(maoDeObra), numero(peca + maoDeObra), texto(proximaTroca(m)), texto(m.link_comprovante)]
        });
    }
    for (const a of abastecimentos) {
        const litros = vazio(a.litros) ? null : Number(a.litros);
        linhas.push({
            data: dataISO(a.data_abastecimento), tipo: 'Combustível', id: a.id,
            campos: ['Abastecimento', inteiro(a.km), numero(litros),
                litros ? numero(Number(a.valor) / litros, 3) : '', a.tanque_cheio ? 'Sim' : 'Não',
                '', '', numero(a.valor), '', '']
        });
    }
    for (const p of pagamentosFixos) {
        linhas.push({
            data: dataISO(p.data_pagamento), tipo: 'Despesa fixa', id: p.id,
            campos: [texto(`${p.titulo} (ref. ${mesAnoBR(p.mes_ano)})`), '', '', '', '',
                '', '', numero(p.valor_pago), '', texto(p.link_pasta_drive)]
        });
    }
    for (const p of parcelas) {
        const descricao = parcelasTotais ? `Parcela ${p.numero_parcela}/${parcelasTotais}` : `Parcela ${p.numero_parcela}`;
        linhas.push({
            data: dataISO(p.data_pagamento), tipo: 'Parcela', id: p.id,
            campos: [descricao, '', '', '', '', '', '', numero(p.valor_pago), '', texto(p.observacao)]
        });
    }

    // Extrato em ordem cronológica; no mesmo dia, a ordem dos tipos e depois a de cadastro
    linhas.sort((a, b) => a.data.localeCompare(b.data) || ORDEM_TIPO[a.tipo] - ORDEM_TIPO[b.tipo] || a.id - b.id);

    const corpo = linhas.map(l => [dataBR(l.data), l.tipo, ...l.campos].join(';'));
    return '\uFEFF' + [COLUNAS.join(';'), ...corpo].join('\r\n') + '\r\n';
}

module.exports = { gerarExtratoCsv, COLUNAS };
