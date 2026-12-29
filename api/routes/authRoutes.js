const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const nodemailer = require('nodemailer');
const { rateLimit } = require('express-rate-limit');
const db = require('../config/db');
const MySQLRateLimitStore = require('../rateLimitStore');
const { r, validar } = require('../validacao');

const router = express.Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Permite receber formulário POST enviado pelo redirecionamento do Google
router.use(express.urlencoded({ extended: true }));

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

// Contadores ficam no banco (rate_limits) para valerem entre instâncias da Vercel.
// Se o banco do rate limit falhar, a requisição segue: o limite de tentativas por
// código (codigo_tentativas) continua protegendo contra força bruta.
const opcoesLimiter = { standardHeaders: 'draft-8', legacyHeaders: false, passOnStoreError: true };

// Por IP: todas as rotas de login, cadastro e código
const limiterAuth = rateLimit({
    ...opcoesLimiter,
    windowMs: 15 * 60 * 1000,
    limit: 15,
    store: new MySQLRateLimitStore({ prefixo: 'ip:' }),
    message: { erro: 'Muitas tentativas. Aguarde 15 minutos.' }
});

// Por e-mail: envio de códigos (evita bombardear a caixa de alguém e renovar
// as tentativas de código indefinidamente). Precisa vir depois do validar().
const limiterEnvioCodigo = rateLimit({
    ...opcoesLimiter,
    windowMs: 60 * 60 * 1000,
    limit: 5,
    keyGenerator: (req) => req.dados.email,
    store: new MySQLRateLimitStore({ prefixo: 'email:' }),
    message: { erro: 'Muitos códigos enviados para este e-mail. Aguarde 1 hora.' }
});

const MAX_TENTATIVAS_CODIGO = 5;

function gerarToken(usuario) {
    return jwt.sign({ id: usuario.id, email: usuario.email }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

function lerCookie(req, nome) {
    for (const parte of (req.headers.cookie || '').split(';')) {
        const i = parte.indexOf('=');
        if (i > -1 && parte.slice(0, i).trim() === nome) return parte.slice(i + 1).trim();
    }
    return null;
}

function gerarCodigo6Digitos() {
    return crypto.randomInt(100000, 1000000).toString();
}

// O código fica salvo só como hash: quem ler o banco não consegue usá-lo
function hashCodigo(codigo) {
    return crypto.createHash('sha256').update(codigo).digest('hex');
}

// Confere um código de cadastro ou de recuperação. Cada chamada consome uma tentativa,
// reservada no banco antes da comparação (requisições em paralelo não furam o limite).
// Devolve o usuário se o código estiver certo; null em qualquer outro caso.
async function conferirCodigo(email, codigo, tipo) {
    const [rows] = await db.query(
        'SELECT *, (codigo_expira_em > NOW()) AS codigo_no_prazo FROM usuarios WHERE email = ? AND codigo_tipo = ?',
        [email, tipo]
    );
    const usuario = rows[0];
    if (!usuario || !usuario.codigo_no_prazo || !usuario.codigo_verificacao || usuario.codigo_verificacao.length !== 64) {
        return null;
    }

    const [reserva] = await db.query(
        'UPDATE usuarios SET codigo_tentativas = codigo_tentativas + 1 WHERE id = ? AND codigo_tentativas < ?',
        [usuario.id, MAX_TENTATIVAS_CODIGO]
    );
    if (reserva.affectedRows === 0) return null;

    const certo = crypto.timingSafeEqual(Buffer.from(hashCodigo(codigo)), Buffer.from(usuario.codigo_verificacao));
    return certo ? usuario : null;
}

const LIMPA_CODIGO = 'codigo_verificacao = NULL, codigo_tipo = NULL, codigo_tentativas = 0, codigo_expira_em = NULL';

function senhaForte(senha) {
    const regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/;
    return regex.test(senha);
}

function escaparHtml(texto) {
    return String(texto)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

async function enviarEmailCodigo(email, nome, codigo, assunto) {
    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
        console.log(`[MODO DEV - E-MAIL] Para: ${email} | Código: ${codigo}`);
        return;
    }
    await transporter.sendMail({
        from: `"DiCar - Diário do Carro" <${process.env.EMAIL_USER}>`,
        to: email,
        subject: assunto,
        headers: {
            // RFC 3834: marca como mensagem automática e evita respostas de férias/ausência
            'Auto-Submitted': 'auto-generated',
            'X-Auto-Response-Suppress': 'All',
            // ID único por envio: impede que o Gmail agrupe códigos diferentes na mesma conversa
            'X-Entity-Ref-ID': crypto.randomUUID()
        },
        // Versão texto puro: e-mails só com HTML pontuam pior nos filtros de spam
        text: [
            `Olá, ${nome}!`,
            '',
            'Use o código abaixo para confirmar sua solicitação no DiCar:',
            '',
            `    ${codigo}`,
            '',
            'Este código expira em 15 minutos.',
            'Se você não fez esta solicitação, ignore este e-mail.',
            '',
            '--',
            'DiCar - Diário do Carro'
        ].join('\n'),
        html: `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escaparHtml(assunto)}</title></head>
<body style="margin:0; padding:16px; background:#F4F7FA;">
    <div style="font-family:Arial, Helvetica, sans-serif; max-width:480px; margin:0 auto; padding:24px; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:16px; color:#0F172A;">
        <h2 style="color:#1D4ED8; margin:0 0 8px;">DiCar</h2>
        <p>Olá, <strong>${escaparHtml(nome)}</strong>!</p>
        <p>Use o código abaixo para confirmar sua solicitação:</p>
        <div style="background:#EFF6FF; color:#1E3A8A; font-size:28px; font-weight:bold; letter-spacing:6px; text-align:center; padding:16px; border-radius:12px; margin:20px 0;">
            ${codigo}
        </div>
        <p style="color:#64748B; font-size:13px; margin:0 0 4px;">Este código expira em 15 minutos.</p>
        <p style="color:#64748B; font-size:13px; margin:0;">Se você não fez esta solicitação, ignore este e-mail.</p>
    </div>
</body>
</html>`
    });
}

// 1. Cadastro tradicional (envia código)
router.post('/cadastro', limiterAuth, validar({ nome: r.texto(100), email: r.email(), senha: r.senha() }), limiterEnvioCodigo, async (req, res) => {
    const { nome, email, senha } = req.dados;
    if (!senhaForte(senha)) {
        return res.status(400).json({
            erro: 'A senha deve ter no mínimo 8 caracteres, com letra maiúscula, minúscula, número e caractere especial.'
        });
    }

    try {
        const [existentes] = await db.query('SELECT id, verificado FROM usuarios WHERE email = ?', [email]);
        if (existentes.length > 0 && existentes[0].verificado) {
            return res.status(400).json({ erro: 'Este e-mail já está cadastrado.' });
        }

        const senhaHash = await bcrypt.hash(senha, 10);
        const codigo = gerarCodigo6Digitos();

        if (existentes.length > 0) {
            await db.query(
                "UPDATE usuarios SET nome = ?, senha_hash = ?, codigo_verificacao = ?, codigo_tipo = 'CADASTRO', codigo_tentativas = 0, codigo_expira_em = DATE_ADD(NOW(), INTERVAL 15 MINUTE) WHERE email = ?",
                [nome, senhaHash, hashCodigo(codigo), email]
            );
        } else {
            await db.query(
                "INSERT INTO usuarios (nome, email, senha_hash, verificado, codigo_verificacao, codigo_tipo, codigo_tentativas, codigo_expira_em) VALUES (?, ?, ?, FALSE, ?, 'CADASTRO', 0, DATE_ADD(NOW(), INTERVAL 15 MINUTE))",
                [nome, email, senhaHash, hashCodigo(codigo)]
            );
        }

        await enviarEmailCodigo(email, nome, codigo, 'Confirme sua conta no DiCar');
        res.json({ mensagem: 'Código enviado para o seu e-mail.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ erro: 'Erro ao cadastrar usuário ou enviar e-mail.' });
    }
});

// 2. Verificar código de cadastro
router.post('/verificar-email', limiterAuth, validar({ email: r.email(), codigo: r.codigo() }), async (req, res) => {
    const { email, codigo } = req.dados;
    try {
        const usuario = await conferirCodigo(email, codigo, 'CADASTRO');
        if (!usuario) {
            return res.status(400).json({ erro: 'Código inválido ou expirado.' });
        }

        await db.query(`UPDATE usuarios SET verificado = TRUE, ${LIMPA_CODIGO} WHERE id = ?`, [usuario.id]);

        const token = gerarToken(usuario);
        res.json({ token, usuario: { id: usuario.id, nome: usuario.nome, email: usuario.email } });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao validar código.' });
    }
});

// 3. Login tradicional
router.post('/login', limiterAuth, validar({ email: r.email(), senha: r.senha() }), async (req, res) => {
    const { email, senha } = req.dados;
    try {
        const [rows] = await db.query('SELECT * FROM usuarios WHERE email = ?', [email]);
        if (rows.length === 0) return res.status(401).json({ erro: 'E-mail ou senha inválidos.' });

        const usuario = rows[0];
        if (!usuario.verificado) {
            return res.status(403).json({ erro: 'Confirme o código enviado ao seu e-mail antes de entrar.', precisaVerificar: true });
        }
        if (!usuario.senha_hash) {
            return res.status(400).json({ erro: 'Esta conta usa Login com Google.' });
        }

        const senhaValida = await bcrypt.compare(senha, usuario.senha_hash);
        if (!senhaValida) return res.status(401).json({ erro: 'E-mail ou senha inválidos.' });

        const token = gerarToken(usuario);
        res.json({ token, usuario: { id: usuario.id, nome: usuario.nome, email: usuario.email } });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao fazer login.' });
    }
});

// Função auxiliar para autenticar/criar usuário via token Google
async function autenticarComTokenGoogle(credential) {
    const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID
    });
    const payload = ticket.getPayload();
    const { sub: googleId, name, email_verified } = payload;
    const email = String(payload.email || '').trim().toLowerCase();

    // Só vincula por e-mail se o Google garantir que o e-mail pertence a quem está logando
    if (!email_verified) {
        throw new Error('E-mail da conta Google não verificado.');
    }

    // Busca primeiro pelo google_id (identificador estável) e só depois pelo e-mail
    let [rows] = await db.query('SELECT * FROM usuarios WHERE google_id = ?', [googleId]);
    if (rows.length === 0) {
        [rows] = await db.query('SELECT * FROM usuarios WHERE email = ?', [email]);
    }
    let usuario;

    if (rows.length === 0) {
        const [result] = await db.query(
            'INSERT INTO usuarios (nome, email, google_id, verificado) VALUES (?, ?, ?, TRUE)',
            [name, email, googleId]
        );
        usuario = { id: result.insertId, nome: name, email };
    } else {
        usuario = rows[0];
        if (usuario.google_id && usuario.google_id !== googleId) {
            throw new Error('E-mail já vinculado a outra conta Google.');
        }
        if (!usuario.verificado) {
            // Cadastro nunca confirmado: a senha pode ter sido definida por outra pessoa
            // que só conhecia o e-mail. O dono real provou a posse via Google, então
            // descartamos a senha e o código pendentes.
            await db.query(
                `UPDATE usuarios SET google_id = ?, verificado = TRUE, senha_hash = NULL, ${LIMPA_CODIGO} WHERE id = ?`,
                [googleId, usuario.id]
            );
        } else if (!usuario.google_id) {
            await db.query('UPDATE usuarios SET google_id = ? WHERE id = ?', [googleId, usuario.id]);
        }
    }

    return { token: gerarToken(usuario), usuario };
}

// 4. Login com Google (via JSON/API)
router.post('/google', async (req, res) => {
    try {
        const { token, usuario } = await autenticarComTokenGoogle(req.body.credential);
        res.json({ token, usuario: { id: usuario.id, nome: usuario.nome, email: usuario.email } });
    } catch (err) {
        console.error('Erro no login Google:', err);
        res.status(401).json({ erro: 'Falha na autenticação com Google.' });
    }
});

// 4.1 Login com Google via Redirect (evita bloqueio de pop-up nos navegadores)
router.post('/google-redirect', async (req, res) => {
    try {
        // Proteção CSRF do Google: o g_csrf_token do cookie deve ser igual ao do corpo
        const csrfBody = req.body.g_csrf_token;
        if (!csrfBody || csrfBody !== lerCookie(req, 'g_csrf_token')) {
            throw new Error('Token CSRF do Google ausente ou inválido.');
        }

        const { token } = await autenticarComTokenGoogle(req.body.credential);
        // Token no fragmento (#): não é enviado ao servidor, não aparece nos logs nem no Referer
        res.redirect(`/index.html#google_token=${encodeURIComponent(token)}`);
    } catch (err) {
        console.error('Erro no redirect Google:', err);
        res.redirect('/index.html?erro_google=Falha%20ao%20entrar%20com%20Google');
    }
});

// 5. Esqueci minha senha
router.post('/esqueci-senha', limiterAuth, validar({ email: r.email() }), limiterEnvioCodigo, async (req, res) => {
    const { email } = req.dados;
    try {
        const [rows] = await db.query('SELECT id, nome FROM usuarios WHERE email = ?', [email]);
        if (rows.length > 0) {
            const codigo = gerarCodigo6Digitos();
            await db.query(
                "UPDATE usuarios SET codigo_verificacao = ?, codigo_tipo = 'RESET', codigo_tentativas = 0, codigo_expira_em = DATE_ADD(NOW(), INTERVAL 15 MINUTE) WHERE id = ?",
                [hashCodigo(codigo), rows[0].id]
            );
            await enviarEmailCodigo(email, rows[0].nome, codigo, 'Recuperação de senha - DiCar');
        }
        res.json({ mensagem: 'Se o e-mail existir, enviamos um código de recuperação.' });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao processar solicitação.' });
    }
});

// 6. Redefinir senha com código
router.post('/redefinir-senha', limiterAuth, validar({ email: r.email(), codigo: r.codigo(), novaSenha: r.senha() }), async (req, res) => {
    const { email, codigo, novaSenha } = req.dados;
    if (!senhaForte(novaSenha)) {
        return res.status(400).json({
            erro: 'A nova senha deve ter no mínimo 8 caracteres, com letra maiúscula, minúscula, número e caractere especial.'
        });
    }

    try {
        const usuario = await conferirCodigo(email, codigo, 'RESET');
        if (!usuario) return res.status(400).json({ erro: 'Código inválido ou expirado.' });

        const senhaHash = await bcrypt.hash(novaSenha, 10);
        await db.query(
            `UPDATE usuarios SET senha_hash = ?, verificado = TRUE, ${LIMPA_CODIGO} WHERE id = ?`,
            [senhaHash, usuario.id]
        );
        res.json({ mensagem: 'Senha alterada com sucesso!' });
    } catch (err) {
        res.status(500).json({ erro: 'Erro ao redefinir senha.' });
    }
});

module.exports = router;