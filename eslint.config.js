// Configuração do ESLint (flat config).
// Cobre o backend (api/, server/), os testes e o frontend (public/js/, módulos ES).
// Os HTMLs não têm JS inline: a CSP bloqueante não permite (A5).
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
        // Frontend: módulos ES do navegador (import/export entre os arquivos de public/js)
        files: ['public/js/**/*.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'module',
            globals: { ...globals.browser }
        },
        rules: regras
    },
    {
        // Service worker: script clássico que roda no contexto do worker
        files: ['public/sw.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'script',
            globals: { ...globals.serviceworker }
        },
        rules: regras
    },
    {
        files: ['**/*.js'],
        ignores: ['public/js/**', 'public/sw.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'commonjs',
            globals: { ...globals.node }
        },
        rules: regras
    }
];
