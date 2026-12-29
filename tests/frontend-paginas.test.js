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

// ==================== Acessibilidade ====================
test('a11y: todo <label> aponta (for) para um campo que existe na página', () => {
    for (const pagina of PAGINAS) {
        const html = ler(pagina);
        assert.doesNotMatch(html, /<label>/, `${pagina}: <label> sem for`);
        for (const [, id] of html.matchAll(/<label for="([^"]+)"/g)) {
            assert.ok(html.includes(`id="${id}"`), `${pagina}: label for="${id}" sem campo`);
        }
    }
});

test('a11y: nada clicável é <div>, botões só com ícone têm aria-label e ícones são decorativos', () => {
    const html = ler('app.html');
    assert.doesNotMatch(html, /<div[^>]*\sonclick=/);
    for (const [botao] of html.matchAll(/<button class="(?:icon-btn|mini-icon-btn)[^>]*>/g)) {
        assert.match(botao, /aria-label="[^"]+"/, botao);
    }
    for (const [svg] of html.matchAll(/<svg [^>]*>/g)) {
        assert.match(svg, /aria-hidden="true"/, svg);
    }
});

test('a11y: todo modal é um dialog com título ligado por aria-labelledby', () => {
    const html = ler('app.html');
    const modais = [...html.matchAll(/<div class="modal"([^>]*)>/g)].map(m => m[1]);
    assert.ok(modais.length >= 9);
    for (const attrs of modais) {
        assert.match(attrs, /role="(dialog|alertdialog)"/);
        assert.match(attrs, /aria-modal="true"/);
        const titulo = attrs.match(/aria-(?:labelledby|describedby)="([^"]+)"/);
        assert.ok(titulo && html.includes(`id="${titulo[1]}"`), `modal sem título: ${attrs}`);
    }
});

test('a11y: cores de texto atingem contraste WCAG AA (4.5:1)', () => {
    const css = ler('css/style.css');
    const cor = (nome) => css.match(new RegExp(`--${nome}: *(#[0-9A-Fa-f]{6})`))[1];
    const lum = (hex) => {
        const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
            .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contraste = (a, b) => {
        const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
        return (x + 0.05) / (y + 0.05);
    };
    const pares = [
        ['text-sec', 'bg'], ['text-sec', 'surface'], ['text', 'bg'],
        ['alta', 'alta-bg'], ['media', 'media-bg'], ['baixa', 'baixa-bg'], ['success', 'success-bg'],
        ['primary', 'primary-soft']
    ];
    for (const [texto, fundo] of pares) {
        const c = contraste(cor(texto), cor(fundo));
        assert.ok(c >= 4.5, `--${texto} sobre --${fundo}: ${c.toFixed(2)}:1`);
    }
});

test('S7: a CSP das páginas libera o Google Fonts usado no style.css', () => {
    const css = ler('css/style.css');
    const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
    const csp = config.headers[0].headers.find(h => h.key.startsWith('Content-Security-Policy')).value;
    if (css.includes('fonts.googleapis.com')) {
        assert.match(csp, /style-src [^;]*https:\/\/fonts\.googleapis\.com/);
        assert.match(csp, /font-src [^;]*https:\/\/fonts\.gstatic\.com/);
    }
});

// ==================== Modais consistentes ====================
// JS do frontend (módulos de public/js), sem as linhas de comentário
const jsDoFrontend = () => fs.readdirSync(publico('js')).filter(f => f.endsWith('.js'))
    .map(f => fs.readFileSync(publico('js', f), 'utf8').split('\n').filter(l => !l.trim().startsWith('//')).join('\n'))
    .join('\n');

test('UX: o app não usa os diálogos nativos do navegador (confirm/alert/prompt)', () => {
    const html = ler('app.html');
    assert.doesNotMatch(html + jsDoFrontend(), /[^.\w](confirm|alert|prompt)\(/);
    assert.ok(html.includes('id="modal-confirmar"'));
});

// ==================== Estados de carregamento e vazio ====================
test('UX: listas têm estado vazio com ação e o app tem boas-vindas sem veículo', () => {
    const html = ler('app.html');
    assert.ok((jsDoFrontend().match(/estadoVazio\(/g) || []).length >= 7);
    assert.ok(html.includes('id="sem-veiculo"'));
    assert.doesNotMatch(html, /pendência\(s\)|Nenhuma pendência pendente|<option>Adicionar veículo<\/option>/);
});

// ==================== Extrato ====================
test('Fase 4: aba Relatório oferece o extrato em Excel e em CSV', () => {
    const html = ler('app.html');
    assert.match(html, /data-formato="xlsx" data-acao="baixarExtrato">Baixar Excel \(\.xlsx\)<\/button>/);
    assert.match(html, /data-formato="csv" data-acao="baixarExtrato">Baixar CSV<\/button>/);
});
