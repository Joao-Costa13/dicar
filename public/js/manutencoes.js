// Manutenções: histórico, últimas do Início, cadastro e edição.
import { esc, urlSegura } from './util.js';
import { estado, api, aoEnviar, hoje, registros, guardar, buscar, estadoVazio, linkExterno, moeda, svgEdit, svgDel } from './nucleo.js';
import { abrirModal, fecharModais, confirmar } from './modais.js';
import { atualizarResumo } from './painel.js';

export function abrirModalManutencao(id = null, tituloSugerido = '') {
    const m = buscar(registros.manutencoes, id);
    document.getElementById('m-id').value = m ? m.id : '';
    document.getElementById('titulo-modal-manutencao').innerText = m ? 'Editar Manutenção' : 'Registrar Manutenção';
    document.getElementById('m-titulo').value = m ? m.titulo : tituloSugerido;
    document.getElementById('m-data').value = m ? m.data_servico.split('T')[0] : hoje();
    document.getElementById('m-valor').value = (m && Number(m.valor) > 0) ? m.valor : '';

    const temMo = m && Number(m.valor_mao_obra) > 0;
    document.getElementById('m-tem-mo').checked = !!temMo;
    document.getElementById('m-box-mo').classList.toggle('hidden', !temMo);
    document.getElementById('m-mo').value = temMo ? m.valor_mao_obra : '';

    document.getElementById('m-km').value = (m && m.km_servico) ? m.km_servico : '';

    const temProx = m && (m.data_proxima || m.km_proxima);
    document.getElementById('m-tem-prox').checked = !!temProx;
    document.getElementById('m-box-prox').classList.toggle('hidden', !temProx);
    document.getElementById('m-data-prox').value = (m && m.data_proxima) ? m.data_proxima : '';
    document.getElementById('m-km-prox').value = (m && m.km_proxima) ? m.km_proxima : '';

    document.getElementById('m-link').value = (m && m.link_comprovante) ? m.link_comprovante : '';
    abrirModal('modal-manutencao');
}

export async function deletarManutencao(id) {
    if (!(await confirmar('Apagar este registro do histórico?'))) return;
    await api(`/api/dados/${estado.veiculoAtivoId}/manutencoes/${id}`, 'DELETE');
    carregarManutencoes();
}

export async function carregarManutencoes() {
    const lista = await api(`/api/dados/${estado.veiculoAtivoId}/manutencoes`);
    guardar(registros.manutencoes, lista);
    atualizarResumo();
    const renderItem = (m) => {
        const total = Number(m.valor || 0) + Number(m.valor_mao_obra || 0);
        const proxTxt = [
            m.data_proxima ? `Prev: ${esc(m.data_proxima.split('-').reverse().join('/'))}` : '',
            m.km_proxima ? `Próx: ${Number(m.km_proxima).toLocaleString()} km` : ''
        ].filter(Boolean).join(' ou ');

        return `
        <div class="item-card">
            <div class="item-main">
                <h4>${esc(m.titulo)}</h4>
                <div class="item-meta">
                    ${new Date(m.data_servico).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}
                    ${m.km_servico ? ` • ${Number(m.km_servico).toLocaleString()} km` : ''}
                    ${proxTxt ? `<br><span style="color:var(--primary); font-weight:600;">${proxTxt}</span>` : ''}
                    ${urlSegura(m.link_comprovante) ? `<br>${linkExterno(m.link_comprovante, 'Ver nota no Drive ↗')}` : ''}
                </div>
            </div>
            <div class="item-right">
                ${total > 0 ? `<div class="price-tag">${moeda(total)}${Number(m.valor_mao_obra) > 0 ? `<span class="price-sub">M.O: ${moeda(m.valor_mao_obra)}</span>` : ''}</div>` : ''}
                <div class="action-icons">
                    <button type="button" class="mini-icon-btn" title="Editar" aria-label="Editar" data-acao="abrirModalManutencao" data-id="${m.id}">${svgEdit}</button>
                    <button type="button" class="mini-icon-btn del" title="Excluir" aria-label="Excluir" data-acao="deletarManutencao" data-id="${m.id}">${svgDel}</button>
                </div>
            </div>
        </div>`;
    };
    document.getElementById('lista-ultimas-manutencoes').innerHTML = lista.slice(0, 3).map(renderItem).join('') ||
        estadoVazio('Nenhum serviço registrado ainda.', { texto: '+ Registrar manutenção', acao: 'abrirModalManutencao' });
    document.getElementById('lista-historico').innerHTML = lista.map(renderItem).join('') ||
        estadoVazio('O histórico de serviços do carro aparece aqui.', { texto: '+ Registrar manutenção', acao: 'abrirModalManutencao' });
}

aoEnviar('form-manutencao', async () => {
    const id = document.getElementById('m-id').value;
    const temMo = document.getElementById('m-tem-mo').checked;
    const temProx = document.getElementById('m-tem-prox').checked;
    const payload = {
        titulo: document.getElementById('m-titulo').value,
        data_servico: document.getElementById('m-data').value,
        valor: document.getElementById('m-valor').value || 0,
        valor_mao_obra: temMo ? (document.getElementById('m-mo').value || 0) : 0,
        km_servico: document.getElementById('m-km').value || null,
        data_proxima: temProx ? (document.getElementById('m-data-prox').value || null) : null,
        km_proxima: temProx ? (document.getElementById('m-km-prox').value || null) : null,
        link_comprovante: document.getElementById('m-link').value || null
    };
    if (id) await api(`/api/dados/${estado.veiculoAtivoId}/manutencoes/${id}`, 'PUT', payload);
    else await api(`/api/dados/${estado.veiculoAtivoId}/manutencoes`, 'POST', payload);
    fecharModais(); carregarManutencoes();
});
