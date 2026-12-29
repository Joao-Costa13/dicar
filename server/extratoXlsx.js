// Extrato completo em .xlsx (Excel 2007+), com as mesmas 12 colunas e linhas do CSV (server/extrato.js).
// Visual limpo: cabeçalho azul-escuro com texto branco, zebra suave, fios cinza-claro,
// valores com tipo de verdade (data, moeda, número) e linha de Total Geral no final.
const ExcelJS = require('exceljs');
const { montarLinhasExtrato, COLUNAS } = require('./extrato');

const COR = {
    cabecalho: 'FF1E3A8A',
    textoCabecalho: 'FFFFFFFF',
    zebra: 'FFF8FAFC',
    branco: 'FFFFFFFF',
    fio: 'FFE2E8F0',
    texto: 'FF0F172A',
    secundario: 'FF5B6A80',
    totalFundo: 'FFEFF6FF',
    link: 'FF1D4ED8'
};
// [$R$-416] fixa o símbolo R$ do português do Brasil; o Excel brasileiro mostra "R$ 1.234,56"
const MOEDA = '[$R$-416] #,##0.00';
const FONTE = 'Calibri';

// Tipo de cada coluna, na ordem de COLUNAS
const TIPOS = ['data', 'texto', 'texto', 'km', 'litros', 'preco', 'centro', 'moeda', 'moeda', 'moeda', 'texto', 'texto'];
const FORMATOS = { data: 'dd/mm/yyyy', km: '#,##0', litros: '#,##0.00', preco: '[$R$-416] #,##0.000', moeda: MOEDA };
const COLUNAS_MOEDA = [8, 9, 10]; // Valor Peça/Serviço, Mão de Obra e Total

const LINHA_CABECALHO = 4;
const LARGURA_MAXIMA = 60; // acima disso o texto quebra linha (e a altura da linha acompanha)
// O botão do filtro ocupa o canto direito de cada título: a coluna reserva esse espaço
// e o título não pode ficar embaixo dele (senão "KM" e "Litros" somem atrás da seta).
const ESPACO_FILTRO = 4;

const paraData = (iso) => {
    const [a, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, d)); // meia-noite UTC = o dia exato no Excel
};
const ehLink = (v) => /^https?:\/\//i.test(v || '');
const fio = { style: 'thin', color: { argb: COR.fio } };
const bordaFina = { top: fio, left: fio, bottom: fio, right: fio };

// Como o valor aparece na célula, para calcular a largura da coluna
const brl = (v, casas) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
function textoExibido(valor, tipo) {
    if (valor === null || valor === undefined || valor === '') return '';
    if (tipo === 'data') return '00/00/0000';
    if (tipo === 'moeda') return `R$ ${brl(valor, 2)}`;
    if (tipo === 'preco') return `R$ ${brl(valor, 3)}`;
    if (tipo === 'litros') return brl(valor, 2);
    if (tipo === 'km') return Number(valor).toLocaleString('pt-BR');
    return String(valor);
}

async function gerarExtratoXlsx(dados, { veiculo, hoje }) {
    const linhas = montarLinhasExtrato(dados);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'DiCar';
    wb.created = new Date();

    const ws = wb.addWorksheet('Extrato', {
        views: [{ state: 'frozen', ySplit: LINHA_CABECALHO, showGridLines: false }],
        pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
    });

    // Título e subtítulo (acima do cabeçalho, fora da tabela)
    ws.getCell('A1').value = `Extrato do ${veiculo.modelo}${veiculo.ano ? ` (${veiculo.ano})` : ''}`;
    ws.getCell('A1').font = { name: FONTE, size: 16, bold: true, color: { argb: COR.cabecalho } };
    ws.getCell('A2').value = `Gerado pelo DiCar em ${hoje.split('-').reverse().join('/')} · ${linhas.length} lançamento${linhas.length === 1 ? '' : 's'}`;
    ws.getCell('A2').font = { name: FONTE, size: 10, color: { argb: COR.secundario } };

    // Cabeçalho: azul-escuro, texto branco em negrito
    const cabecalho = ws.getRow(LINHA_CABECALHO);
    cabecalho.height = 22;
    COLUNAS.forEach((nome, i) => {
        const cell = cabecalho.getCell(i + 1);
        cell.value = nome;
        cell.font = { name: FONTE, size: 11, bold: true, color: { argb: COR.textoCabecalho } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.cabecalho } };
        // Texto: à esquerda. Números: à direita (acima dos valores), com recuo para sair de baixo da seta
        // (cada nível de recuo do Excel tem ~1 caractere; a seta tem ~16 px, então 3 níveis com folga).
        // Centralizados (Data, Tanque Cheio): a folga de ESPACO_FILTRO dos dois lados mantém o título longe da seta.
        const tipo = TIPOS[i];
        cell.alignment = tipo === 'texto'
            ? { vertical: 'middle', horizontal: 'left' }
            : tipo === 'data' || tipo === 'centro'
                ? { vertical: 'middle', horizontal: 'center' }
                : { vertical: 'middle', horizontal: 'right', indent: 3 };
        cell.border = bordaFina;
    });

    // Dados: zebra suave, fios finos, números e datas com tipo de verdade.
    // Texto do usuário vai sempre como texto: o exceljs só grava fórmula quando recebe { formula }.
    linhas.forEach((l, i) => {
        const valores = [
            paraData(l.data), l.tipo, l.descricao, l.km, l.litros, l.precoLitro, l.tanqueCheio || null,
            l.valorPeca, l.valorMaoObra, l.valorTotal, l.proximaTroca || null,
            ehLink(l.link) ? { text: l.link, hyperlink: l.link } : (l.link || null)
        ];
        const row = ws.getRow(LINHA_CABECALHO + 1 + i);
        const fundo = i % 2 === 0 ? COR.branco : COR.zebra;
        valores.forEach((valor, c) => {
            const cell = row.getCell(c + 1);
            const tipo = TIPOS[c];
            cell.value = valor;
            cell.font = { name: FONTE, size: 11, color: { argb: COR.texto } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fundo } };
            cell.border = bordaFina;
            cell.alignment = { vertical: 'top', horizontal: tipo === 'data' || tipo === 'centro' ? 'center' : undefined };
            if (FORMATOS[tipo]) cell.numFmt = FORMATOS[tipo];
        });
        if (ehLink(l.link)) row.getCell(12).font = { name: FONTE, size: 11, color: { argb: COR.link }, underline: true };
    });

    // Total Geral: soma (com fórmula) dos valores em reais, em destaque
    const primeira = LINHA_CABECALHO + 1;
    const ultima = LINHA_CABECALHO + linhas.length;
    const total = ws.getRow(ultima + 1);
    total.height = 22;
    for (let c = 1; c <= COLUNAS.length; c++) {
        const cell = total.getCell(c);
        cell.font = { name: FONTE, size: 11, bold: true, color: { argb: COR.cabecalho } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.totalFundo } };
        cell.border = { ...bordaFina, top: { style: 'medium', color: { argb: COR.cabecalho } } };
        cell.alignment = { vertical: 'middle' };
    }
    total.getCell(1).value = 'Total Geral';
    const campos = { 8: 'valorPeca', 9: 'valorMaoObra', 10: 'valorTotal' };
    for (const c of COLUNAS_MOEDA) {
        const letra = String.fromCharCode(64 + c);
        const soma = Math.round(linhas.reduce((s, l) => s + (l[campos[c]] || 0), 0) * 100) / 100;
        const cell = total.getCell(c);
        cell.value = linhas.length ? { formula: `SUM(${letra}${primeira}:${letra}${ultima})`, result: soma } : 0;
        cell.numFmt = MOEDA;
    }

    // Largura de cada coluna pelo texto mais longo (cabeçalho em negrito, dados e total), para nada ficar cortado.
    // O que passa do limite quebra linha, e a altura da linha cresce para mostrar tudo.
    const larguras = COLUNAS.map((nome, c) => {
        const textos = [nome, ...linhas.map((l) => textoExibido([
            l.data, l.tipo, l.descricao, l.km, l.litros, l.precoLitro, l.tanqueCheio,
            l.valorPeca, l.valorMaoObra, l.valorTotal, l.proximaTroca, l.link
        ][c], TIPOS[c]))];
        if (COLUNAS_MOEDA.includes(c + 1)) textos.push(textoExibido(total.getCell(c + 1).value?.result ?? 0, 'moeda'));
        // Título em negrito é mais largo e precisa do espaço do filtro; centralizado, do espaço dos dois lados
        const folgaTitulo = ['data', 'centro'].includes(TIPOS[c]) ? ESPACO_FILTRO * 2 : ESPACO_FILTRO + 2;
        const titulo = nome.length * 1.15 + folgaTitulo;
        const maiorDado = Math.max(0, ...textos.slice(1).map(t => t.length)) + 3;
        return Math.min(Math.ceil(Math.max(titulo, maiorDado)), LARGURA_MAXIMA);
    });
    // O título não entra na conta: ele pode passar por cima das colunas vizinhas, que ficam vazias nessa linha
    larguras.forEach((largura, c) => { ws.getColumn(c + 1).width = largura; });

    linhas.forEach((l, i) => {
        const row = ws.getRow(LINHA_CABECALHO + 1 + i);
        let linhasDeTexto = 1;
        for (const c of [3, 11, 12]) {
            const exibido = textoExibido(c === 3 ? l.descricao : c === 11 ? l.proximaTroca : l.link, 'texto');
            if (exibido.length > larguras[c - 1] - 2) {
                row.getCell(c).alignment = { ...row.getCell(c).alignment, wrapText: true };
                linhasDeTexto = Math.max(linhasDeTexto, Math.ceil(exibido.length / (larguras[c - 1] - 2)));
            }
        }
        if (linhasDeTexto > 1) row.height = 15 * linhasDeTexto;
    });

    ws.autoFilter = { from: { row: LINHA_CABECALHO, column: 1 }, to: { row: Math.max(ultima, LINHA_CABECALHO), column: COLUNAS.length } };

    return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { gerarExtratoXlsx, LINHA_CABECALHO, LARGURA_MAXIMA, ESPACO_FILTRO };
