const express = require('express');
const db = require('../config/db');
const verificarToken = require('../middlewares/auth');
const exigirDonoVeiculo = require('../middlewares/donoVeiculo');
const { r, aplicar, validar } = require('../validacao');
const { registrarKm } = require('../hodometro');
const { calcularConsumo } = require('../consumo');
const { calcularLembretes, hojeNoBrasil } = require('../lembretes');
const { montarRelatorio } = require('../relatorio');
const { gerarExtratoCsv, nomeArquivoExtrato } = require('../extrato');

const router = express.Router();
router.use(verificarToken);
// Toda rota abaixo tem :veiculoId e só executa se o veículo for do usuário logado.
// Recursos filhos (pendência, pagamento etc.) ainda precisam filtrar por veiculo_id na query.
router.param('veiculoId', exigirDonoVeiculo);

// Diz se um UPDATE/DELETE encontrou o registro neste veículo (senão a rota responde 404).
// Com 0 linhas afetadas conferimos se o registro existe: num UPDATE com os mesmos valores,
// o servidor pode responder 0 mesmo com o registro lá. `tabela` é sempre uma constante do código.
async function encontrou(result, tabela, id, veiculoId) {
    if (result.affectedRows > 0) return true;
    const [rows] = await db.query(`SELECT id FROM ${tabela} WHERE id = ? AND veiculo_id = ?`, [id, veiculoId]);
    return rows.length > 0;
}

// ==================== SCHEMAS DE ENTRADA ====================
// Limites seguem as colunas de db/schema.sql
const schemaPendencia = {
    titulo: r.texto(120),
    prioridade: r.opcao(['ALTA', 'MEDIA', 'BAIXA'], { padrao: 'MEDIA' })
};

const camposServico = {
    data_servico: r.data(),
    km_servico: r.inteiro(0, 9999999, { padrao: null }),
    km_proxima: r.inteiro(0, 9999999, { padrao: null }),
    data_proxima: r.mesAno({ padrao: null }),
    valor: r.dinheiro({ padrao: 0 }),
    valor_mao_obra: r.dinheiro({ padrao: 0 }),
    link_comprovante: r.link()
};
const schemaManutencao = { titulo: r.texto(120), ...camposServico };

const schemaFixo = {
    titulo: r.texto(100),
    valor_padrao: r.dinheiro(),
    dia_vencimento: r.inteiro(1, 31, { padrao: 10 }),
    link_pasta_drive: r.link()
};

const schemaPagamentoFixo = {
    mes_ano: r.mesAno(),
    valor_pago: r.dinheiro(),
    data_pagamento: r.data()
};

const schemaAbastecimento = {
    data_abastecimento: r.data(),
    valor: r.dinheiro(),
    // Opcionais; com km, litros e tanque cheio o app calcula o consumo
    km: r.inteiro(0, 9999999, { padrao: null }),
    litros: r.decimal(9999.99, { padrao: null }),
    tanque_cheio: r.booleano()
};

// ==================== PENDÊNCIAS ====================
router.get('/:veiculoId/pendencias', async (req, res) => {
    const [rows] = await db.query(
        "SELECT * FROM pendencias WHERE veiculo_id = ? ORDER BY FIELD(prioridade, 'ALTA', 'MEDIA', 'BAIXA'), id DESC",
        [req.params.veiculoId]
    );
    res.json(rows);
});

router.post('/:veiculoId/pendencias', validar(schemaPendencia), async (req, res) => {
    const { titulo, prioridade } = req.dados;
    await db.query(
        'INSERT INTO pendencias (veiculo_id, titulo, prioridade) VALUES (?, ?, ?)',
        [req.params.veiculoId, titulo, prioridade]
    );
    res.status(201).json({ mensagem: 'Pendência adicionada!' });
});

router.put('/:veiculoId/pendencias/:pendenciaId', validar(schemaPendencia), async (req, res) => {
    const { titulo, prioridade } = req.dados;
    const [result] = await db.query(
        'UPDATE pendencias SET titulo = ?, prioridade = ? WHERE id = ? AND veiculo_id = ?',
        [titulo, prioridade, req.params.pendenciaId, req.params.veiculoId]
    );
    if (!(await encontrou(result, 'pendencias', req.params.pendenciaId, req.params.veiculoId))) {
        return res.status(404).json({ erro: 'Pendência não encontrada.' });
    }
    res.json({ mensagem: 'Pendência atualizada!' });
});

router.post('/:veiculoId/pendencias/:pendenciaId/concluir', async (req, res) => {
    const body = req.body || {};
    const salvarHistorico = r.booleano()(body.salvarHistorico);
    // Os dados do serviço só são exigidos quando a pendência vai para o histórico
    const servico = salvarHistorico ? aplicar(camposServico, body) : null;

    // Transação: a manutenção só é gravada se a pendência for apagada, e vice-versa.
    // O FOR UPDATE trava a pendência: uma segunda conclusão em paralelo (clique duplo)
    // espera esta terminar, não a encontra mais e responde 404, sem duplicar o histórico.
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [pRows] = await conn.query(
            'SELECT * FROM pendencias WHERE id = ? AND veiculo_id = ? FOR UPDATE',
            [req.params.pendenciaId, req.params.veiculoId]
        );
        if (pRows.length === 0) {
            await conn.rollback();
            return res.status(404).json({ erro: 'Pendência não encontrada.' });
        }

        const item = pRows[0];
        if (servico) {
            const { data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante } = servico;
            await conn.query(
                'INSERT INTO manutencoes (veiculo_id, titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [req.params.veiculoId, item.titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante]
            );
        }

        await conn.query('DELETE FROM pendencias WHERE id = ?', [item.id]);
        await conn.commit();
        if (servico) await registrarKm(req.params.veiculoId, servico.km_servico);
        res.json({ mensagem: 'Concluído!' });
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
});

router.delete('/:veiculoId/pendencias/:pendenciaId', async (req, res) => {
    const [result] = await db.query('DELETE FROM pendencias WHERE id = ? AND veiculo_id = ?', [req.params.pendenciaId, req.params.veiculoId]);
    if (!(await encontrou(result, 'pendencias', req.params.pendenciaId, req.params.veiculoId))) {
        return res.status(404).json({ erro: 'Pendência não encontrada.' });
    }
    res.json({ mensagem: 'Pendência removida.' });
});

// ==================== RELATÓRIO ANUAL ====================
// Gastos do ano por mês e por categoria (ver server/relatorio.js). Mesmas regras do resumo do mês:
// fixos pelo mês de referência do pagamento; o resto pela data em que aconteceu.
router.get('/:veiculoId/relatorio/:ano', async (req, res) => {
    const { veiculoId } = req.params;
    const ano = r.inteiro(2000, 2100)(req.params.ano, 'ano');
    const inicio = `${ano}-01-01`;
    const fim = `${ano + 1}-01-01`;

    const [linhas] = await db.query(
        `SELECT 'combustivel' AS categoria, DATE_FORMAT(data_abastecimento, '%Y-%m') AS mes, SUM(valor) AS total
           FROM abastecimentos WHERE veiculo_id = ? AND data_abastecimento >= ? AND data_abastecimento < ?
           GROUP BY mes
         UNION ALL
         SELECT 'fixos', pf.mes_ano, SUM(pf.valor_pago)
           FROM pagamentos_fixos pf JOIN despesas_fixas df ON df.id = pf.despesa_fixa_id
           WHERE df.veiculo_id = ? AND pf.mes_ano >= ? AND pf.mes_ano <= ?
           GROUP BY pf.mes_ano
         UNION ALL
         SELECT 'manutencoes', DATE_FORMAT(data_servico, '%Y-%m'), SUM(valor + COALESCE(valor_mao_obra, 0))
           FROM manutencoes WHERE veiculo_id = ? AND data_servico >= ? AND data_servico < ?
           GROUP BY DATE_FORMAT(data_servico, '%Y-%m')
         UNION ALL
         SELECT 'parcelas', DATE_FORMAT(data_pagamento, '%Y-%m'), SUM(valor_pago)
           FROM parcelas_pagas WHERE veiculo_id = ? AND data_pagamento >= ? AND data_pagamento < ?
           GROUP BY DATE_FORMAT(data_pagamento, '%Y-%m')`,
        [veiculoId, inicio, fim, veiculoId, `${ano}-01`, `${ano}-12`, veiculoId, inicio, fim, veiculoId, inicio, fim]
    );
    const [[km]] = await db.query(
        'SELECT MIN(km) AS min, MAX(km) AS max FROM abastecimentos WHERE veiculo_id = ? AND km IS NOT NULL AND data_abastecimento >= ? AND data_abastecimento < ?',
        [veiculoId, inicio, fim]
    );

    res.json(montarRelatorio(ano, linhas, km, hojeNoBrasil()));
});

// ==================== EXTRATO (CSV e Excel) ====================
// Todo o histórico do veículo, nos dois formatos, com as mesmas linhas (ver server/extrato.js)
async function buscarDadosExtrato(req) {
    const { veiculoId } = req.params;
    const [[manutencoes], [abastecimentos], [pagamentosFixos], [parcelas]] = await Promise.all([
        db.query('SELECT id, titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante FROM manutencoes WHERE veiculo_id = ?', [veiculoId]),
        db.query('SELECT id, data_abastecimento, valor, km, litros, tanque_cheio FROM abastecimentos WHERE veiculo_id = ?', [veiculoId]),
        db.query(
            `SELECT pf.id, pf.mes_ano, pf.valor_pago, pf.data_pagamento, df.titulo, df.link_pasta_drive
               FROM pagamentos_fixos pf JOIN despesas_fixas df ON df.id = pf.despesa_fixa_id
              WHERE df.veiculo_id = ?`,
            [veiculoId]
        ),
        db.query('SELECT id, numero_parcela, valor_pago, data_pagamento, observacao FROM parcelas_pagas WHERE veiculo_id = ?', [veiculoId])
    ]);
    return { manutencoes, abastecimentos, pagamentosFixos, parcelas, parcelasTotais: req.veiculo.parcelas_totais };
}

function enviarArquivo(res, conteudo, tipo, nome) {
    res.set('Content-Type', tipo);
    res.set('Content-Disposition', `attachment; filename="${nome}"`);
    res.send(conteudo);
}

router.get('/:veiculoId/extrato.csv', async (req, res) => {
    const csv = gerarExtratoCsv(await buscarDadosExtrato(req));
    enviarArquivo(res, csv, 'text/csv; charset=utf-8', nomeArquivoExtrato(req.veiculo.modelo, hojeNoBrasil(), 'csv'));
});

router.get('/:veiculoId/extrato.xlsx', async (req, res) => {
    // exceljs é grande: só é carregado quando alguém baixa a planilha
    const { gerarExtratoXlsx } = require('../extratoXlsx');
    const hoje = hojeNoBrasil();
    const xlsx = await gerarExtratoXlsx(await buscarDadosExtrato(req), { veiculo: req.veiculo, hoje });
    enviarArquivo(res, xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', nomeArquivoExtrato(req.veiculo.modelo, hoje, 'xlsx'));
});

// ==================== LEMBRETES ====================
// Próximas manutenções a partir de km_proxima / data_proxima (ver server/lembretes.js)
router.get('/:veiculoId/lembretes', async (req, res) => {
    const [manutencoes] = await db.query(
        'SELECT id, titulo, data_servico, km_proxima, data_proxima FROM manutencoes WHERE veiculo_id = ?',
        [req.params.veiculoId]
    );
    res.json({ km_atual: req.veiculo.km_atual ?? null, lembretes: calcularLembretes(manutencoes, req.veiculo.km_atual ?? null) });
});

// ==================== MANUTENÇÕES ====================
router.get('/:veiculoId/manutencoes', async (req, res) => {
    const [rows] = await db.query('SELECT * FROM manutencoes WHERE veiculo_id = ? ORDER BY data_servico DESC, id DESC', [req.params.veiculoId]);
    res.json(rows);
});

router.post('/:veiculoId/manutencoes', validar(schemaManutencao), async (req, res) => {
    const { titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante } = req.dados;
    await db.query(
        'INSERT INTO manutencoes (veiculo_id, titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [req.params.veiculoId, titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante]
    );
    await registrarKm(req.params.veiculoId, km_servico);
    res.status(201).json({ mensagem: 'Manutenção registrada!' });
});

router.put('/:veiculoId/manutencoes/:manutencaoId', validar(schemaManutencao), async (req, res) => {
    const { titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante } = req.dados;
    const [result] = await db.query(
        'UPDATE manutencoes SET titulo = ?, data_servico = ?, km_servico = ?, km_proxima = ?, data_proxima = ?, valor = ?, valor_mao_obra = ?, link_comprovante = ? WHERE id = ? AND veiculo_id = ?',
        [titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante, req.params.manutencaoId, req.params.veiculoId]
    );
    if (!(await encontrou(result, 'manutencoes', req.params.manutencaoId, req.params.veiculoId))) {
        return res.status(404).json({ erro: 'Manutenção não encontrada.' });
    }
    await registrarKm(req.params.veiculoId, km_servico);
    res.json({ mensagem: 'Manutenção atualizada!' });
});

router.delete('/:veiculoId/manutencoes/:manutencaoId', async (req, res) => {
    const [result] = await db.query('DELETE FROM manutencoes WHERE id = ? AND veiculo_id = ?', [req.params.manutencaoId, req.params.veiculoId]);
    if (!(await encontrou(result, 'manutencoes', req.params.manutencaoId, req.params.veiculoId))) {
        return res.status(404).json({ erro: 'Manutenção não encontrada.' });
    }
    res.json({ mensagem: 'Manutenção removida.' });
});

// ==================== CUSTOS MENSAIS (FIXOS + GASOLINA) ====================
router.get('/:veiculoId/custos/:mesAno', async (req, res) => {
    const { veiculoId } = req.params;
    const mesAno = r.mesAno()(req.params.mesAno, 'mês');

    const [fixos] = await db.query(
        `SELECT df.*, pf.id AS pagamento_id, pf.valor_pago, pf.data_pagamento
         FROM despesas_fixas df
         LEFT JOIN pagamentos_fixos pf ON pf.despesa_fixa_id = df.id AND pf.mes_ano = ?
         WHERE df.veiculo_id = ? AND df.ativo = TRUE`,
        [mesAno, veiculoId]
    );

    const [abastecimentos] = await db.query(
        "SELECT * FROM abastecimentos WHERE veiculo_id = ? AND DATE_FORMAT(data_abastecimento, '%Y-%m') = ? ORDER BY data_abastecimento DESC",
        [veiculoId, mesAno]
    );

    res.json({ fixos, abastecimentos });
});

// Total gasto no mês, somando todas as categorias. Fixos contam pelo mês de referência do
// pagamento (como na aba Custos); o resto, pela data em que aconteceu.
router.get('/:veiculoId/resumo/:mesAno', async (req, res) => {
    const { veiculoId } = req.params;
    const mesAno = r.mesAno()(req.params.mesAno, 'mês');
    const [ano, mes] = mesAno.split('-').map(Number);
    const inicio = `${mesAno}-01`;
    const fim = mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, '0')}-01`;

    const [[linha]] = await db.query(
        `SELECT
            (SELECT COALESCE(SUM(valor), 0) FROM abastecimentos
              WHERE veiculo_id = ? AND data_abastecimento >= ? AND data_abastecimento < ?) AS combustivel,
            (SELECT COALESCE(SUM(pf.valor_pago), 0) FROM pagamentos_fixos pf
              JOIN despesas_fixas df ON df.id = pf.despesa_fixa_id
              WHERE df.veiculo_id = ? AND pf.mes_ano = ?) AS fixos,
            (SELECT COALESCE(SUM(valor + COALESCE(valor_mao_obra, 0)), 0) FROM manutencoes
              WHERE veiculo_id = ? AND data_servico >= ? AND data_servico < ?) AS manutencoes,
            (SELECT COALESCE(SUM(valor_pago), 0) FROM parcelas_pagas
              WHERE veiculo_id = ? AND data_pagamento >= ? AND data_pagamento < ?) AS parcelas`,
        [veiculoId, inicio, fim, veiculoId, mesAno, veiculoId, inicio, fim, veiculoId, inicio, fim]
    );

    // DECIMAL chega como texto do mysql2
    const categorias = Object.fromEntries(Object.entries(linha).map(([nome, valor]) => [nome, Number(valor)]));
    const total = Math.round(Object.values(categorias).reduce((a, b) => a + b, 0) * 100) / 100;
    res.json({ mes: mesAno, total, categorias });
});

router.post('/:veiculoId/fixos', validar(schemaFixo), async (req, res) => {
    const { titulo, valor_padrao, dia_vencimento, link_pasta_drive } = req.dados;
    await db.query(
        'INSERT INTO despesas_fixas (veiculo_id, titulo, valor_padrao, dia_vencimento, link_pasta_drive) VALUES (?, ?, ?, ?, ?)',
        [req.params.veiculoId, titulo, valor_padrao, dia_vencimento, link_pasta_drive]
    );
    res.status(201).json({ mensagem: 'Despesa fixa criada!' });
});

router.put('/:veiculoId/fixos/:fixoId', validar(schemaFixo), async (req, res) => {
    const { titulo, valor_padrao, dia_vencimento, link_pasta_drive } = req.dados;
    const [result] = await db.query(
        'UPDATE despesas_fixas SET titulo = ?, valor_padrao = ?, dia_vencimento = ?, link_pasta_drive = ? WHERE id = ? AND veiculo_id = ?',
        [titulo, valor_padrao, dia_vencimento, link_pasta_drive, req.params.fixoId, req.params.veiculoId]
    );
    if (!(await encontrou(result, 'despesas_fixas', req.params.fixoId, req.params.veiculoId))) {
        return res.status(404).json({ erro: 'Despesa fixa não encontrada.' });
    }
    res.json({ mensagem: 'Despesa fixa atualizada!' });
});

router.delete('/:veiculoId/fixos/:fixoId', async (req, res) => {
    const [result] = await db.query('DELETE FROM despesas_fixas WHERE id = ? AND veiculo_id = ?', [req.params.fixoId, req.params.veiculoId]);
    if (!(await encontrou(result, 'despesas_fixas', req.params.fixoId, req.params.veiculoId))) {
        return res.status(404).json({ erro: 'Despesa fixa não encontrada.' });
    }
    res.json({ mensagem: 'Despesa fixa removida.' });
});

router.post('/:veiculoId/fixos/:fixoId/pagar', validar(schemaPagamentoFixo), async (req, res) => {
    const { mes_ano, valor_pago, data_pagamento } = req.dados;

    // A despesa fixa precisa pertencer ao veículo validado acima
    const [fixos] = await db.query('SELECT id FROM despesas_fixas WHERE id = ? AND veiculo_id = ?', [req.params.fixoId, req.params.veiculoId]);
    if (fixos.length === 0) return res.status(404).json({ erro: 'Despesa fixa não encontrada.' });

    try {
        await db.query(
            'INSERT INTO pagamentos_fixos (despesa_fixa_id, mes_ano, valor_pago, data_pagamento) VALUES (?, ?, ?, ?)',
            [req.params.fixoId, mes_ano, valor_pago, data_pagamento]
        );
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ erro: 'Esta despesa já foi paga neste mês.' });
        throw err;
    }
    res.status(201).json({ mensagem: 'Pagamento registrado!' });
});

router.delete('/:veiculoId/pagamentos-fixos/:pagamentoId', async (req, res) => {
    // O pagamento só é removido se a despesa fixa dele for do veículo validado acima
    const [result] = await db.query(
        `DELETE pf FROM pagamentos_fixos pf
         JOIN despesas_fixas df ON df.id = pf.despesa_fixa_id
         WHERE pf.id = ? AND df.veiculo_id = ?`,
        [req.params.pagamentoId, req.params.veiculoId]
    );
    if (result.affectedRows === 0) return res.status(404).json({ erro: 'Pagamento não encontrado.' });
    res.json({ mensagem: 'Pagamento desfeito.' });
});

router.post('/:veiculoId/abastecimentos', validar(schemaAbastecimento), async (req, res) => {
    const { data_abastecimento, valor, km, litros, tanque_cheio } = req.dados;
    await db.query(
        'INSERT INTO abastecimentos (veiculo_id, data_abastecimento, valor, km, litros, tanque_cheio) VALUES (?, ?, ?, ?, ?, ?)',
        [req.params.veiculoId, data_abastecimento, valor, km, litros, tanque_cheio]
    );
    await registrarKm(req.params.veiculoId, km);
    res.status(201).json({ mensagem: 'Abastecimento salvo!' });
});

// Consumo médio (km/l) e custo por km, de tanque cheio a tanque cheio (ver server/consumo.js)
router.get('/:veiculoId/consumo', async (req, res) => {
    const [abastecimentos] = await db.query(
        'SELECT id, data_abastecimento, valor, km, litros, tanque_cheio FROM abastecimentos WHERE veiculo_id = ? AND km IS NOT NULL ORDER BY km',
        [req.params.veiculoId]
    );
    res.json(calcularConsumo(abastecimentos));
});

router.put('/:veiculoId/abastecimentos/:id', validar(schemaAbastecimento), async (req, res) => {
    const { data_abastecimento, valor, km, litros, tanque_cheio } = req.dados;
    const [result] = await db.query(
        'UPDATE abastecimentos SET data_abastecimento = ?, valor = ?, km = ?, litros = ?, tanque_cheio = ? WHERE id = ? AND veiculo_id = ?',
        [data_abastecimento, valor, km, litros, tanque_cheio, req.params.id, req.params.veiculoId]
    );
    if (!(await encontrou(result, 'abastecimentos', req.params.id, req.params.veiculoId))) {
        return res.status(404).json({ erro: 'Abastecimento não encontrado.' });
    }
    await registrarKm(req.params.veiculoId, km);
    res.json({ mensagem: 'Abastecimento atualizado!' });
});

router.delete('/:veiculoId/abastecimentos/:id', async (req, res) => {
    const [result] = await db.query('DELETE FROM abastecimentos WHERE id = ? AND veiculo_id = ?', [req.params.id, req.params.veiculoId]);
    if (!(await encontrou(result, 'abastecimentos', req.params.id, req.params.veiculoId))) {
        return res.status(404).json({ erro: 'Abastecimento não encontrado.' });
    }
    res.json({ mensagem: 'Abastecimento removido.' });
});

module.exports = router;
