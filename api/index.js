// Entrypoint serverless da Vercel: é o único .js em api/ de propósito.
// A Vercel cria uma Serverless Function para cada arquivo .js desta pasta (o plano Hobby
// aceita no máximo 12), então todo o backend fica em server/ e é importado daqui.
const app = require('../server/app');

// Só sobe o servidor quando executado direto (`node api/index.js` / `npm start`).
// Na Vercel e nos testes o módulo é importado e quem controla o servidor é quem importa.
if (require.main === module) {
    const PORT = process.env.PORT || 3000;
    app.listen(PORT, () => console.log(`Servidor rodando em http://localhost:${PORT}`));
}

module.exports = app;
