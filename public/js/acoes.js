// Delegação de eventos: substitui os onclick/onchange que ficavam no HTML (bloqueados pela CSP).
//   data-acao="nome"        clique  -> acoes[nome](elemento)
//   data-ao-mudar="nome"    change  -> aoMudar[nome](elemento)
//   data-alterna="id"       change de checkbox -> mostra/esconde o elemento #id conforme marcado
// Os dados que a ação precisa vão em data-* (data-id, data-aba, data-formato...).

export function registrarAcoes({ acoes = {}, aoMudar = {} }) {
    document.addEventListener('click', (e) => {
        const el = e.target.closest('[data-acao]');
        if (!el || el.disabled) return;
        const acao = acoes[el.dataset.acao];
        if (!acao) {
            console.error(`Ação não registrada: ${el.dataset.acao}`);
            return;
        }
        e.preventDefault();
        acao(el, e);
    });

    document.addEventListener('change', (e) => {
        const el = e.target;
        if (el.dataset.alterna) {
            document.getElementById(el.dataset.alterna).classList.toggle('hidden', !el.checked);
        }
        if (el.dataset.aoMudar) {
            const acao = aoMudar[el.dataset.aoMudar];
            if (acao) acao(el, e);
            else console.error(`Ação de mudança não registrada: ${el.dataset.aoMudar}`);
        }
    });
}
