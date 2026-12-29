const express = require('express');
const db = require('../config/db');
const verificarToken = require('../middlewares/auth');

const router = express.Router();
router.use(verificarToken);

async function validarDonoVeiculo(veiculoId, usuarioId) {
    const [rows] = await db.query('SELECT id FROM veiculos WHERE id = ? AND usuario_id = ?', [veiculoId, usuarioId]);
    return rows.length > 0;
}

// ==================== PENDÊNCIAS ====================
router.get('/:veiculoId/pendencias', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const [rows] = await db.query(
        "SELECT * FROM pendencias WHERE veiculo_id = ? ORDER BY FIELD(prioridade, 'ALTA', 'MEDIA', 'BAIXA'), id DESC",
        [req.params.veiculoId]
    );
    res.json(rows);
});

router.post('/:veiculoId/pendencias', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const { titulo, prioridade } = req.body;
    await db.query(
        'INSERT INTO pendencias (veiculo_id, titulo, prioridade) VALUES (?, ?, ?)',
        [req.params.veiculoId, titulo, prioridade || 'MEDIA']
    );
    res.status(201).json({ mensagem: 'Pendência adicionada!' });
});

router.put('/:veiculoId/pendencias/:pendenciaId', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const { titulo, prioridade } = req.body;
    await db.query(
        'UPDATE pendencias SET titulo = ?, prioridade = ? WHERE id = ? AND veiculo_id = ?',
        [titulo, prioridade, req.params.pendenciaId, req.params.veiculoId]
    );
    res.json({ mensagem: 'Pendência atualizada!' });
});

router.post('/:veiculoId/pendencias/:pendenciaId/concluir', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const { salvarHistorico, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante } = req.body;

    const [pRows] = await db.query('SELECT * FROM pendencias WHERE id = ? AND veiculo_id = ?', [req.params.pendenciaId, req.params.veiculoId]);
    if (pRows.length === 0) return res.status(404).json({ erro: 'Pendência não encontrada.' });

    const item = pRows[0];
    if (salvarHistorico) {
        await db.query(
            'INSERT INTO manutencoes (veiculo_id, titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [req.params.veiculoId, item.titulo, data_servico, km_servico || null, km_proxima || null, data_proxima || null, valor || 0, valor_mao_obra || 0, link_comprovante || null]
        );
    }

    await db.query('DELETE FROM pendencias WHERE id = ?', [item.id]);
    res.json({ mensagem: 'Concluído!' });
});

router.delete('/:veiculoId/pendencias/:pendenciaId', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    await db.query('DELETE FROM pendencias WHERE id = ? AND veiculo_id = ?', [req.params.pendenciaId, req.params.veiculoId]);
    res.json({ mensagem: 'Pendência removida.' });
});

// ==================== MANUTENÇÕES ====================
router.get('/:veiculoId/manutencoes', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const [rows] = await db.query('SELECT * FROM manutencoes WHERE veiculo_id = ? ORDER BY data_servico DESC, id DESC', [req.params.veiculoId]);
    res.json(rows);
});

router.post('/:veiculoId/manutencoes', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const { titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante } = req.body;
    await db.query(
        'INSERT INTO manutencoes (veiculo_id, titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [req.params.veiculoId, titulo, data_servico, km_servico || null, km_proxima || null, data_proxima || null, valor || 0, valor_mao_obra || 0, link_comprovante || null]
    );
    res.status(201).json({ mensagem: 'Manutenção registrada!' });
});

router.put('/:veiculoId/manutencoes/:manutencaoId', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const { titulo, data_servico, km_servico, km_proxima, data_proxima, valor, valor_mao_obra, link_comprovante } = req.body;
    await db.query(
        'UPDATE manutencoes SET titulo = ?, data_servico = ?, km_servico = ?, km_proxima = ?, data_proxima = ?, valor = ?, valor_mao_obra = ?, link_comprovante = ? WHERE id = ? AND veiculo_id = ?',
        [titulo, data_servico, km_servico || null, km_proxima || null, data_proxima || null, valor || 0, valor_mao_obra || 0, link_comprovante || null, req.params.manutencaoId, req.params.veiculoId]
    );
    res.json({ mensagem: 'Manutenção atualizada!' });
});

router.delete('/:veiculoId/manutencoes/:manutencaoId', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    await db.query('DELETE FROM manutencoes WHERE id = ? AND veiculo_id = ?', [req.params.manutencaoId, req.params.veiculoId]);
    res.json({ mensagem: 'Manutenção removida.' });
});

// ==================== CUSTOS MENSAIS (FIXOS + GASOLINA) ====================
router.get('/:veiculoId/custos/:mesAno', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const { veiculoId, mesAno } = req.params;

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

router.post('/:veiculoId/fixos', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const { titulo, valor_padrao, dia_vencimento, link_pasta_drive } = req.body;
    await db.query(
        'INSERT INTO despesas_fixas (veiculo_id, titulo, valor_padrao, dia_vencimento, link_pasta_drive) VALUES (?, ?, ?, ?, ?)',
        [req.params.veiculoId, titulo, valor_padrao, dia_vencimento || 10, link_pasta_drive || null]
    );
    res.status(201).json({ mensagem: 'Despesa fixa criada!' });
});

router.put('/:veiculoId/fixos/:fixoId', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const { titulo, valor_padrao, dia_vencimento, link_pasta_drive } = req.body;
    await db.query(
        'UPDATE despesas_fixas SET titulo = ?, valor_padrao = ?, dia_vencimento = ?, link_pasta_drive = ? WHERE id = ? AND veiculo_id = ?',
        [titulo, valor_padrao, dia_vencimento, link_pasta_drive || null, req.params.fixoId, req.params.veiculoId]
    );
    res.json({ mensagem: 'Despesa fixa atualizada!' });
});

router.delete('/:veiculoId/fixos/:fixoId', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    await db.query('DELETE FROM despesas_fixas WHERE id = ? AND veiculo_id = ?', [req.params.fixoId, req.params.veiculoId]);
    res.json({ mensagem: 'Despesa fixa removida.' });
});

router.post('/:veiculoId/fixos/:fixoId/pagar', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const { mes_ano, valor_pago, data_pagamento } = req.body;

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
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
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

router.post('/:veiculoId/abastecimentos', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const { data_abastecimento, valor } = req.body;
    await db.query(
        'INSERT INTO abastecimentos (veiculo_id, data_abastecimento, valor) VALUES (?, ?, ?)',
        [req.params.veiculoId, data_abastecimento, valor]
    );
    res.status(201).json({ mensagem: 'Abastecimento salvo!' });
});

router.put('/:veiculoId/abastecimentos/:id', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    const { data_abastecimento, valor } = req.body;
    await db.query(
        'UPDATE abastecimentos SET data_abastecimento = ?, valor = ? WHERE id = ? AND veiculo_id = ?',
        [data_abastecimento, valor, req.params.id, req.params.veiculoId]
    );
    res.json({ mensagem: 'Abastecimento atualizado!' });
});

router.delete('/:veiculoId/abastecimentos/:id', async (req, res) => {
    if (!(await validarDonoVeiculo(req.params.veiculoId, req.usuarioId))) return res.status(403).json({ erro: 'Acesso negado.' });
    await db.query('DELETE FROM abastecimentos WHERE id = ? AND veiculo_id = ?', [req.params.id, req.params.veiculoId]);
    res.json({ mensagem: 'Abastecimento removido.' });
});

module.exports = router;