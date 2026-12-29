// Configuração do ESLint (flat config).
// Cobre o backend (api/), os testes e os arquivos .js do frontend (public/js/).
// O JavaScript que ainda está dentro de public/*.html não é analisado; entra
// conforme for separado em arquivos .js (A5).
const js = require('@eslint/js');
const globals = require('globals');

const regras = {
    // `catch (err)` sem usar o erro é um padrão comum nas rotas
    'no-unused-vars': ['error', { caughtErrors: 'none', argsIgnorePattern: '^_' }],
    eqeqeq: ['error', 'always'],
    'no-var': 'error',
    'prefer-const': 'error',
    'no-console': 'off'
};

module.exports = [
    { ignores: ['node_modules/'] },
    js.configs.recommended,
    {
        // Frontend: scripts clássicos do navegador; `module` só existe quando o arquivo é importado nos testes
        files: ['public/js/**/*.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'script',
            globals: { ...globals.browser, module: 'writable' }
        },
        rules: {
            ...regras,
            // As funções são globais de propósito: o JS inline do app.html as chama
            'no-unused-vars': ['error', { caughtErrors: 'none', argsIgnorePattern: '^_', vars: 'local' }]
        }
    },
    {
        files: ['**/*.js'],
        ignores: ['public/js/**'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'commonjs',
            globals: { ...globals.node }
        },
        rules: regras
    }
];
