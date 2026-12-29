// Extrato em Excel (.xlsx): gera a planilha, abre de volta e confere conteúdo, tipos e estilo.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { gerarExtratoXlsx, LINHA_CABECALHO, LARGURA_MAXIMA, ESPACO_FILTRO } = require('../server/extratoXlsx');
const { gerarExtratoCsv, COLUNAS } = require('../server/extrato');
const { db, iniciar, parar, tokenDe, base } = require('./helpers');

before(iniciar);
after(parar);

const dados = {
    manutencoes: [
        { id: 1, titulo: 'Troca de óleo', data_servico: new Date('2026-03-10T00:00:00Z'), km_servico: 145000, km_proxima: 155000, data_proxima: '2027-03', valor: '180.00', valor_mao_obra: '60.00', link_comprovante: 'https://drive.google.com/x' },
        { id: 5, titulo: '=HYPERLINK("http://golpe")', data_servico: '2026-04-01', valor: '420', valor_mao_obra: '0' }
    ],
    abastecimentos: [{ id: 2, data_abastecimento: '2026-03-10', valor: '240.00', km: 145100, litros: '40.00', tanque_cheio: 1 }],
    pagamentosFixos: [{ id: 3, mes_ano: '2026-01', valor_pago: '150.00', data_pagamento: '2026-01-05', titulo: 'Seguro', link_pasta_drive: null }],
    parcelas: [{ id: 4, numero_parcela: 7, valor_pago: '899.90', data_pagamento: '2026-02-10', observacao: 'Paga com atraso' }],
    parcelasTotais: 48
};
const veiculo = { modelo: 'VW Gol G3', ano: 2004 };

async function abrir(buffer) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    return wb.getWorksheet('Extrato');
}

test('xlsx: título, cabeçalho com as colunas do CSV, congelado e com filtro', async () => {
    const ws = await abrir(await gerarExtratoXlsx(dados, { veiculo, hoje: '2026-12-29' }));

    assert.equal(ws.getCell('A1').value, 'Extrato do VW Gol G3 (2004)');
    assert.equal(ws.getCell('A2').value, 'Gerado pelo DiCar em 29/12/2026 · 5 lançamentos');
    assert.deepEqual(ws.getRow(LINHA_CABECALHO).values.slice(1), COLUNAS);
    assert.equal(ws.getRow(LINHA_CABECALHO).getCell(1).font.bold, true);
    assert.equal(ws.views[0].state, 'frozen');
    assert.equal(ws.views[0].ySplit, LINHA_CABECALHO);
    assert.ok(ws.autoFilter, 'cabeçalho com filtro');
});

test('xlsx: mesmas linhas e ordem do CSV', async () => {
    const ws = await abrir(await gerarExtratoXlsx(dados, { veiculo, hoje: '2026-12-29' }));
    const csvTipos = gerarExtratoCsv(dados).split('\r\n').slice(1).filter(Boolean).map(l => l.split(';')[1]);
    const xlsxTipos = [1, 2, 3, 4, 5].map(i => ws.getRow(LINHA_CABECALHO + i).getCell(2).value);
    assert.deepEqual(xlsxTipos, csvTipos);
});

test('xlsx: datas, valores, KM e litros são números de verdade, com formato brasileiro', async () => {
    const ws = await abrir(await gerarExtratoXlsx(dados, { veiculo, hoje: '2026-12-29' }));
    const manutencao = ws.getRow(LINHA_CABECALHO + 3);
    const combustivel = ws.getRow(LINHA_CABECALHO + 4);

    assert.ok(manutencao.getCell(1).value instanceof Date);
    assert.equal(manutencao.getCell(1).value.toISOString().slice(0, 10), '2026-03-10');
    assert.equal(manutencao.getCell(1).numFmt, 'dd/mm/yyyy');
    assert.equal(manutencao.getCell(4).value, 145000);
    assert.equal(manutencao.getCell(10).value, 240);
    assert.equal(manutencao.getCell(10).numFmt, '[$R$-416] #,##0.00');
    assert.equal(manutencao.getCell(11).value, '155000 km ou 03/2027');
    assert.equal(combustivel.getCell(5).value, 40);
    assert.equal(combustivel.getCell(6).value, 6);
    assert.equal(combustivel.getCell(7).value, 'Sim');
});

test('xlsx: link vira hyperlink; texto do usuário que parece fórmula fica como texto', async () => {
    const ws = await abrir(await gerarExtratoXlsx(dados, { veiculo, hoje: '2026-12-29' }));

    const link = ws.getRow(LINHA_CABECALHO + 3).getCell(12).value;
    assert.equal(link.hyperlink, 'https://drive.google.com/x');
    const golpe = ws.getRow(LINHA_CABECALHO + 5).getCell(3);
    assert.equal(golpe.value, '=HYPERLINK("http://golpe")');
    assert.equal(golpe.type, ExcelJS.ValueType.String);
});

test('xlsx: linha de Total Geral com fórmula SUM e o valor já calculado', async () => {
    const ws = await abrir(await gerarExtratoXlsx(dados, { veiculo, hoje: '2026-12-29' }));
    const total = ws.getRow(LINHA_CABECALHO + 6);

    assert.equal(total.getCell(1).value, 'Total Geral');
    assert.equal(total.getCell(8).value.result, 600);
    assert.equal(total.getCell(9).value.result, 60);
    assert.equal(total.getCell(10).numFmt, '[$R$-416] #,##0.00');
    assert.equal(total.getCell(10).value.formula, `SUM(J${LINHA_CABECALHO + 1}:J${LINHA_CABECALHO + 5})`);
    assert.equal(total.getCell(10).value.result, 1949.9);
    assert.equal(total.getCell(10).font.bold, true);
});

test('xlsx: veículo sem nenhum registro gera planilha só com cabeçalho e total zero', async () => {
    const ws = await abrir(await gerarExtratoXlsx({}, { veiculo, hoje: '2026-12-29' }));
    assert.equal(ws.getCell('A2').value, 'Gerado pelo DiCar em 29/12/2026 · 0 lançamentos');
    assert.equal(ws.getRow(LINHA_CABECALHO + 1).getCell(1).value, 'Total Geral');
    assert.equal(ws.getRow(LINHA_CABECALHO + 1).getCell(10).value, 0);
});

test('xlsx: GET /extrato.xlsx devolve a planilha para download', async () => {
    db.responder((sql) => {
        if (sql.startsWith('SELECT * FROM veiculos')) return [[{ id: 100, usuario_id: 1, modelo: 'VW Gol G3 1.0', ano: 2004, parcelas_totais: 48 }]];
        if (sql.includes('FROM manutencoes')) return [dados.manutencoes];
        if (sql.includes('FROM abastecimentos')) return [dados.abastecimentos];
        if (sql.includes('FROM pagamentos_fixos')) return [dados.pagamentosFixos];
        if (sql.includes('FROM parcelas_pagas')) return [dados.parcelas];
    });

    const res = await fetch(`${base()}/api/dados/100/extrato.xlsx`, { headers: { Authorization: 'Bearer ' + tokenDe(1) } });
    const bytes = Buffer.from(await res.arrayBuffer());

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.match(res.headers.get('content-disposition'), /^attachment; filename="dicar-extrato-vw-gol-g3-1-0-\d{4}-\d{2}-\d{2}\.xlsx"$/);
    assert.equal(bytes.subarray(0, 2).toString(), 'PK', 'arquivo .xlsx é um zip');
    const ws = await abrir(bytes);
    assert.equal(ws.getCell('A1').value, 'Extrato do VW Gol G3 1.0 (2004)');
});

// ==================== Estilo pedido ====================
const argb = (cell) => cell.fill && cell.fill.fgColor && cell.fill.fgColor.argb;

test('xlsx: cabeçalho azul-escuro #1E3A8A com texto branco em negrito', async () => {
    const ws = await abrir(await gerarExtratoXlsx(dados, { veiculo, hoje: '2026-12-29' }));
    for (let c = 1; c <= COLUNAS.length; c++) {
        const cell = ws.getRow(LINHA_CABECALHO).getCell(c);
        assert.equal(argb(cell), 'FF1E3A8A');
        assert.equal(cell.font.color.argb, 'FFFFFFFF');
        assert.equal(cell.font.bold, true);
    }
});

test('xlsx: zebra suave (branco e #F8FAFC) e bordas finas #E2E8F0 em todas as células de dados', async () => {
    const ws = await abrir(await gerarExtratoXlsx(dados, { veiculo, hoje: '2026-12-29' }));
    for (let i = 1; i <= 5; i++) {
        const esperado = i % 2 === 1 ? 'FFFFFFFF' : 'FFF8FAFC';
        for (let c = 1; c <= COLUNAS.length; c++) {
            const cell = ws.getRow(LINHA_CABECALHO + i).getCell(c);
            assert.equal(argb(cell), esperado, `linha ${i}, coluna ${c}`);
            for (const lado of ['top', 'left', 'bottom', 'right']) {
                assert.equal(cell.border[lado].style, 'thin');
                assert.equal(cell.border[lado].color.argb, 'FFE2E8F0');
            }
        }
    }
});

test('xlsx: Total Geral em destaque (negrito, fundo próprio e linha superior marcada)', async () => {
    const ws = await abrir(await gerarExtratoXlsx(dados, { veiculo, hoje: '2026-12-29' }));
    const total = ws.getRow(LINHA_CABECALHO + 6);
    for (let c = 1; c <= COLUNAS.length; c++) {
        assert.equal(total.getCell(c).font.bold, true);
        assert.equal(argb(total.getCell(c)), 'FFEFF6FF');
        assert.equal(total.getCell(c).border.top.style, 'medium');
    }
});

test('xlsx: largura das colunas cabe o maior texto (cabeçalho e dados), e o que passa do limite quebra linha', async () => {
    const linkLongo = 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-pasta-de-notas-fiscais-do-carro';
    const comLink = { ...dados, manutencoes: [{ ...dados.manutencoes[0], link_comprovante: linkLongo }] };
    const ws = await abrir(await gerarExtratoXlsx(comLink, { veiculo, hoje: '2026-12-29' }));

    COLUNAS.forEach((nome, i) => assert.ok(ws.getColumn(i + 1).width >= nome.length, `coluna "${nome}" mais estreita que o cabeçalho`));
    assert.ok(ws.getColumn(3).width >= 'Seguro (ref. 01/2026)'.length);
    assert.ok(ws.getColumn(10).width >= 'R$ 1.949,90'.length);
    assert.equal(ws.getColumn(12).width, LARGURA_MAXIMA);
    const linhaDoLink = [1, 2, 3, 4].map(i => ws.getRow(LINHA_CABECALHO + i)).find(r => r.getCell(12).value && r.getCell(12).value.hyperlink);
    assert.equal(linhaDoLink.getCell(12).alignment.wrapText, true);
    assert.ok(linhaDoLink.height > 15, 'a linha cresce para mostrar o link inteiro');
});

test('xlsx: título de coluna não fica embaixo do botão do filtro', async () => {
    const ws = await abrir(await gerarExtratoXlsx(dados, { veiculo, hoje: '2026-12-29' }));
    const cabecalho = ws.getRow(LINHA_CABECALHO);

    COLUNAS.forEach((nome, i) => {
        const cell = cabecalho.getCell(i + 1);
        const largura = ws.getColumn(i + 1).width;
        const al = cell.alignment;
        // Toda coluna tem espaço para o título e para a seta do filtro
        assert.ok(largura >= nome.length + ESPACO_FILTRO, `"${nome}": largura ${largura} sem espaço para o filtro`);
        // Título à direita precisa de recuo, senão a seta fica em cima dele
        if (al.horizontal === 'right') assert.ok(al.indent >= 1, `"${nome}" alinhado à direita sem recuo`);
        // Título centralizado precisa da folga dos dois lados
        if (al.horizontal === 'center') assert.ok(largura >= nome.length + ESPACO_FILTRO * 2, `"${nome}" centralizado sem folga`);
    });
    // As colunas estreitas que motivaram o ajuste
    assert.ok(ws.getColumn(4).width >= 'KM'.length + ESPACO_FILTRO + 2);
    assert.equal(cabecalho.getCell(4).alignment.horizontal, 'right');
});
