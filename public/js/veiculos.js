// Veículos: lista do topo, cadastro/edição, troca de carro, abas e carregamento geral.
import { esc } from './util.js';
import { estado, api, aoEnviar, ESQUELETO } from './nucleo.js';
import { abrirModal, fecharModais, confirmar } from './modais.js';
import { carregarPendencias } from './pendencias.js';
import { carregarManutencoes } from './manutencoes.js';
import { carregarFinanciamento, carregarCustos } from './custos.js';
import { carregarRelatorio } from './relatorio.js';

export async function iniciar() {
    estado.veiculosLista = await api('/api/veiculos');
    const sel = document.getElementById('select-veiculo');
    // Sem veículo: mostra as boas-vindas no lugar das abas (o CSS cuida do resto)
    const semVeiculo = estado.veiculosLista.length === 0;
    document.body.classList.toggle('sem-veiculo', semVeiculo);
    if (semVeiculo) {
        sel.innerHTML = '';
        estado.veiculoAtivoId = null;
        localStorage.removeItem('dicar_veiculo_id');
        return;
    }
    if (!estado.veiculosLista.some(v => String(v.id) === String(estado.veiculoAtivoId))) {
        estado.veiculoAtivoId = estado.veiculosLista[0].id;
        localStorage.setItem('dicar_veiculo_id', estado.veiculoAtivoId);
    }
    sel.innerHTML = estado.veiculosLista.map(v =>
        `<option value="${v.id}" ${String(v.id) === String(estado.veiculoAtivoId) ? 'selected' : ''}>${esc(v.modelo)} • ${esc(v.ano)}</option>`).join('');
    carregarTudo();
}

export function abrirModalVeiculo(v = null) {
    document.getElementById('v-id').value = v ? v.id : '';
    document.getElementById('titulo-modal-veiculo').innerText = v ? 'Editar Veículo' : 'Adicionar Veículo';
    document.getElementById('v-modelo').value = v ? v.modelo : '';
    document.getElementById('v-ano').value = v ? v.ano : 2004;
    const fin = v ? !!v.financiado : false;
    document.getElementById('v-financiado').checked = fin;
    document.getElementById('campos-fin').classList.toggle('hidden', !fin);
    document.getElementById('v-total').value = v ? v.valor_total_financiado : '';
    document.getElementById('v-parcela').value = v ? v.valor_parcela_base : '';
    document.getElementById('v-qtd').value = v ? v.parcelas_totais : '';
    document.getElementById('v-km').value = v && v.km_atual !== null ? v.km_atual : '';
    document.getElementById('box-excluir-veiculo').classList.toggle('hidden', !v);
    abrirModal('modal-veiculo');
}

export function editarVeiculoAtual() {
    const atual = estado.veiculosLista.find(v => String(v.id) === String(estado.veiculoAtivoId));
    if (atual) abrirModalVeiculo(atual);
}

export async function deletarVeiculoAtual() {
    if (!(await confirmar('O veículo e todo o histórico dele (pendências, manutenções, custos e parcelas) serão apagados. Isso não pode ser desfeito.', { acao: 'Excluir veículo' }))) return;
    await api(`/api/veiculos/${estado.veiculoAtivoId}`, 'DELETE');
    fecharModais();
    iniciar();
}

export function trocarVeiculo(id) {
    estado.veiculoAtivoId = id;
    localStorage.setItem('dicar_veiculo_id', id);
    carregarTudo();
    if (document.getElementById('tab-relatorio').classList.contains('active')) carregarRelatorio();
}

// O botão da barra de navegação da aba é marcado como atual (também quando a aba é aberta por outro botão)
export function mudarAba(abaId) {
    document.querySelectorAll('.tab-view').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => { n.classList.remove('active'); n.removeAttribute('aria-current'); });
    document.getElementById(abaId).classList.add('active');
    const botao = document.querySelector(`.nav-item[data-aba="${abaId}"]`);
    if (botao) { botao.classList.add('active'); botao.setAttribute('aria-current', 'page'); }
    if (abaId === 'tab-relatorio') carregarRelatorio();
}

// Esqueleto exibido nas listas enquanto os dados chegam (ao abrir o app e ao trocar de carro)
const LISTAS = ['hero-lista', 'lista-lembretes', 'box-consumo', 'lista-pendencias', 'lista-ultimas-manutencoes', 'lista-historico', 'lista-fixos', 'lista-abastecimentos'];

export async function carregarTudo() {
    if (!estado.veiculoAtivoId) return;
    const principal = document.querySelector('main');
    LISTAS.forEach(id => { document.getElementById(id).innerHTML = ESQUELETO; });
    principal.setAttribute('aria-busy', 'true');
    try {
        await Promise.all([carregarPendencias(), carregarManutencoes(), carregarFinanciamento(), carregarCustos()]);
    } finally {
        principal.removeAttribute('aria-busy');
    }
}

aoEnviar('form-veiculo', async () => {
    const id = document.getElementById('v-id').value;
    const payload = {
        modelo: document.getElementById('v-modelo').value,
        ano: document.getElementById('v-ano').value,
        km_atual: document.getElementById('v-km').value,
        financiado: document.getElementById('v-financiado').checked,
        valor_total_financiado: document.getElementById('v-total').value,
        valor_parcela_base: document.getElementById('v-parcela').value,
        parcelas_totais: document.getElementById('v-qtd').value
    };
    if (id) {
        await api(`/api/veiculos/${id}`, 'PUT', payload);
    } else {
        const res = await api('/api/veiculos', 'POST', payload);
        // O carro recém-criado vira o selecionado
        estado.veiculoAtivoId = res.id;
        localStorage.setItem('dicar_veiculo_id', res.id);
    }
    fecharModais(); iniciar();
});
