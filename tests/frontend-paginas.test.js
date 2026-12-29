// Checagens estáticas das páginas e dos arquivos em public/ (sem navegador).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const publico = (...p) => path.join(__dirname, '../public', ...p);
const ler = (arquivo) => fs.readFileSync(publico(arquivo), 'utf8');
const PAGINAS = ['index.html', 'app.html'];

// Largura e altura gravadas no cabeçalho de um PNG
function tamanhoPng(arquivo) {
    const b = fs.readFileSync(arquivo);
    return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
}

test('ícones: o manifest aponta para PNGs que existem e têm o tamanho declarado', () => {
    const manifest = JSON.parse(ler('manifest.json'));
    assert.ok(manifest.icons.some(i => i.purpose === 'maskable'), 'falta ícone maskable');
    for (const icone of manifest.icons) {
        const arquivo = publico(icone.src);
        assert.ok(fs.existsSync(arquivo), `${icone.src} não existe`);
        assert.equal(tamanhoPng(arquivo), icone.sizes, icone.src);
    }
});

test('ícones: nenhuma imagem referenciada pelas páginas passa de 100 KB', () => {
    for (const pagina of PAGINAS) {
        const html = ler(pagina);
        const imagens = [...html.matchAll(/(?:src|href)="(\/img\/[^"]+)"/g)].map(m => m[1]);
        assert.ok(imagens.length > 0);
        for (const img of imagens) {
            const kb = fs.statSync(publico(img)).size / 1024;
            assert.ok(kb < 100, `${pagina}: ${img} tem ${kb.toFixed(0)} KB`);
        }
    }
});
