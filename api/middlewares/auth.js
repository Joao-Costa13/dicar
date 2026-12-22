const jwt = require('jsonwebtoken');

function verificarToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ erro: 'Acesso negado. Faça login.' });
    }

    try {
        const verificado = jwt.verify(token, process.env.JWT_SECRET);
        req.usuarioId = verificado.id;
        next();
    } catch (err) {
        return res.status(403).json({ erro: 'Sessão inválida ou expirada.' });
    }
}

module.exports = verificarToken;