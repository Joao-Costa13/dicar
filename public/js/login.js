// Entrada do index.html (login, cadastro, verificação e recuperação de senha).
import { prepararModais, mostrarAviso, fecharAviso } from './modais.js';
import { registrarAcoes } from './acoes.js';
import { registrarServiceWorker, limparDadosOffline } from './pwa.js';

const GOOGLE_CLIENT_ID = '575054121044-65ggbrk0b4qkjqa9scag4fmmdap88btt.apps.googleusercontent.com';

// Voltou do redirecionamento do Google com token (no fragmento #) ou com erro (na query)
const googleToken = new URLSearchParams(window.location.hash.slice(1)).get('google_token');
const erroGoogle = new URLSearchParams(window.location.search).get('erro_google');

if (googleToken) {
    localStorage.setItem('dicar_token', googleToken);
    window.history.replaceState({}, document.title, '/index.html');
    window.location.href = '/app.html';
} else if (localStorage.getItem('dicar_token')) {
    // Já logado
    window.location.href = '/app.html';
} else {
    // Sem sessão: dados offline de um usuário anterior não devem ficar no aparelho
    limparDadosOffline();
}

let emailAtual = '';

function mostrarTela(id) {
    ['view-login', 'view-cadastro', 'view-verificar', 'view-esqueci'].forEach(v => document.getElementById(v).classList.add('hidden'));
    document.getElementById(id).classList.remove('hidden');
}

async function apiAuth(rota, body) {
    let res;
    try {
        res = await fetch('/api/auth' + rota, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
    } catch {
        throw new Error('Sem conexão com o servidor. Verifique sua internet e tente de novo.');
    }
    const ehJson = (res.headers.get('content-type') || '').includes('application/json');
    const data = ehJson ? await res.json() : null;
    if (!res.ok) throw new Error((data && data.erro) || 'Erro inesperado. Tente novamente em instantes.');
    return data;
}

// Formulário com envio tratado: erro vira aviso, sem recarregar a página
function aoEnviar(formId, acao) {
    document.getElementById(formId).addEventListener('submit', async (e) => {
        e.preventDefault();
        try { await acao(); } catch (err) { mostrarAviso(err.message); }
    });
}

function entrar(data) {
    localStorage.setItem('dicar_token', data.token);
    localStorage.setItem('dicar_user', JSON.stringify(data.usuario));
    window.location.href = '/app.html';
}

aoEnviar('form-login', async () => {
    entrar(await apiAuth('/login', {
        email: document.getElementById('login-email').value,
        senha: document.getElementById('login-senha').value
    }));
});

aoEnviar('form-cadastro', async () => {
    emailAtual = document.getElementById('cad-email').value;
    await apiAuth('/cadastro', {
        nome: document.getElementById('cad-nome').value,
        email: emailAtual,
        senha: document.getElementById('cad-senha').value
    });
    document.getElementById('email-verificando').innerText = emailAtual;
    mostrarTela('view-verificar');
});

aoEnviar('form-verificar', async () => {
    entrar(await apiAuth('/verificar-email', { email: emailAtual, codigo: document.getElementById('cod-verificacao').value }));
});

aoEnviar('form-esqueci', async () => {
    emailAtual = document.getElementById('esq-email').value;
    const data = await apiAuth('/esqueci-senha', { email: emailAtual });
    mostrarAviso(data.mensagem);
    document.getElementById('box-redefinir').classList.remove('hidden');
});

aoEnviar('form-redefinir', async () => {
    const data = await apiAuth('/redefinir-senha', {
        email: emailAtual,
        codigo: document.getElementById('red-codigo').value,
        novaSenha: document.getElementById('red-senha').value
    });
    mostrarAviso(data.mensagem);
    mostrarTela('view-login');
});

// Google Sign-In em modo redirect (sem pop-up bloqueado). O script do Google carrega em paralelo.
function iniciarGoogleLogin() {
    if (window.google && window.google.accounts && window.google.accounts.id) {
        window.google.accounts.id.initialize({
            client_id: GOOGLE_CLIENT_ID,
            ux_mode: 'redirect',
            login_uri: window.location.origin + '/api/auth/google-redirect'
        });
        // Mesma largura dos campos do cartão (o Google aceita de 200 a 400 px)
        const container = document.getElementById('google-btn-container');
        const largura = Math.max(200, Math.min(400, Math.floor(container.getBoundingClientRect().width)));
        window.google.accounts.id.renderButton(container, { theme: 'outline', size: 'large', width: largura });
    } else {
        setTimeout(iniciarGoogleLogin, 300);
    }
}

registrarAcoes({
    acoes: {
        mostrarTela: (el) => mostrarTela(el.dataset.tela),
        fecharAviso: () => fecharAviso()
    }
});
prepararModais();
registrarServiceWorker();
iniciarGoogleLogin();

if (erroGoogle) {
    mostrarAviso(erroGoogle);
    window.history.replaceState({}, document.title, '/index.html');
}
