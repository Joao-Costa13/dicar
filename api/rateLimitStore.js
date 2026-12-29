const db = require('./config/db');

// Store do express-rate-limit guardado na tabela rate_limits (migration 002).
// Na Vercel cada instância serverless tem a própria memória, então o store padrão
// (em memória) não limitava nada de verdade; aqui o contador é compartilhado.
class MySQLRateLimitStore {
    constructor({ prefixo }) {
        this.prefix = prefixo;
        this.localKeys = false;
    }

    init(options) {
        this.janelaSegundos = Math.ceil(options.windowMs / 1000);
    }

    async increment(key) {
        const chave = this.prefix + key;
        // Janela expirada recomeça do 1; senão soma. A ordem das atribuições importa:
        // `expira_em` é avaliado depois de `total`, ainda com o valor antigo.
        await db.query(
            `INSERT INTO rate_limits (chave, total, expira_em) VALUES (?, 1, DATE_ADD(NOW(), INTERVAL ? SECOND))
             ON DUPLICATE KEY UPDATE
                 total = IF(expira_em <= NOW(), 1, total + 1),
                 expira_em = IF(expira_em <= NOW(), DATE_ADD(NOW(), INTERVAL ? SECOND), expira_em)`,
            [chave, this.janelaSegundos, this.janelaSegundos]
        );
        const [rows] = await db.query('SELECT total, UNIX_TIMESTAMP(expira_em) AS expira FROM rate_limits WHERE chave = ?', [chave]);

        // Limpeza ocasional das janelas vencidas, sem atrasar a requisição
        if (Math.random() < 0.01) {
            db.query('DELETE FROM rate_limits WHERE expira_em < NOW()').catch(err => console.error('Limpeza de rate_limits falhou:', err));
        }

        return { totalHits: Number(rows[0].total), resetTime: new Date(Number(rows[0].expira) * 1000) };
    }

    async decrement(key) {
        await db.query('UPDATE rate_limits SET total = GREATEST(total - 1, 0) WHERE chave = ?', [this.prefix + key]);
    }

    async resetKey(key) {
        await db.query('DELETE FROM rate_limits WHERE chave = ?', [this.prefix + key]);
    }
}

module.exports = MySQLRateLimitStore;
