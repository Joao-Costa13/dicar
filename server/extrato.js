// Extrato completo do veículo: todas as manutenções, abastecimentos, despesas fixas pagas e
// parcelas pagas, em ordem de data. montarLinhasExtrato() monta as linhas com valores tipados;
// o CSV (aqui) e o .xlsx (server/extratoXlsx.js) só mudam a forma de escrever.

const COLUNAS = [
    'Data', 'Tipo', 'Descrição', 'KM', 'Litros', 'Preço/L (R$)', 'Tanque Cheio',
    'Valor Peça/Serviço (R$)', 'Valor Mão de Obra (R$)', 'Valor Total (R$)',
    'Próxima Troca (KM ou Data)', 'Link/Observação'
];
const ORDEM_TIPO = { 'Manutenção': 0, 'Combustível': 1, 'Despesa fixa': 2, 'Parcela': 3 };

// O mysql2 devolve colunas DATE como Date; nos testes elas chegam como texto
const dataISO = (v) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
const mesAnoBR = (mesAno) => mesAno.split('-').reverse().join('/');
const vazio = (v) => v === null || v === undefined || v === '';
const numeroOuNulo = (v) => (vazio(v) ? null : Number(v));
const arred = (n, casas) => Math.round(n * 10 ** casas) / 10 ** casas;

function proximaTroca(m) {
    return [
        vazio(m.km_proxima) ? '' : `${Math.round(Number(m.km_proxima))} km`,
        m.data_proxima ? mesAnoBR(m.data_proxima) : ''
    ].filter(Boolean).join(' ou ');
}

// Cada linha: { data: 'AAAA-MM-DD', tipo, descricao, km, litros, precoLitro, tanqueCheio,
//               valorPeca, valorMaoObra, valorTotal, proximaTroca, link }
// Campos que não se aplicam ao tipo ficam null (números) ou '' (texto).
function montarLinhasExtrato({ manutencoes = [], abastecimentos = [], pagamentosFixos = [], parcelas = [], parcelasTotais = 0 }) {
    const base = { km: null, litros: null, precoLitro: null, tanqueCheio: '', valorPeca: null, valorMaoObra: null, proximaTroca: '', link: '' };
    const linhas = [];

    for (const m of manutencoes) {
        const peca = Number(m.valor || 0);
        const maoDeObra = Number(m.valor_mao_obra || 0);
        linhas.push({
            ...base, id: m.id, data: dataISO(m.data_servico), tipo: 'Manutenção', descricao: String(m.titulo || ''),
            km: numeroOuNulo(m.km_servico), valorPeca: peca, valorMaoObra: maoDeObra, valorTotal: arred(peca + maoDeObra, 2),
            proximaTroca: proximaTroca(m), link: m.link_comprovante || ''
        });
    }
    for (const a of abastecimentos) {
        const litros = numeroOuNulo(a.litros);
        linhas.push({
            ...base, id: a.id, data: dataISO(a.data_abastecimento), tipo: 'Combustível', descricao: 'Abastecimento',
            km: numeroOuNulo(a.km), litros, precoLitro: litros ? arred(Number(a.valor) / litros, 3) : null,
            tanqueCheio: a.tanque_cheio ? 'Sim' : 'Não', valorTotal: Number(a.valor)
        });
    }
    for (const p of pagamentosFixos) {
        linhas.push({
            ...base, id: p.id, data: dataISO(p.data_pagamento), tipo: 'Despesa fixa',
            descricao: `${p.titulo} (ref. ${mesAnoBR(p.mes_ano)})`, valorTotal: Number(p.valor_pago), link: p.link_pasta_drive || ''
        });
    }
    for (const p of parcelas) {
        linhas.push({
            ...base, id: p.id, data: dataISO(p.data_pagamento), tipo: 'Parcela',
            descricao: parcelasTotais ? `Parcela ${p.numero_parcela}/${parcelasTotais}` : `Parcela ${p.numero_parcela}`,
            valorTotal: Number(p.valor_pago), link: p.observacao || ''
        });
    }

    // Ordem cronológica; no mesmo dia, a ordem dos tipos e depois a de cadastro
    return linhas.sort((a, b) => a.data.localeCompare(b.data) || ORDEM_TIPO[a.tipo] - ORDEM_TIPO[b.tipo] || a.id - b.id);
}

// ==================== CSV para o Excel brasileiro ====================
// UTF-8 com BOM, separador ";", decimal com vírgula, datas dd/mm/aaaa e linhas CRLF.

// 1234.5 -> "1234,50" (sem separador de milhar, para o Excel reconhecer como número)
const numero = (v, casas = 2) => (v === null ? '' : Number(v).toFixed(casas).replace('.', ','));
const inteiro = (v) => (v === null ? '' : String(Math.round(v)));

// Texto digitado pelo usuário: aspas quando precisa e proteção contra fórmula
// (célula começando com = + - @ é executada pelo Excel; o apóstrofo a mantém como texto)
function texto(v) {
    if (vazio(v)) return '';
    let t = String(v);
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

function gerarExtratoCsv(dados) {
    const corpo = montarLinhasExtrato(dados).map(l => [
        l.data.split('-').reverse().join('/'), l.tipo, texto(l.descricao), inteiro(l.km), numero(l.litros),
        numero(l.precoLitro, 3), l.tanqueCheio, numero(l.valorPeca), numero(l.valorMaoObra), numero(l.valorTotal),
        texto(l.proximaTroca), texto(l.link)
    ].join(';'));
    return '\uFEFF' + [COLUNAS.join(';'), ...corpo].join('\r\n') + '\r\n';
}

// Nome do arquivo só com letras/números do modelo (o cabeçalho não aceita qualquer caractere)
function nomeArquivoExtrato(modelo, hoje, extensao) {
    const slug = String(modelo || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'veiculo';
    return `dicar-extrato-${slug}-${hoje}.${extensao}`;
}

module.exports = { montarLinhasExtrato, gerarExtratoCsv, nomeArquivoExtrato, COLUNAS };
