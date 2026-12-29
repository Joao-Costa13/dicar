const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const authRoutes = require('./routes/authRoutes');
const veiculosRoutes = require('./routes/veiculosRoutes');
const carroDadosRoutes = require('./routes/carroDadosRoutes');
const { ErroValidacao } = require('./validacao');

const app = express();
// Na Vercel há um proxy na frente, e ele sobrescreve o X-Forwarded-For com o IP real do cliente.
// Sem isso, req.ip seria o IP do proxy e o rate limit por IP juntaria todos os usuários.
// Fora da Vercel não confiamos no cabeçalho, que poderia ser forjado.
if (process.env.VERCEL) app.set('trust proxy', 1);
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

app.use('/api/auth', authRoutes);
app.use('/api/veiculos', veiculosRoutes);
app.use('/api/dados', carroDadosRoutes);

app.get('/api/health', (req, res) => res.json({ status: 'DiCar API online' }));

// Qualquer rota /api desconhecida responde JSON, não a página HTML padrão do Express
app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

// Tratamento central de erros: a API sempre responde JSON e nunca expõe stack trace.
// O Express só reconhece o handler de erro com 4 parâmetros, por isso o _next.
app.use((err, req, res, _next) => {
    if (err instanceof ErroValidacao) {
        return res.status(400).json({ erro: err.message });
    }
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ erro: 'Corpo da requisição inválido.' });
    }
    console.error(`[${req.method} ${req.originalUrl}]`, err);
    res.status(500).json({ erro: 'Erro interno. Tente novamente em instantes.' });
});

// Só sobe o servidor quando executado direto (`node api/index.js`).
// Na Vercel e nos testes o módulo é importado e quem controla o servidor é quem importa.
if (require.main === module) {
    const PORT = process.env.PORT || 3000;
    app.listen(PORT, () => console.log(`Servidor rodando em http://localhost:${PORT}`));
}

module.exports = app;