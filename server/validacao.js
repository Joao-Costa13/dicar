// Validação de entrada das rotas.
// Cada regra recebe (valor, campo) e devolve o valor normalizado ou lança ErroValidacao.
// Campos vazios ('' / null / undefined) viram o `padrao` da regra; sem padrão, o campo é obrigatório.

class ErroValidacao extends Error {}

const vazio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

function regra(padrao, converter) {
    return (valor, campo) => {
        if (vazio(valor)) {
            if (padrao === undefined) throw new ErroValidacao(`O campo "${campo}" é obrigatório.`);
            return padrao;
        }
        return converter(valor, campo);
    };
}

const r = {
    texto: (max, { padrao } = {}) => regra(padrao, (v, campo) => {
        if (typeof v !== 'string') throw new ErroValidacao(`O campo "${campo}" deve ser um texto.`);
        const t = v.trim();
        if (t.length > max) throw new ErroValidacao(`O campo "${campo}" deve ter no máximo ${max} caracteres.`);
        return t;
    }),

    // Sempre em minúsculas: a coluna usuarios.email tem collation binária (diferencia maiúsculas)
    email: () => regra(undefined, (v) => {
        const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
        if (t.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) throw new ErroValidacao('Informe um e-mail válido.');
        return t;
    }),

    // Senha não passa por trim: espaços fazem parte dela
    senha: () => regra(undefined, (v) => {
        if (typeof v !== 'string' || v.length > 200) throw new ErroValidacao('Senha inválida.');
        return v;
    }),

    codigo: () => regra(undefined, (v) => {
        const t = String(v).trim();
        if (!/^\d{6}$/.test(t)) throw new ErroValidacao('Informe o código de 6 dígitos.');
        return t;
    }),

    inteiro: (min, max, { padrao } = {}) => regra(padrao, (v, campo) => {
        const n = Number(v);
        if (!Number.isInteger(n) || n < min || n > max) throw new ErroValidacao(`O campo "${campo}" deve ser um número inteiro entre ${min} e ${max}.`);
        return n;
    }),

    // Número com 2 casas entre 0 e `max` (ex.: litros, que cabem em DECIMAL(6,2))
    decimal: (max, { padrao } = {}) => regra(padrao, (v, campo) => {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > max) throw new ErroValidacao(`O campo "${campo}" deve ser um número entre 0 e ${max}.`);
        return Math.round(n * 100) / 100;
    }),

    // Valores em reais: cabem em DECIMAL(10,2) e não podem ser negativos
    dinheiro: ({ padrao } = {}) => regra(padrao, (v, campo) => {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 99999999.99) throw new ErroValidacao(`O campo "${campo}" deve ser um valor entre 0 e 99.999.999,99.`);
        return Math.round(n * 100) / 100;
    }),

    data: ({ padrao } = {}) => regra(padrao, (v, campo) => {
        const t = String(v);
        const d = new Date(t + 'T00:00:00Z');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || isNaN(d) || d.toISOString().slice(0, 10) !== t) {
            throw new ErroValidacao(`O campo "${campo}" deve ser uma data válida (AAAA-MM-DD).`);
        }
        return t;
    }),

    mesAno: ({ padrao } = {}) => regra(padrao, (v, campo) => {
        const t = String(v);
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(t)) throw new ErroValidacao(`O campo "${campo}" deve estar no formato AAAA-MM.`);
        return t;
    }),

    opcao: (opcoes, { padrao } = {}) => regra(padrao, (v, campo) => {
        if (!opcoes.includes(v)) throw new ErroValidacao(`O campo "${campo}" deve ser um destes: ${opcoes.join(', ')}.`);
        return v;
    }),

    // Só http(s): bloqueia javascript:, data: etc. nos links renderizados como <a href>
    link: ({ padrao = null } = {}) => regra(padrao, (v, campo) => {
        const t = String(v).trim();
        let url;
        try { url = new URL(t); } catch { url = null; }
        if (!url || !['http:', 'https:'].includes(url.protocol) || t.length > 500) {
            throw new ErroValidacao(`O campo "${campo}" deve ser um link http(s) válido de até 500 caracteres.`);
        }
        return t;
    }),

    booleano: () => (v) => v === true || v === 'true' || v === 1 || v === '1'
};

// Aplica um schema { campo: regra } a um objeto e devolve só os campos validados
function aplicar(schema, origem = {}) {
    const dados = {};
    for (const [campo, validarCampo] of Object.entries(schema)) {
        dados[campo] = validarCampo(origem[campo], campo);
    }
    return dados;
}

// Middleware: valida req.body e expõe o resultado em req.dados
function validar(schema) {
    return (req, res, next) => {
        try {
            req.dados = aplicar(schema, req.body || {});
            next();
        } catch (err) {
            next(err);
        }
    };
}

module.exports = { r, aplicar, validar, ErroValidacao };
