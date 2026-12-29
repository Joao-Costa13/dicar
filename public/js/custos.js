// Aba Custos: financiamento e parcelas, despesas fixas, abastecimentos e consumo.
import { formatarKm, proximaParcela, esc, urlSegura } from './util.js';
import { estado, api, aoEnviar, hoje, registros, guardar, buscar, estadoVazio, linkExterno, moeda, decimal, svgEdit, svgDel } from './nucleo.js';
import { abrirModal, fecharModais, confirmar } from './modais.js';
import { atualizarResumo } from './painel.js';

// Mês do controle mensal começa no mês atual
document.getElementById('filtro-mes').value = hoje().slice(0, 7);

// ==================== FINANCIAMENTO ====================
let financiamentoAtual = null;

export async function deletarParcela(parcelaId) {
    if (!(await confirmar('Desfazer o registro desta parcela?', { acao: 'Desfazer' }))) return;
    await api(`/api/veiculos/${estado.veiculoAtivoId}/parcelas/${parcelaId}`, 'DELETE');
    carregarFinanciamento();
}

// Os valores sugeridos são calculados ao abrir o modal, com os dados mais recentes
export function abrirModalParcela() {
    if (!financiamentoAtual) return;
    document.getElementById('parc-num').value = proximaParcela(financiamentoAtual.parcelas);
    document.getElementById('parc-valor').value = financiamentoAtual.veiculo.valor_parcela_base;
    document.getElementById('parc-data').value = hoje();
    abrirModal('modal-parcela');
}

export async function carregarFinanciamento() {
    const fin = await api(`/api/veiculos/${estado.veiculoAtivoId}/financiamento`);
    financiamentoAtual = fin;
    atualizarResumo();
    const box = document.getElementById('box-financiamento');
    if (!fin.veiculo.financiado) { box.innerHTML = ''; return; }
    const pct = Math.min(100, (fin.totalPago / fin.veiculo.valor_total_financiado) * 100 || 0);

    const ultimasParcelas = fin.parcelas.slice(0, 3).map(p => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding-top:8px; margin-top:8px; border-top:1px solid var(--border); font-size:12.5px;">
            <span>Parcela <strong>#${p.numero_parcela}</strong> • ${new Date(p.data_pagamento).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}</span>
            <div style="display:flex; align-items:center; gap:8px;">
                <strong>${moeda(p.valor_pago)}</strong>
                <button type="button" class="mini-icon-btn del" title="Excluir parcela" aria-label="Excluir parcela" data-acao="deletarParcela" data-id="${p.id}">${svgDel}</button>
            </div>
        </div>
    `).join('');

    box.innerHTML = `
        <div class="item-card col">
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <h4>Financiamento (${fin.parcelas.length}/${fin.veiculo.parcelas_totais} pagas)</h4>
                <button type="button" class="btn btn-primary btn-sm" data-acao="abrirModalParcela">Pagar Parcela</button>
            </div>
            <div class="progress-bg"><div class="progress-fill" style="width:${pct}%"></div></div>
            <div style="display:flex; justify-content:space-between; font-size:13px; color:var(--text-sec);">
                <span>Pago: <strong style="color:var(--text);">${moeda(fin.totalPago)}</strong></span>
                <span>Restante: <strong style="color:var(--text);">${moeda(fin.restante)}</strong></span>
            </div>
            ${ultimasParcelas}
        </div>`;
}

// ==================== DESPESAS FIXAS ====================
export function abrirModalFixo(id = null) {
    const f = buscar(registros.fixos, id);
    document.getElementById('f-id').value = f ? f.id : '';
    document.getElementById('titulo-modal-fixo').innerText = f ? 'Editar Despesa Fixa' : 'Nova Despesa Fixa';
    document.getElementById('f-titulo').value = f ? f.titulo : '';
    document.getElementById('f-valor').value = f ? f.valor_padrao : '';
    document.getElementById('f-dia').value = f ? f.dia_vencimento : 10;
    document.getElementById('f-link').value = (f && f.link_pasta_drive) ? f.link_pasta_drive : '';
    abrirModal('modal-fixo');
}

export function abrirModalPagarFixo(id) {
    const f = buscar(registros.fixos, id);
    if (!f) return;
    document.getElementById('pf-id').value = f.id;
    document.getElementById('titulo-pagar-fixo').innerText = `Pagar: ${f.titulo}`;
    document.getElementById('pf-valor').value = f.valor_padrao;
    document.getElementById('pf-data').value = hoje();

    const boxDrive = document.getElementById('pf-box-drive');
    const btnDrive = document.getElementById('pf-btn-drive');
    const linkDrive = urlSegura(f.link_pasta_drive);
    if (linkDrive) {
        btnDrive.href = linkDrive;
        boxDrive.classList.remove('hidden');
    } else {
        boxDrive.classList.add('hidden');
    }
    abrirModal('modal-pagar-fixo');
}

export async function desfazerPagamentoFixo(pagamentoId) {
    if (!(await confirmar('Desfazer o pagamento deste mês?', { acao: 'Desfazer' }))) return;
    await api(`/api/dados/${estado.veiculoAtivoId}/pagamentos-fixos/${pagamentoId}`, 'DELETE');
    carregarCustos();
}

export async function deletarFixo(id) {
    if (!(await confirmar('Remover esta despesa fixa? Os pagamentos registrados dela também serão apagados.', { acao: 'Remover' }))) return;
    await api(`/api/dados/${estado.veiculoAtivoId}/fixos/${id}`, 'DELETE');
    carregarCustos();
}

// ==================== ABASTECIMENTOS ====================
export function abrirModalAbastecimento(id = null) {
    const a = buscar(registros.abastecimentos, id);
    document.getElementById('a-id').value = a ? a.id : '';
    document.getElementById('titulo-modal-abast').innerText = a ? 'Editar Abastecimento' : 'Registrar Abastecimento';
    document.getElementById('a-data').value = a ? a.data_abastecimento.split('T')[0] : hoje();
    document.getElementById('a-valor').value = a ? a.valor : '';
    document.getElementById('a-litros').value = a && a.litros !== null ? a.litros : '';
    document.getElementById('a-km').value = a && a.km !== null ? a.km : '';
    document.getElementById('a-cheio').checked = !!(a && a.tanque_cheio);
    abrirModal('modal-abastecimento');
}

export async function deletarAbastecimento(id) {
    if (!(await confirmar('Apagar este abastecimento?'))) return;
    await api(`/api/dados/${estado.veiculoAtivoId}/abastecimentos/${id}`, 'DELETE');
    carregarCustos();
}

// ==================== LISTAS DO MÊS ====================
export async function carregarCustos() {
    const mes = document.getElementById('filtro-mes').value;
    const dados = await api(`/api/dados/${estado.veiculoAtivoId}/custos/${mes}`);
    guardar(registros.fixos, dados.fixos);
    guardar(registros.abastecimentos, dados.abastecimentos);
    atualizarResumo();

    document.getElementById('lista-fixos').innerHTML = dados.fixos.map(f => `
        <div class="item-card">
            <div class="item-main">
                <h4>${esc(f.titulo)} • Dia ${esc(f.dia_vencimento)}</h4>
                <div class="item-meta">
                    ${f.pagamento_id ? `<span class="badge badge-OK">Pago (${moeda(f.valor_pago)})</span>` : `Valor base: ${moeda(f.valor_padrao)}`}
                    ${urlSegura(f.link_pasta_drive) ? ` • ${linkExterno(f.link_pasta_drive, 'Pasta Drive ↗')}` : ''}
                </div>
            </div>
            <div class="item-right">
                ${!f.pagamento_id
                    ? `<button type="button" class="btn btn-primary btn-sm" data-acao="abrirModalPagarFixo" data-id="${f.id}">Pagar</button>`
                    : `<button type="button" class="btn btn-outline btn-sm" data-acao="desfazerPagamentoFixo" data-id="${f.pagamento_id}">Desfazer</button>`}
                <div class="action-icons">
                    <button type="button" class="mini-icon-btn" title="Editar" aria-label="Editar" data-acao="abrirModalFixo" data-id="${f.id}">${svgEdit}</button>
                    <button type="button" class="mini-icon-btn del" title="Excluir" aria-label="Excluir" data-acao="deletarFixo" data-id="${f.id}">${svgDel}</button>
                </div>
            </div>
        </div>`).join('') ||
        estadoVazio('Seguro, IPVA, estacionamento: cadastre o que se repete todo mês.', { texto: '+ Nova despesa fixa', acao: 'abrirModalFixo' });

    const totalGas = dados.abastecimentos.reduce((acc, a) => acc + Number(a.valor), 0);
    document.getElementById('total-gasolina').innerText = moeda(totalGas);

    document.getElementById('lista-abastecimentos').innerHTML = dados.abastecimentos.map(a => `
        <div class="item-card">
            <div class="item-main">
                <h4>Abastecimento${a.tanque_cheio ? ' · tanque cheio' : ''}</h4>
                <div class="item-meta">${[
                    new Date(a.data_abastecimento).toLocaleDateString('pt-BR', { timeZone: 'UTC' }),
                    a.litros ? `${decimal(a.litros)} L (${moeda(a.valor / a.litros)}/L)` : '',
                    a.km ? formatarKm(a.km) : ''
                ].filter(Boolean).join(' • ')}</div>
            </div>
            <div class="item-right">
                <div class="price-tag">${moeda(a.valor)}</div>
                <div class="action-icons">
                    <button type="button" class="mini-icon-btn" title="Editar" aria-label="Editar" data-acao="abrirModalAbastecimento" data-id="${a.id}">${svgEdit}</button>
                    <button type="button" class="mini-icon-btn del" title="Excluir" aria-label="Excluir" data-acao="deletarAbastecimento" data-id="${a.id}">${svgDel}</button>
                </div>
            </div>
        </div>`).join('') ||
        estadoVazio('Nenhum abastecimento neste mês.', { texto: '+ Registrar abastecimento', acao: 'abrirModalAbastecimento' });
}

// ==================== CONSUMO ====================
export async function carregarConsumo() {
    const c = await api(`/api/dados/${estado.veiculoAtivoId}/consumo`);
    const box = document.getElementById('box-consumo');
    if (c.media_km_por_litro === null) {
        box.innerHTML = estadoVazio('Registre abastecimentos com litros, KM e tanque cheio: a partir do segundo tanque cheio o consumo do carro aparece aqui.');
        return;
    }
    box.innerHTML = `
        <div class="item-card consumo-card">
            <div><small>Consumo médio</small><strong>${decimal(c.media_km_por_litro)} km/l</strong></div>
            <div><small>Custo por km</small><strong>${moeda(c.custo_por_km)}</strong></div>
            <div><small>Último tanque</small><strong>${decimal(c.ultimo.km_por_litro)} km/l</strong><span>${formatarKm(c.ultimo.km_rodados)}</span></div>
        </div>`;
}

// ==================== FORMULÁRIOS ====================
aoEnviar('form-parcela', async () => {
    await api(`/api/veiculos/${estado.veiculoAtivoId}/parcelas`, 'POST', {
        numero_parcela: document.getElementById('parc-num').value,
        valor_pago: document.getElementById('parc-valor').value,
        data_pagamento: document.getElementById('parc-data').value
    });
    fecharModais(); carregarFinanciamento();
});

aoEnviar('form-fixo', async () => {
    const id = document.getElementById('f-id').value;
    const payload = {
        titulo: document.getElementById('f-titulo').value,
        valor_padrao: document.getElementById('f-valor').value,
        dia_vencimento: document.getElementById('f-dia').value,
        link_pasta_drive: document.getElementById('f-link').value || null
    };
    if (id) await api(`/api/dados/${estado.veiculoAtivoId}/fixos/${id}`, 'PUT', payload);
    else await api(`/api/dados/${estado.veiculoAtivoId}/fixos`, 'POST', payload);
    fecharModais(); carregarCustos();
});

aoEnviar('form-pagar-fixo', async () => {
    const fixoId = document.getElementById('pf-id').value;
    await api(`/api/dados/${estado.veiculoAtivoId}/fixos/${fixoId}/pagar`, 'POST', {
        mes_ano: document.getElementById('filtro-mes').value,
        valor_pago: document.getElementById('pf-valor').value,
        data_pagamento: document.getElementById('pf-data').value
    });
    fecharModais(); carregarCustos();
});

aoEnviar('form-abastecimento', async () => {
    const id = document.getElementById('a-id').value;
    const payload = {
        data_abastecimento: document.getElementById('a-data').value,
        valor: document.getElementById('a-valor').value,
        litros: document.getElementById('a-litros').value,
        km: document.getElementById('a-km').value,
        tanque_cheio: document.getElementById('a-cheio').checked
    };
    if (id) await api(`/api/dados/${estado.veiculoAtivoId}/abastecimentos/${id}`, 'PUT', payload);
    else await api(`/api/dados/${estado.veiculoAtivoId}/abastecimentos`, 'POST', payload);
    fecharModais(); carregarCustos();
});
