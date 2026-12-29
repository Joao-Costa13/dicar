// Início: card de gastos do mês, lembretes de manutenção e hodômetro.
import { esc, leituraKm, leituraMoeda, STATUS_LEMBRETE, textoLembrete } from './util.js';
import { estado, api, aoEnviar, hoje, moeda, estadoVazio } from './nucleo.js';
import { abrirModal, fecharModais } from './modais.js';
import { abrirModalManutencao } from './manutencoes.js';
import { carregarConsumo } from './custos.js';

// ==================== RESUMO DO MÊS ====================
// Sempre o mês atual, independente do mês escolhido na aba Custos
export async function carregarResumo() {
    const mes = hoje().slice(0, 7);
    const resumo = await api(`/api/dados/${estado.veiculoAtivoId}/resumo/${mes}`);
    const [ano, numeroMes] = mes.split('-').map(Number);
    const nomeMes = new Date(ano, numeroMes - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });

    document.getElementById('hero-gasto-rotulo').innerText = `Gastos de ${nomeMes}`;
    document.getElementById('hero-gasto-mes').innerHTML = leituraMoeda(resumo.total);
    // Uma linha por categoria com gasto (nome à esquerda, valor à direita), em vez de um texto corrido
    const nomes = { combustivel: 'Combustível', fixos: 'Fixos', manutencoes: 'Manutenção', parcelas: 'Parcelas' };
    document.getElementById('hero-gasto-detalhe').innerHTML = Object.entries(resumo.categorias)
        .filter(([, valor]) => valor > 0)
        .map(([nome, valor]) => `<span class="hero-categoria"><span>${nomes[nome]}</span><span>${moeda(valor)}</span></span>`)
        .join('');
}

// ==================== LEMBRETES E HODÔMETRO ====================
let kmAtual = null;
let lembretesAtuais = [];

export async function carregarLembretes() {
    const dados = await api(`/api/dados/${estado.veiculoAtivoId}/lembretes`);
    kmAtual = dados.km_atual;
    lembretesAtuais = dados.lembretes;
    document.getElementById('km-atual-texto').innerHTML = kmAtual === null ? 'Informar KM' : leituraKm(kmAtual);

    const visiveis = lembretesAtuais.slice(0, 4);
    document.getElementById('lista-lembretes').innerHTML = visiveis.length ? visiveis.map((l, i) => {
        const status = STATUS_LEMBRETE[l.status];
        return `
        <div class="item-card">
            <div class="item-main">
                <span class="badge badge-${status.classe}">${status.texto}</span>
                <h4 style="margin-top:6px;">${esc(l.titulo)}</h4>
                <div class="item-meta">${esc(textoLembrete(l))}</div>
            </div>
            <div class="item-right">
                <button type="button" class="btn btn-outline btn-sm" data-acao="registrarDoLembrete" data-indice="${i}">Registrar</button>
            </div>
        </div>`;
    }).join('') : estadoVazio('Nenhum lembrete. Ao registrar uma manutenção, informe a próxima troca (KM ou mês) para ser avisado aqui.');
}

// "Registrar" abre uma manutenção nova já com o título do serviço do lembrete
export function registrarDoLembrete(indice) {
    const l = lembretesAtuais[indice];
    if (l) abrirModalManutencao(null, l.titulo);
}

export function abrirModalKm() {
    document.getElementById('km-atual').value = kmAtual === null ? '' : kmAtual;
    abrirModal('modal-km');
}

// Várias listas mudam ao mesmo tempo (ex.: carregarTudo); resumo, lembretes e consumo são buscados uma vez só
let painelAgendado = null;
export function atualizarResumo() {
    clearTimeout(painelAgendado);
    painelAgendado = setTimeout(() => { carregarResumo(); carregarLembretes(); carregarConsumo(); }, 50);
}

aoEnviar('form-km', async () => {
    await api(`/api/veiculos/${estado.veiculoAtivoId}/km`, 'PUT', { km_atual: document.getElementById('km-atual').value });
    fecharModais(); carregarLembretes();
});
