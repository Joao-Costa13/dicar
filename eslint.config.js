// Configuração do ESLint (flat config).
// Cobre o backend (api/) e os testes. O JavaScript do frontend fica dentro de
// public/*.html e não é analisado aqui; entra quando for separado em arquivos .js (A5).
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
    { ignores: ['node_modules/', 'public/'] },
    js.configs.recommended,
    {
        files: ['**/*.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'commonjs',
            globals: { ...globals.node }
        },
        rules: {
            // `catch (err)` sem usar o erro é um padrão comum nas rotas
            'no-unused-vars': ['error', { caughtErrors: 'none', argsIgnorePattern: '^_' }],
            eqeqeq: ['error', 'always'],
            'no-var': 'error',
            'prefer-const': 'error',
            'no-console': 'off'
        }
    }
];
