// Estrutura do projeto exigida pela hospedagem.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// A Vercel cria uma Serverless Function para cada .js dentro de api/, e o plano Hobby aceita
// no máximo 12 por deploy. Por isso api/ tem só o entrypoint; o backend fica em server/.
test('estrutura: api/ tem só o entrypoint index.js (limite de Serverless Functions da Vercel)', () => {
    const arquivosJs = [];
    (function varrer(pasta) {
        for (const item of fs.readdirSync(pasta, { withFileTypes: true })) {
            const caminho = path.join(pasta, item.name);
            if (item.isDirectory()) varrer(caminho);
            else if (/\.(c|m)?[jt]s$/.test(item.name)) arquivosJs.push(path.relative(path.join(__dirname, '..'), caminho).replace(/\\/g, '/'));
        }
    })(path.join(__dirname, '../api'));

    assert.deepEqual(arquivosJs, ['api/index.js'], 'coloque módulos novos do backend em server/, não em api/');
});

test('estrutura: api/index.js exporta o app do server/ e o vercel.json manda /api para ele', () => {
    const app = require('../api/index.js');
    assert.equal(app, require('../server/app'));
    const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
    assert.ok(config.rewrites.some(r => r.source === '/api/(.*)' && r.destination === '/api/index.js'));
});
