// Extrato completo em .xlsx (Excel), com as mesmas linhas do CSV (api/extrato.js).
// Visual minimalista: título, cabeçalho fixo com filtro, valores com tipo de verdade
// (data, moeda, número), linhas separadas por um fio cinza e uma linha de totais.
const ExcelJS = require('exceljs');
const { montarLinhasExtrato, COLUNAS } = require('./extrato');

const COR = { marca: 'FF1D4ED8', fundoCabecalho: 'FFEFF6FF', texto: 'FF0F172A', secundario: 'FF5B6A80', fio: 'FFE2E8F0' };
const MOEDA = '"R$" #,##0.00';

// Largura (em caracteres) e formato de cada coluna, na ordem de COLUNAS
const FORMATO_COLUNAS = [
    { largura: 12, numFmt: 'dd/mm/yyyy', alinhamento: 'center' }, // Data
    { largura: 14 }, // Tipo
    { largura: 38 }, // Descrição
    { largura: 11, numFmt: '#,##0' }, // KM
    { largura: 9, numFmt: '#,##0.00' }, // Litros
    { largura: 13, numFmt: '"R$" #,##0.000' }, // Preço/L
    { largura: 10, alinhamento: 'center' }, // Tanque Cheio
    { largura: 15, numFmt: MOEDA }, // Valor Peça/Serviço
    { largura: 15, numFmt: MOEDA }, // Valor Mão de Obra
    { largura: 15, numFmt: MOEDA }, // Valor Total
    { largura: 22 }, // Próxima Troca
    { largura: 42 } // Link/Observação
];
const LINHA_CABECALHO = 4;

const paraData = (iso) => {
    const [a, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, d)); // meia-noite UTC = o dia exato no Excel
};
const ehLink = (v) => /^https?:\/\//i.test(v || '');

async function gerarExtratoXlsx(dados, { veiculo, hoje }) {
    const linhas = montarLinhasExtrato(dados);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'DiCar';
    wb.created = new Date();

    const ws = wb.addWorksheet('Extrato', {
        views: [{ state: 'frozen', ySplit: LINHA_CABECALHO, showGridLines: false }],
        pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
    });
    ws.columns = FORMATO_COLUNAS.map(c => ({ width: c.largura }));

    // Título e subtítulo
    const titulo = `Extrato do ${veiculo.modelo}${veiculo.ano ? ` (${veiculo.ano})` : ''}`;
    ws.getCell('A1').value = titulo;
    ws.getCell('A1').font = { name: 'Calibri', size: 16, bold: true, color: { argb: COR.marca } };
    ws.getCell('A2').value = `Gerado pelo DiCar em ${hoje.split('-').reverse().join('/')} · ${linhas.length} lançamento${linhas.length === 1 ? '' : 's'}`;
    ws.getCell('A2').font = { name: 'Calibri', size: 10, color: { argb: COR.secundario } };

    // Cabeçalho
    const cabecalho = ws.getRow(LINHA_CABECALHO);
    cabecalho.values = COLUNAS;
    cabecalho.height = 32;
    cabecalho.eachCell((cell, col) => {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COR.texto } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.fundoCabecalho } };
        cell.alignment = { vertical: 'middle', wrapText: true, horizontal: FORMATO_COLUNAS[col - 1].numFmt && col > 1 ? 'right' : 'left' };
        cell.border = { bottom: { style: 'medium', color: { argb: COR.marca } } };
    });

    // Dados: números e datas com tipo de verdade; texto do usuário sempre como texto (nunca fórmula)
    linhas.forEach((l, i) => {
        const row = ws.getRow(LINHA_CABECALHO + 1 + i);
        row.values = [
            paraData(l.data), l.tipo, l.descricao, l.km, l.litros, l.precoLitro, l.tanqueCheio || null,
            l.valorPeca, l.valorMaoObra, l.valorTotal, l.proximaTroca || null,
            ehLink(l.link) ? { text: l.link, hyperlink: l.link } : (l.link || null)
        ];
        // Laço pelas 12 colunas (o eachCell para na última célula preenchida e deixaria o fio pela metade)
        FORMATO_COLUNAS.forEach((formato, indice) => {
            const col = indice + 1;
            const cell = row.getCell(col);
            cell.font = { name: 'Calibri', size: 11, color: { argb: COR.texto } };
            if (formato.numFmt) cell.numFmt = formato.numFmt;
            cell.alignment = { vertical: 'top', horizontal: formato.alinhamento, wrapText: col === 3 || col === 12 };
            cell.border = { bottom: { style: 'thin', color: { argb: COR.fio } } };
        });
        if (ehLink(l.link)) row.getCell(12).font = { name: 'Calibri', size: 11, color: { argb: COR.marca }, underline: true };
    });

    // Totais (com fórmula, para continuar certo se a pessoa filtrar ou editar a planilha)
    const primeira = LINHA_CABECALHO + 1;
    const ultima = LINHA_CABECALHO + linhas.length;
    const total = ws.getRow(ultima + 1);
    total.getCell(1).value = 'Total';
    for (const [col, letra, campo] of [[8, 'H', 'valorPeca'], [9, 'I', 'valorMaoObra'], [10, 'J', 'valorTotal']]) {
        const soma = Math.round(linhas.reduce((s, l) => s + (l[campo] || 0), 0) * 100) / 100;
        total.getCell(col).value = linhas.length ? { formula: `SUM(${letra}${primeira}:${letra}${ultima})`, result: soma } : 0;
        total.getCell(col).numFmt = MOEDA;
    }
    for (let col = 1; col <= COLUNAS.length; col++) {
        const cell = total.getCell(col);
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: COR.texto } };
        cell.border = { top: { style: 'medium', color: { argb: COR.marca } } };
    }

    ws.autoFilter = { from: { row: LINHA_CABECALHO, column: 1 }, to: { row: Math.max(ultima, LINHA_CABECALHO), column: COLUNAS.length } };

    return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { gerarExtratoXlsx, LINHA_CABECALHO };
