const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const authRoutes = require('./routes/authRoutes');
const veiculosRoutes = require('./routes/veiculosRoutes');
const carroDadosRoutes = require('./routes/carroDadosRoutes');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

app.use('/api/auth', authRoutes);
app.use('/api/veiculos', veiculosRoutes);
app.use('/api/dados', carroDadosRoutes);

app.get('/api/health', (req, res) => res.json({ status: 'DiCar API online' }));

// Só sobe o servidor quando executado direto (`node api/index.js`).
// Na Vercel e nos testes o módulo é importado e quem controla o servidor é quem importa.
if (require.main === module) {
    const PORT = process.env.PORT || 3000;
    app.listen(PORT, () => console.log(`Servidor rodando em http://localhost:${PORT}`));
}

module.exports = app;