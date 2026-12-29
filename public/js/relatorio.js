// Aba Relatório: gastos do ano por categoria e por mês, e download do extrato (Excel e CSV).
import { esc, topoDoEixo, leituraMoeda } from './util.js';
import { estado, token, api, sair, moeda, estadoVazio, ESQUELETO, hoje, mostrarAviso } from './nucleo.js';

// Cores das categorias: ordem fixa da paleta validada (ver --serie-* no style.css)
const CATEGORIAS_RELATORIO = [
    { chave: 'combustivel', nome: 'Combustível' },
    { chave: 'fixos', nome: 'Despesas fixas' },
    { chave: 'manutencoes', nome: 'Manutenção' },
    { chave: 'parcelas', nome: 'Parcelas' }
];
const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

// Anos no seletor: o atual e os 4 anteriores
const anoAtual = Number(hoje().slice(0, 4));
document.getElementById('filtro-ano').innerHTML = [0, 1, 2, 3, 4]
    .map(i => `<option value="${anoAtual - i}">${anoAtual - i}</option>`).join('');

export async function carregarRelatorio() {
    const box = document.getElementById('box-relatorio');
    const ano = document.getElementById('filtro-ano').value;
    box.innerHTML = ESQUELETO;
    const r = await api(`/api/dados/${estado.veiculoAtivoId}/relatorio/${ano}`);

    if (r.total === 0) {
        box.innerHTML = estadoVazio(`Nenhum gasto registrado em ${esc(ano)}.`);
        return;
    }

    // Números principais
    const destaques = [
        ['Total do ano', leituraMoeda(r.total)],
        ['Média por mês', r.media_mensal === null ? '—' : leituraMoeda(r.media_mensal)],
        ['Custo por km', r.custo_por_km === null ? '—' : leituraMoeda(r.custo_por_km)]
    ].map(([rotulo, valor]) => `<div><small>${rotulo}</small><strong>${valor}</strong></div>`).join('');

    // Categorias: barra proporcional ao maior gasto do ano + valor e % escritos (legenda do gráfico)
    const maiorCategoria = Math.max(...CATEGORIAS_RELATORIO.map(c => r.categorias[c.chave]));
    const categorias = CATEGORIAS_RELATORIO.map(c => {
        const valor = r.categorias[c.chave];
        const largura = maiorCategoria > 0 ? (valor / maiorCategoria) * 100 : 0;
        return `
            <li class="categoria-linha">
                <span class="categoria-nome"><span class="amostra serie-${c.chave}" aria-hidden="true"></span>${c.nome}</span>
                <span class="categoria-barra" aria-hidden="true"><span class="serie-${c.chave}" style="width:${largura}%"></span></span>
                <span class="categoria-valor">${moeda(valor)} <small>${Math.round((valor / r.total) * 100)}%</small></span>
            </li>`;
    }).join('');

    // Gráfico mensal: colunas empilhadas na mesma escala, com o topo arredondado para um valor redondo
    const topo = topoDoEixo(Math.max(...r.meses.map(m => m.total)));
    const colunas = r.meses.map((m, i) => {
        const partes = CATEGORIAS_RELATORIO.filter(c => m[c.chave] > 0);
        const descricao = `${MESES_CURTOS[i]}: ${moeda(m.total)}` +
            (partes.length ? ' — ' + partes.map(c => `${c.nome} ${moeda(m[c.chave])}`).join(', ') : '');
        // Empilhado de baixo para cima na ordem fixa das categorias
        const segmentos = partes.map(c => `<span class="segmento serie-${c.chave}" style="height:${(m[c.chave] / topo) * 100}%"></span>`).join('');
        return `
            <button type="button" class="coluna" data-mes="${i}" aria-label="${esc(descricao)}">
                <span class="pilha">${segmentos}</span>
                <span class="rotulo-mes" aria-hidden="true">${MESES_CURTOS[i].charAt(0)}</span>
            </button>`;
    }).join('');

    // Tabela com todos os números (para leitores de tela e para quem prefere ver os valores)
    const linhasTabela = r.meses.map((m, i) => `
        <tr><th scope="row">${MESES_CURTOS[i]}</th>${CATEGORIAS_RELATORIO.map(c => `<td>${moeda(m[c.chave])}</td>`).join('')}<td><strong>${moeda(m.total)}</strong></td></tr>`).join('');

    box.innerHTML = `
        <div class="item-card relatorio-destaques">${destaques}</div>
        <div class="item-card col">
            <h4 style="margin-bottom:10px;">Gastos por categoria</h4>
            <ul class="categorias-lista">${categorias}</ul>
        </div>
        <div class="item-card col grafico-card">
            <h4>Gastos por mês</h4>
            <div class="grafico" role="group" aria-label="Gastos por mês em ${esc(ano)}">
                <span class="eixo-topo" aria-hidden="true">${moeda(topo)}</span>
                <div class="colunas">${colunas}</div>
                <div class="dica-grafico" role="status" aria-live="polite" hidden></div>
            </div>
            <details class="tabela-relatorio">
                <summary>Ver tabela mês a mês</summary>
                <div class="tabela-rolagem">
                    <table>
                        <thead><tr><th scope="col">Mês</th>${CATEGORIAS_RELATORIO.map(c => `<th scope="col">${c.nome}</th>`).join('')}<th scope="col">Total</th></tr></thead>
                        <tbody>${linhasTabela}</tbody>
                    </table>
                </div>
            </details>
        </div>`;

    // Dica ao passar o mouse, focar pelo teclado ou tocar numa coluna
    const dica = box.querySelector('.dica-grafico');
    const grafico = box.querySelector('.grafico');
    box.querySelectorAll('.coluna').forEach(coluna => {
        const mostrar = () => {
            const m = r.meses[Number(coluna.dataset.mes)];
            dica.innerHTML = `<strong>${MESES_CURTOS[coluna.dataset.mes]} · ${moeda(m.total)}</strong>` +
                CATEGORIAS_RELATORIO.filter(c => m[c.chave] > 0)
                    .map(c => `<span><span class="amostra serie-${c.chave}" aria-hidden="true"></span>${c.nome} ${moeda(m[c.chave])}</span>`).join('');
            dica.hidden = false;
            const caixa = grafico.getBoundingClientRect();
            const alvo = coluna.getBoundingClientRect();
            const centro = alvo.left - caixa.left + alvo.width / 2;
            dica.style.left = `${Math.min(Math.max(centro, 80), caixa.width - 80)}px`;
        };
        const esconder = () => { dica.hidden = true; };
        coluna.addEventListener('mouseenter', mostrar);
        coluna.addEventListener('focus', mostrar);
        coluna.addEventListener('mouseleave', esconder);
        coluna.addEventListener('blur', esconder);
    });
}

// O download precisa do token no cabeçalho, então não dá para usar um link direto:
// busca o arquivo e entrega ao navegador como download.
export async function baixarExtrato(formato) {
    const botao = document.querySelector(`.botoes-extrato [data-formato="${formato}"]`);
    botao.disabled = true;
    try {
        let res;
        try {
            res = await fetch(`/api/dados/${estado.veiculoAtivoId}/extrato.${formato}`, { headers: { 'Authorization': 'Bearer ' + token } });
        } catch {
            throw new Error('Sem conexão com o servidor. Verifique sua internet e tente de novo.');
        }
        if (res.status === 401 || res.status === 403) { sair(); return; }
        if (!res.ok) throw new Error('Não foi possível gerar o extrato. Tente novamente em instantes.');

        const nome = ((res.headers.get('content-disposition') || '').match(/filename="([^"]+)"/) || [])[1] || `dicar-extrato.${formato}`;
        const url = URL.createObjectURL(await res.blob());
        const link = document.createElement('a');
        link.href = url;
        link.download = nome;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
        mostrarAviso(err.message);
    } finally {
        botao.disabled = false;
    }
}
