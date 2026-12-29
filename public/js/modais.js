// Modais: abrir/fechar, caixa de aviso, confirmação, Esc, clique no fundo e focus trap.
// Funciona nas duas páginas (app.html e index.html): só depende dos .modal-backdrop do HTML.

const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
// Partes da página que ficam inertes (sem foco, sem clique, fora do leitor de tela) com um modal aberto
const FUNDO = 'header, main, nav, .auth-wrapper';

// O modal "de cima": o último aberto na ordem do HTML (aviso e confirmação vêm por último)
function modalDoTopo() {
    const abertos = document.querySelectorAll('.modal-backdrop.open');
    return abertos.length ? abertos[abertos.length - 1] : null;
}

// Com qualquer modal aberto, o resto da página fica inert; ao fechar o último, volta ao normal
function atualizarFundo() {
    const algumAberto = !!modalDoTopo();
    document.querySelectorAll(FUNDO).forEach(el => { el.inert = algumAberto; });
}

function abrirFundo(fundo, focar) {
    fundo.classList.add('open');
    atualizarFundo();
    (focar || fundo.querySelector('.modal')).focus();
}

// Ao abrir, o foco vai para o próprio modal (e não para o primeiro campo, para não abrir o
// teclado do celular sozinho); ao fechar, volta para o botão que abriu o modal.
let focoAntesDoModal = null;
export function abrirModal(id) {
    if (!modalDoTopo()) focoAntesDoModal = document.activeElement;
    abrirFundo(document.getElementById(id));
}

export function fecharModais() {
    document.querySelectorAll('.modal-backdrop').forEach(m => m.classList.remove('open'));
    atualizarFundo();
    if (focoAntesDoModal && document.contains(focoAntesDoModal)) focoAntesDoModal.focus();
    focoAntesDoModal = null;
}

// Caixa de aviso (erros e mensagens): fica por cima de um modal aberto sem fechá-lo
let focoAntesDoAviso = null;
export function mostrarAviso(texto) {
    const fundo = document.getElementById('msg-modal');
    if (!fundo.classList.contains('open')) focoAntesDoAviso = document.activeElement;
    document.getElementById('msg-texto').innerText = texto;
    abrirFundo(fundo, fundo.querySelector('button'));
}
export function fecharAviso() {
    document.getElementById('msg-modal').classList.remove('open');
    atualizarFundo();
    if (focoAntesDoAviso && document.contains(focoAntesDoAviso)) focoAntesDoAviso.focus();
    focoAntesDoAviso = null;
}

// Confirmação no visual do app. Devolve uma Promise: true se confirmou, false se cancelou
// (botão Cancelar, Esc ou clique fora). O foco começa em Cancelar, a opção segura.
let respostaConfirmacao = null;
export function confirmar(texto, { acao = 'Excluir' } = {}) {
    if (respostaConfirmacao) respostaConfirmacao(false);
    const fundo = document.getElementById('modal-confirmar');
    const anterior = document.activeElement;
    document.getElementById('confirmar-texto').innerText = texto;
    document.getElementById('confirmar-sim').innerText = acao;
    return new Promise((resolve) => {
        respostaConfirmacao = (resposta) => {
            respostaConfirmacao = null;
            fundo.classList.remove('open');
            atualizarFundo();
            if (anterior && document.contains(anterior)) anterior.focus();
            resolve(resposta);
        };
        abrirFundo(fundo, document.getElementById('confirmar-nao'));
    });
}

// Esc ou clique no fundo escuro: fecha só o que está por cima (aviso, depois confirmação, depois o modal)
function fecharModalDoTopo() {
    if (document.getElementById('msg-modal')?.classList.contains('open')) fecharAviso();
    else if (respostaConfirmacao) respostaConfirmacao(false);
    else fecharModais();
}

// Focus trap: com um modal aberto, Tab e Shift+Tab circulam só pelos elementos dele
function prenderFoco(e) {
    const fundo = modalDoTopo();
    if (!fundo) return;
    const modal = fundo.querySelector('.modal');
    const focaveis = [...modal.querySelectorAll(FOCAVEIS)].filter(el => el.offsetParent !== null);
    if (!focaveis.length) { e.preventDefault(); modal.focus(); return; }

    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    const atual = document.activeElement;
    const dentro = modal.contains(atual);

    if (e.shiftKey && (atual === primeiro || atual === modal || !dentro)) {
        e.preventDefault();
        ultimo.focus();
    } else if (!e.shiftKey && (atual === ultimo || !dentro)) {
        e.preventDefault();
        primeiro.focus();
    }
}

export function prepararModais() {
    document.addEventListener('keydown', (e) => {
        if (!modalDoTopo()) return;
        if (e.key === 'Escape') fecharModalDoTopo();
        else if (e.key === 'Tab') prenderFoco(e);
    });
    document.querySelectorAll('.modal-backdrop').forEach(fundo => {
        fundo.addEventListener('click', (e) => { if (e.target === fundo) fecharModalDoTopo(); });
    });
    document.getElementById('confirmar-sim')?.addEventListener('click', () => respostaConfirmacao && respostaConfirmacao(true));
    document.getElementById('confirmar-nao')?.addEventListener('click', () => respostaConfirmacao && respostaConfirmacao(false));
}
