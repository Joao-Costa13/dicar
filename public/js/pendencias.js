// Pendências: lista do Início e da aba Pendências, cadastro e conclusão (com envio ao histórico).
import { esc, contarPendencias, nomePrioridade } from './util.js';
import { estado, api, aoEnviar, hoje, registros, guardar, buscar, estadoVazio, svgEdit, svgDel } from './nucleo.js';
import { abrirModal, fecharModais, confirmar } from './modais.js';
import { carregarManutencoes } from './manutencoes.js';

export function abrirModalPendencia(id = null) {
    const item = buscar(registros.pendencias, id);
    document.getElementById('p-id').value = item ? item.id : '';
    document.getElementById('titulo-modal-pendencia').innerText = item ? 'Editar pendência' : 'Nova pendência';
    document.getElementById('p-titulo').value = item ? item.titulo : '';
    document.getElementById('p-prioridade').value = item ? item.prioridade : 'MEDIA';
    abrirModal('modal-pendencia');
}

export async function deletarPendencia(id) {
    if (!(await confirmar('Apagar esta pendência?'))) return;
    await api(`/api/dados/${estado.veiculoAtivoId}/pendencias/${id}`, 'DELETE');
    carregarPendencias();
}

export async function carregarPendencias() {
    const lista = await api(`/api/dados/${estado.veiculoAtivoId}/pendencias`);
    guardar(registros.pendencias, lista);
    document.getElementById('hero-contador').innerText = contarPendencias(lista.length);

    const top3 = lista.slice(0, 3);
    document.getElementById('hero-lista').innerHTML = top3.length ? top3.map(p => `
        <div class="hero-item">
            <div><strong>${esc(p.titulo)}</strong><span>Prioridade ${esc(nomePrioridade(p.prioridade).toLowerCase())}</span></div>
            <button type="button" class="hero-ok-btn" data-acao="abrirConcluir" data-id="${p.id}">Concluir</button>
        </div>
    `).join('') : '<p style="font-size:13.5px; opacity:0.85;">Nenhuma pendência no momento. Tudo em dia!</p>';

    document.getElementById('lista-pendencias').innerHTML = lista.length ? lista.map(p => `
        <div class="item-card">
            <div class="item-main">
                <span class="badge badge-${esc(p.prioridade)}">${esc(nomePrioridade(p.prioridade))}</span>
                <h4 style="margin-top:6px;">${esc(p.titulo)}</h4>
            </div>
            <div class="item-right">
                <button type="button" class="btn btn-primary btn-sm" data-acao="abrirConcluir" data-id="${p.id}">Concluir</button>
                <div class="action-icons">
                    <button type="button" class="mini-icon-btn" title="Editar" aria-label="Editar" data-acao="abrirModalPendencia" data-id="${p.id}">${svgEdit}</button>
                    <button type="button" class="mini-icon-btn del" title="Excluir" aria-label="Excluir" data-acao="deletarPendencia" data-id="${p.id}">${svgDel}</button>
                </div>
            </div>
        </div>
    `).join('') : estadoVazio('Nada pendente por aqui. Anote o que o carro precisa para não esquecer.', { texto: '+ Nova pendência', acao: 'abrirModalPendencia' });
}

export function abrirConcluir(id) {
    const p = buscar(registros.pendencias, id);
    if (!p) return;
    document.getElementById('conc-id').value = p.id;
    document.getElementById('titulo-concluir').innerText = `Concluir: ${p.titulo}`;
    const importante = p.prioridade !== 'BAIXA';
    document.getElementById('conc-salvar').checked = importante;
    document.getElementById('conc-detalhes').classList.toggle('hidden', !importante);
    document.getElementById('conc-data').value = hoje();
    document.getElementById('conc-valor').value = '';
    document.getElementById('conc-tem-mo').checked = false;
    document.getElementById('conc-box-mo').classList.add('hidden');
    document.getElementById('conc-mo').value = '';
    document.getElementById('conc-km').value = '';
    document.getElementById('conc-tem-prox').checked = false;
    document.getElementById('conc-box-prox').classList.add('hidden');
    document.getElementById('conc-data-prox').value = '';
    document.getElementById('conc-km-prox').value = '';
    document.getElementById('conc-link').value = '';
    abrirModal('modal-concluir');
}

aoEnviar('form-pendencia', async () => {
    const id = document.getElementById('p-id').value;
    const payload = {
        titulo: document.getElementById('p-titulo').value,
        prioridade: document.getElementById('p-prioridade').value
    };
    if (id) await api(`/api/dados/${estado.veiculoAtivoId}/pendencias/${id}`, 'PUT', payload);
    else await api(`/api/dados/${estado.veiculoAtivoId}/pendencias`, 'POST', payload);
    fecharModais(); carregarPendencias();
});

aoEnviar('form-concluir', async () => {
    const id = document.getElementById('conc-id').value;
    const temMo = document.getElementById('conc-tem-mo').checked;
    const temProx = document.getElementById('conc-tem-prox').checked;
    await api(`/api/dados/${estado.veiculoAtivoId}/pendencias/${id}/concluir`, 'POST', {
        salvarHistorico: document.getElementById('conc-salvar').checked,
        data_servico: document.getElementById('conc-data').value,
        valor: document.getElementById('conc-valor').value || 0,
        valor_mao_obra: temMo ? (document.getElementById('conc-mo').value || 0) : 0,
        km_servico: document.getElementById('conc-km').value || null,
        data_proxima: temProx ? (document.getElementById('conc-data-prox').value || null) : null,
        km_proxima: temProx ? (document.getElementById('conc-km-prox').value || null) : null,
        link_comprovante: document.getElementById('conc-link').value || null
    });
    fecharModais(); carregarPendencias(); carregarManutencoes();
});
