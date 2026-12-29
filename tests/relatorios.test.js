// Fase 4 (parte 2): relatório anual por categoria e extrato CSV completo.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { montarRelatorio } = require('../server/relatorio');
const { gerarExtratoCsv, COLUNAS } = require('../server/extrato');
const { db, iniciar, parar, chamar, tokenDe } = require('./helpers');

before(iniciar);
after(parar);

// ==================== Relatório anual ====================
const linhas = [
    { categoria: 'combustivel', mes: '2026-01', total: '300.00' },
    { categoria: 'combustivel', mes: '2026-03', total: '250.50' },
    { categoria: 'fixos', mes: '2026-01', total: '150.00' },
    { categoria: 'manutencoes', mes: '2026-03', total: '420.00' },
    { categoria: 'parcelas', mes: '2026-12', total: '899.90' }
];

test('relatório: soma por mês e por categoria, com os 12 meses sempre presentes', () => {
    const r = montarRelatorio(2026, linhas, { min: null, max: null }, '2026-12-29');

    assert.equal(r.meses.length, 12);
    assert.deepEqual(r.meses[0], { mes: '2026-01', combustivel: 300, fixos: 150, manutencoes: 0, parcelas: 0, total: 450 });
    assert.equal(r.meses[1].total, 0);
    assert.equal(r.meses[2].total, 670.5);
    assert.deepEqual(r.categorias, { combustivel: 550.5, fixos: 150, manutencoes: 420, parcelas: 899.9 });
    assert.equal(r.total, 2020.4);
});

test('relatório: média mensal usa só os meses já decorridos no ano atual', () => {
    assert.equal(montarRelatorio(2026, linhas, {}, '2026-03-15').media_mensal, 673.47); // 2020,40 / 3
    assert.equal(montarRelatorio(2026, linhas, {}, '2027-02-01').media_mensal, 168.37); // / 12
    assert.equal(montarRelatorio(2028, [], {}, '2026-12-29').media_mensal, null);
});

test('relatório: custo por km quando há leituras de hodômetro no ano', () => {
    const r = montarRelatorio(2026, linhas, { min: 140000, max: 150000 }, '2026-12-29');
    assert.equal(r.km_rodados, 10000);
    assert.equal(r.custo_por_km, 0.2);
    assert.equal(montarRelatorio(2026, linhas, { min: 140000, max: 140000 }, '2026-12-29').custo_por_km, null);
});

test('relatório: GET /relatorio/:ano filtra o ano inteiro e valida o ano', async () => {
    db.responder((sql) => {
        if (sql.startsWith('SELECT * FROM veiculos')) return [[{ id: 100, usuario_id: 1 }]];
        if (sql.includes('MIN(km)')) return [[{ min: null, max: null }]];
        return [linhas];
    });
    const token = tokenDe(1);

    const res = await chamar('GET', '/api/dados/100/relatorio/2026', { token });
    const invalido = await chamar('GET', '/api/dados/100/relatorio/abc', { token });

    assert.equal(res.status, 200);
    assert.equal(res.json.total, 2020.4);
    const params = db.consultas('UNION ALL')[0].params;
    assert.deepEqual(params.slice(0, 6), ['100', '2026-01-01', '2027-01-01', '100', '2026-01', '2026-12']);
    assert.equal(invalido.status, 400);
});

// ==================== Extrato CSV ====================
const linhasCsv = (csv) => csv.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean).map(l => l.split(';'));

const dados = {
    manutencoes: [{ id: 1, titulo: 'Troca de óleo', data_servico: new Date('2026-03-10T00:00:00Z'), km_servico: 145000, km_proxima: 155000, data_proxima: '2027-03', valor: '180.00', valor_mao_obra: '60.00', link_comprovante: 'https://drive.google.com/x' }],
    abastecimentos: [{ id: 2, data_abastecimento: '2026-03-10', valor: '240.00', km: 145100, litros: '40.00', tanque_cheio: 1 }],
    pagamentosFixos: [{ id: 3, mes_ano: '2026-01', valor_pago: '150.00', data_pagamento: '2026-01-05', titulo: 'Seguro', link_pasta_drive: null }],
    parcelas: [{ id: 4, numero_parcela: 7, valor_pago: '899.90', data_pagamento: '2026-02-10', observacao: 'Paga com atraso' }],
    parcelasTotais: 48
};

test('extrato: UTF-8 com BOM, separador ";", linhas CRLF e as colunas pedidas', () => {
    const csv = gerarExtratoCsv(dados);

    assert.ok(csv.startsWith('\uFEFF'));
    assert.equal(csv.split('\r\n')[0], '\uFEFFData;Tipo;Descrição;KM;Litros;Preço/L (R$);Tanque Cheio;Valor Peça/Serviço (R$);Valor Mão de Obra (R$);Valor Total (R$);Próxima Troca (KM ou Data);Link/Observação');
    for (const linha of linhasCsv(csv)) assert.equal(linha.length, COLUNAS.length);
});

test('extrato: todos os tipos em ordem de data, com os campos de cada um', () => {
    const [, ...linhas] = linhasCsv(gerarExtratoCsv(dados));

    assert.deepEqual(linhas.map(l => [l[0], l[1]]), [
        ['05/01/2026', 'Despesa fixa'],
        ['10/02/2026', 'Parcela'],
        ['10/03/2026', 'Manutenção'],
        ['10/03/2026', 'Combustível']
    ]);
    const [fixa, parcela, manutencao, combustivel] = linhas;
    assert.deepEqual(manutencao, ['10/03/2026', 'Manutenção', 'Troca de óleo', '145000', '', '', '', '180,00', '60,00', '240,00', '155000 km ou 03/2027', 'https://drive.google.com/x']);
    assert.deepEqual(combustivel, ['10/03/2026', 'Combustível', 'Abastecimento', '145100', '40,00', '6,000', 'Sim', '', '', '240,00', '', '']);
    assert.equal(fixa[2], 'Seguro (ref. 01/2026)');
    assert.equal(fixa[9], '150,00');
    assert.deepEqual([parcela[2], parcela[9], parcela[11]], ['Parcela 7/48', '899,90', 'Paga com atraso']);
});

test('extrato: abastecimento sem litros não tem preço por litro', () => {
    const [, linha] = linhasCsv(gerarExtratoCsv({ abastecimentos: [{ id: 1, data_abastecimento: '2026-01-01', valor: '100', km: null, litros: null, tanque_cheio: 0 }] }));
    assert.deepEqual(linha.slice(3, 7), ['', '', '', 'Não']);
});

test('extrato: texto com ";" ou aspas vai entre aspas, e fórmulas viram texto', () => {
    const csv = gerarExtratoCsv({
        manutencoes: [
            { id: 1, titulo: 'Pastilha; disco "dianteiro"', data_servico: '2026-01-01', valor: 0, valor_mao_obra: 0 },
            { id: 2, titulo: '=HYPERLINK("http://golpe")', data_servico: '2026-01-02', valor: 0, valor_mao_obra: 0 }
        ]
    });
    assert.ok(csv.includes('"Pastilha; disco ""dianteiro"""'));
    assert.ok(csv.includes(`"'=HYPERLINK(""http://golpe"")"`));
});

test('extrato: GET /extrato.csv devolve arquivo para download com o histórico do veículo', async () => {
    db.responder((sql) => {
        if (sql.startsWith('SELECT * FROM veiculos')) return [[{ id: 100, usuario_id: 1, modelo: 'VW Gol G3 1.0', parcelas_totais: 48 }]];
        if (sql.includes('FROM manutencoes')) return [dados.manutencoes];
        if (sql.includes('FROM abastecimentos')) return [dados.abastecimentos];
        if (sql.includes('FROM pagamentos_fixos')) return [dados.pagamentosFixos];
        if (sql.includes('FROM parcelas_pagas')) return [dados.parcelas];
    });

    const res = await fetch(`${require('./helpers').base()}/api/dados/100/extrato.csv`, { headers: { Authorization: 'Bearer ' + tokenDe(1) } });
    const bytes = Buffer.from(await res.arrayBuffer());

    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/csv; charset=utf-8/);
    assert.match(res.headers.get('content-disposition'), /^attachment; filename="dicar-extrato-vw-gol-g3-1-0-\d{4}-\d{2}-\d{2}\.csv"$/);
    assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF], 'BOM UTF-8 nos primeiros bytes');
    assert.equal(bytes.toString('utf8').split('\r\n').filter(Boolean).length, 5);
    assert.ok(db.consultas('FROM pagamentos_fixos')[0].sql.includes('df.veiculo_id = ?'));
});
