// Entrada do app.html (<script type="module" src="/js/app.js">).
// Liga cada data-acao / data-ao-mudar do HTML à sua função e inicia o app.
import { sair } from './nucleo.js';
import { prepararModais, fecharModais, fecharAviso } from './modais.js';
import { registrarAcoes } from './acoes.js';
import { registrarServiceWorker } from './pwa.js';
import { iniciar, abrirModalVeiculo, editarVeiculoAtual, deletarVeiculoAtual, trocarVeiculo, mudarAba } from './veiculos.js';
import { abrirModalPendencia, deletarPendencia, abrirConcluir } from './pendencias.js';
import { abrirModalManutencao, deletarManutencao } from './manutencoes.js';
import {
    carregarCustos, abrirModalParcela, deletarParcela, abrirModalFixo, abrirModalPagarFixo,
    desfazerPagamentoFixo, deletarFixo, abrirModalAbastecimento, deletarAbastecimento
} from './custos.js';
import { registrarDoLembrete, abrirModalKm } from './painel.js';
import { carregarRelatorio, baixarExtrato } from './relatorio.js';

// O id (quando existe) vem do data-id do botão; sem ele, o modal abre para um registro novo
const id = (el) => el.dataset.id ?? null;

registrarAcoes({
    acoes: {
        // Navegação e conta
        mudarAba: (el) => mudarAba(el.dataset.aba),
        sair: () => sair(),
        fecharModais: () => fecharModais(),
        fecharAviso: () => fecharAviso(),
        // Veículo e hodômetro
        abrirModalVeiculo: () => abrirModalVeiculo(),
        editarVeiculoAtual: () => editarVeiculoAtual(),
        deletarVeiculoAtual: () => deletarVeiculoAtual(),
        abrirModalKm: () => abrirModalKm(),
        // Pendências
        abrirModalPendencia: (el) => abrirModalPendencia(id(el)),
        deletarPendencia: (el) => deletarPendencia(id(el)),
        abrirConcluir: (el) => abrirConcluir(id(el)),
        // Manutenções e lembretes
        abrirModalManutencao: (el) => abrirModalManutencao(id(el)),
        deletarManutencao: (el) => deletarManutencao(id(el)),
        registrarDoLembrete: (el) => registrarDoLembrete(Number(el.dataset.indice)),
        // Custos
        abrirModalParcela: () => abrirModalParcela(),
        deletarParcela: (el) => deletarParcela(id(el)),
        abrirModalFixo: (el) => abrirModalFixo(id(el)),
        abrirModalPagarFixo: (el) => abrirModalPagarFixo(id(el)),
        desfazerPagamentoFixo: (el) => desfazerPagamentoFixo(id(el)),
        deletarFixo: (el) => deletarFixo(id(el)),
        abrirModalAbastecimento: (el) => abrirModalAbastecimento(id(el)),
        deletarAbastecimento: (el) => deletarAbastecimento(id(el)),
        // Relatório
        baixarExtrato: (el) => baixarExtrato(el.dataset.formato)
    },
    aoMudar: {
        trocarVeiculo: (el) => trocarVeiculo(el.value),
        carregarCustos: () => carregarCustos(),
        carregarRelatorio: () => carregarRelatorio()
    }
});

prepararModais();
registrarServiceWorker();
iniciar();
