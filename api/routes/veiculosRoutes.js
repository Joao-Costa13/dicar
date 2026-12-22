const express = require('express');
const db = require('../config/db');
const verificarToken = require('../middlewares/auth');

const router = express.Router();
router.use(verificarToken);

router.get('/', async (req, res) => {
    try {
        const [veiculos] = await db.query('SELECT * FROM veiculos WHERE usuario_id = ? ORDER BY id ASC', [req.usuarioId]);
        res.json(veiculos);
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao buscar veículos.' });
    }
});

router.post('/', async (req, res) => {
    const { modelo, ano, financiado, valor_total_financiado, valor_parcela_base, parcelas_totais } = req.body;
    if (!modelo || !ano) return res.status(400).json({ erro: 'Modelo e ano são obrigatórios.' });

    try {
        const [result] = await db.query(
            'INSERT INTO veiculos (usuario_id, modelo, ano, financiado, valor_total_financiado, valor_parcela_base, parcelas_totais) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [req.usuarioId, modelo, ano, !!financiado, valor_total_financiado || 0, valor_parcela_base || 0, parcelas_totais || 0]
        );
        res.status(201).json({ id: result.insertId, mensagem: 'Veículo cadastrado!' });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao cadastrar veículo.' });
    }
});

router.put('/:id', async (req, res) => {
    const { modelo, ano, financiado, valor_total_financiado, valor_parcela_base, parcelas_totais } = req.body;
    try {
        await db.query(
            'UPDATE veiculos SET modelo = ?, ano = ?, financiado = ?, valor_total_financiado = ?, valor_parcela_base = ?, parcelas_totais = ? WHERE id = ? AND usuario_id = ?',
            [modelo, ano, !!financiado, valor_total_financiado || 0, valor_parcela_base || 0, parcelas_totais || 0, req.params.id, req.usuarioId]
        );
        res.json({ mensagem: 'Veículo atualizado!' });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao atualizar veículo.' });
    }
});

router.delete('/:id', async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM veiculos WHERE id = ? AND usuario_id = ?', [req.params.id, req.usuarioId]);
        if (result.affectedRows === 0) return res.status(404).json({ erro: 'Veículo não encontrado.' });
        res.json({ mensagem: 'Veículo removido.' });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao remover veículo.' });
    }
});

router.get('/:id/financiamento', async (req, res) => {
    try {
        const [veiculos] = await db.query('SELECT * FROM veiculos WHERE id = ? AND usuario_id = ?', [req.params.id, req.usuarioId]);
        if (veiculos.length === 0) return res.status(404).json({ erro: 'Veículo não encontrado.' });

        const [parcelas] = await db.query('SELECT * FROM parcelas_pagas WHERE veiculo_id = ? ORDER BY numero_parcela DESC', [req.params.id]);
        const totalPago = parcelas.reduce((acc, p) => acc + Number(p.valor_pago), 0);

        res.json({
            veiculo: veiculos[0],
            parcelas,
            totalPago,
            restante: Math.max(0, Number(veiculos[0].valor_total_financiado) - totalPago)
        });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao buscar financiamento.' });
    }
});

router.post('/:id/parcelas', async (req, res) => {
    const { numero_parcela, valor_pago, data_pagamento, observacao } = req.body;
    try {
        const [veiculos] = await db.query('SELECT id FROM veiculos WHERE id = ? AND usuario_id = ?', [req.params.id, req.usuarioId]);
        if (veiculos.length === 0) return res.status(403).json({ erro: 'Acesso negado.' });

        await db.query(
            'INSERT INTO parcelas_pagas (veiculo_id, numero_parcela, valor_pago, data_pagamento, observacao) VALUES (?, ?, ?, ?, ?)',
            [req.params.id, numero_parcela, valor_pago, data_pagamento, observacao || null]
        );
        res.status(201).json({ mensagem: 'Parcela registrada!' });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ erro: 'Esta parcela já foi registrada.' });
        res.status(500).json({ erro: 'Erro ao registrar parcela.' });
    }
});

router.delete('/:id/parcelas/:parcelaId', async (req, res) => {
    try {
        const [veiculos] = await db.query('SELECT id FROM veiculos WHERE id = ? AND usuario_id = ?', [req.params.id, req.usuarioId]);
        if (veiculos.length === 0) return res.status(403).json({ erro: 'Acesso negado.' });

        await db.query('DELETE FROM parcelas_pagas WHERE id = ? AND veiculo_id = ?', [req.params.parcelaId, req.params.id]);
        res.json({ mensagem: 'Parcela removida.' });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao remover parcela.' });
    }
});

module.exports = router;