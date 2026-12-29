// A5: o JS do frontend está em módulos (public/js) e nada roda inline nos HTMLs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const PASTA = path.join(__dirname, '../public/js');
const modulos = fs.readdirSync(PASTA).filter(f => f.endsWith('.js'));
const ler = (f) => fs.readFileSync(path.join(PASTA, f), 'utf8');
// Código sem as linhas de comentário (exemplos em comentário não contam como uso)
const semComentarios = (s) => s.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
const lerPagina = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');

function exportsDe(arquivo) {
    const s = ler(arquivo);
    const nomes = new Set();
    for (const [, nome] of s.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/g)) nomes.add(nome);
    for (const [, lista] of s.matchAll(/export\s*\{([^}]*)\}/g)) lista.split(',').map(n => n.trim()).filter(Boolean).forEach(n => nomes.add(n));
    return nomes;
}

test('A5: todo nome importado entre os módulos existe no arquivo de origem', () => {
    for (const arquivo of modulos) {
        for (const [, nomes, origem] of ler(arquivo).matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\/([\w-]+\.js)'/g)) {
            assert.ok(modulos.includes(origem), `${arquivo} importa ${origem}, que não existe`);
            const exportados = exportsDe(origem);
            for (const nome of nomes.split(',').map(n => n.trim()).filter(Boolean)) {
                assert.ok(exportados.has(nome), `${arquivo} importa "${nome}" de ${origem}, que não exporta esse nome`);
            }
        }
    }
});

// Ações ligadas por data-acao / data-ao-mudar no HTML e nos templates dos módulos
function acoesRegistradas(entrada) {
    const s = ler(entrada);
    const bloco = (chave) => {
        const ini = s.indexOf(`${chave}: {`);
        if (ini < 0) return new Set();
        let nivel = 0, i = s.indexOf('{', ini);
        const inicio = i;
        for (; i < s.length; i++) { if (s[i] === '{') nivel++; if (s[i] === '}' && --nivel === 0) break; }
        return new Set([...s.slice(inicio, i).matchAll(/^\s*([A-Za-z]+):/gm)].map(m => m[1]));
    };
    return { acoes: bloco('acoes'), aoMudar: bloco('aoMudar') };
}

const usadas = (texto, atributo) => new Set([...texto.matchAll(new RegExp(`${atributo}="([A-Za-z]+)"`, 'g'))].map(m => m[1]));

test('A5: toda data-acao e data-ao-mudar do app está registrada em app.js', () => {
    const { acoes, aoMudar } = acoesRegistradas('app.js');
    const fonte = lerPagina('app.html') + modulos.map(f => semComentarios(ler(f))).join('\n');
    // estadoVazio(..., { texto: '...', acao: 'nome' }) também gera um data-acao
    // (o { acao: 'Desfazer' } do confirmar() é só o texto do botão)
    const doEstadoVazio = new Set([...fonte.matchAll(/texto: '[^']*', acao: '([A-Za-z]+)'/g)].map(m => m[1]));
    assert.ok(doEstadoVazio.size >= 4, 'esperava ações vindas do estadoVazio');

    for (const nome of [...usadas(fonte, 'data-acao'), ...doEstadoVazio]) {
        assert.ok(acoes.has(nome), `data-acao="${nome}" sem função registrada em app.js`);
    }
    for (const nome of usadas(fonte, 'data-ao-mudar')) {
        assert.ok(aoMudar.has(nome), `data-ao-mudar="${nome}" sem função registrada em app.js`);
    }
});

test('A5: toda data-acao do login está registrada em login.js', () => {
    const { acoes } = acoesRegistradas('login.js');
    for (const nome of usadas(lerPagina('index.html'), 'data-acao')) {
        assert.ok(acoes.has(nome), `data-acao="${nome}" sem função registrada em login.js`);
    }
});

test('A5: todo data-alterna aponta para um elemento que existe', () => {
    const html = lerPagina('app.html');
    const alvos = [...html.matchAll(/data-alterna="([a-z-]+)"/g)].map(m => m[1]);
    assert.ok(alvos.length >= 6);
    for (const id of alvos) assert.ok(html.includes(`id="${id}"`), `data-alterna="${id}" sem elemento`);
});

test('A5: HTMLs e templates dos módulos não têm JS inline (script, on*= ou javascript:)', () => {
    for (const pagina of ['index.html', 'app.html']) {
        const html = lerPagina(pagina);
        assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, `${pagina}: <script> inline`);
        assert.doesNotMatch(html, /\son[a-z]+\s*=/i, `${pagina}: atributo on*=`);
        assert.doesNotMatch(html, /javascript:/i, `${pagina}: link javascript:`);
    }
    for (const arquivo of modulos) {
        // Dentro das strings de HTML dos templates também não pode haver on*=
        assert.doesNotMatch(ler(arquivo), /<[a-z][^>]*\son[a-z]+=["'`]/i, `${arquivo}: on*= num template`);
    }
});

test('A5: as páginas carregam o JS como módulo', () => {
    assert.match(lerPagina('app.html'), /<script type="module" src="\/js\/app\.js"><\/script>/);
    assert.match(lerPagina('index.html'), /<script type="module" src="\/js\/login\.js"><\/script>/);
});
