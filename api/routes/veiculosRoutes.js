const express = require('express');
const db = require('../config/db');
const verificarToken = require('../middlewares/auth');
const exigirDonoVeiculo = require('../middlewares/donoVeiculo');
const { r, validar } = require('../validacao');

const router = express.Router();
router.use(verificarToken);
// Sub-rotas do veículo (financiamento, parcelas) só executam se ele for do usuário logado.
// PUT e DELETE de /:id agem sobre o próprio veículo e já filtram por usuario_id na query.
router.param('veiculoId', exigirDonoVeiculo);

// Limites seguem as colunas de db/schema.sql
const schemaVeiculo = {
    modelo: r.texto(100),
    ano: r.inteiro(1900, new Date().getFullYear() + 1),
    km_atual: r.inteiro(0, 9999999, { padrao: null }),
    financiado: r.booleano(),
    valor_total_financiado: r.dinheiro({ padrao: 0 }),
    valor_parcela_base: r.dinheiro({ padrao: 0 }),
    parcelas_totais: r.inteiro(0, 1000, { padrao: 0 })
};

const schemaParcela = {
    numero_parcela: r.inteiro(1, 1000),
    valor_pago: r.dinheiro(),
    data_pagamento: r.data(),
    observacao: r.texto(150, { padrao: null })
};

router.get('/', async (req, res) => {
    try {
        const [veiculos] = await db.query('SELECT * FROM veiculos WHERE usuario_id = ? ORDER BY id ASC', [req.usuarioId]);
        res.json(veiculos);
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao buscar veículos.' });
    }
});

router.post('/', validar(schemaVeiculo), async (req, res) => {
    const { modelo, ano, km_atual, financiado, valor_total_financiado, valor_parcela_base, parcelas_totais } = req.dados;

    try {
        const [result] = await db.query(
            'INSERT INTO veiculos (usuario_id, modelo, ano, km_atual, financiado, valor_total_financiado, valor_parcela_base, parcelas_totais) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [req.usuarioId, modelo, ano, km_atual, financiado, valor_total_financiado, valor_parcela_base, parcelas_totais]
        );
        res.status(201).json({ id: result.insertId, mensagem: 'Veículo cadastrado!' });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao cadastrar veículo.' });
    }
});

router.put('/:id', validar(schemaVeiculo), async (req, res) => {
    const { modelo, ano, km_atual, financiado, valor_total_financiado, valor_parcela_base, parcelas_totais } = req.dados;
    try {
        const [result] = await db.query(
            'UPDATE veiculos SET modelo = ?, ano = ?, km_atual = ?, financiado = ?, valor_total_financiado = ?, valor_parcela_base = ?, parcelas_totais = ? WHERE id = ? AND usuario_id = ?',
            [modelo, ano, km_atual, financiado, valor_total_financiado, valor_parcela_base, parcelas_totais, req.params.id, req.usuarioId]
        );
        if (result.affectedRows === 0) {
            // 0 linhas pode ser "mesmos valores": só é 404 se o veículo não for deste usuário
            const [rows] = await db.query('SELECT id FROM veiculos WHERE id = ? AND usuario_id = ?', [req.params.id, req.usuarioId]);
            if (rows.length === 0) return res.status(404).json({ erro: 'Veículo não encontrado.' });
        }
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

// Atualiza só o hodômetro (botão "Atualizar KM"). Aceita valor menor que o atual para corrigir erro de digitação.
router.put('/:veiculoId/km', validar({ km_atual: r.inteiro(0, 9999999) }), async (req, res) => {
    await db.query('UPDATE veiculos SET km_atual = ? WHERE id = ?', [req.dados.km_atual, req.veiculo.id]);
    res.json({ mensagem: 'Quilometragem atualizada!', km_atual: req.dados.km_atual });
});

router.get('/:veiculoId/financiamento', async (req, res) => {
    try {
        const [parcelas] = await db.query('SELECT * FROM parcelas_pagas WHERE veiculo_id = ? ORDER BY numero_parcela DESC', [req.veiculo.id]);
        const totalPago = parcelas.reduce((acc, p) => acc + Number(p.valor_pago), 0);

        res.json({
            veiculo: req.veiculo,
            parcelas,
            totalPago,
            restante: Math.max(0, Number(req.veiculo.valor_total_financiado) - totalPago)
        });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao buscar financiamento.' });
    }
});

router.post('/:veiculoId/parcelas', validar(schemaParcela), async (req, res) => {
    const { numero_parcela, valor_pago, data_pagamento, observacao } = req.dados;
    try {
        await db.query(
            'INSERT INTO parcelas_pagas (veiculo_id, numero_parcela, valor_pago, data_pagamento, observacao) VALUES (?, ?, ?, ?, ?)',
            [req.veiculo.id, numero_parcela, valor_pago, data_pagamento, observacao]
        );
        res.status(201).json({ mensagem: 'Parcela registrada!' });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ erro: 'Esta parcela já foi registrada.' });
        res.status(500).json({ erro: 'Erro ao registrar parcela.' });
    }
});

router.delete('/:veiculoId/parcelas/:parcelaId', async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM parcelas_pagas WHERE id = ? AND veiculo_id = ?', [req.params.parcelaId, req.veiculo.id]);
        if (result.affectedRows === 0) return res.status(404).json({ erro: 'Parcela não encontrada.' });
        res.json({ mensagem: 'Parcela removida.' });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao remover parcela.' });
    }
});

module.exports = router;