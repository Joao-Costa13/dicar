// Funções utilitárias do frontend (public/js/util.js), testadas no Node.
const { test } = require('node:test');
const assert = require('node:assert/strict');

// Fuso do Brasil para reproduzir o bug do B2 (precisa vir antes de criar qualquer Date)
process.env.TZ = 'America/Sao_Paulo';
const { dataLocalISO } = require('../public/js/util.js');

test('B2: às 22h no Brasil a data de hoje continua sendo hoje', () => {
    const noite = new Date(2026, 11, 28, 22, 30); // 28/12/2026 22:30 no horário de Brasília
    assert.equal(noite.toISOString().slice(0, 10), '2026-12-29', 'confirma o bug antigo (UTC já virou o dia)');
    assert.equal(dataLocalISO(noite), '2026-12-28');
});

test('B2: virada de mês e de ano no horário local', () => {
    assert.equal(dataLocalISO(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
    assert.equal(dataLocalISO(new Date(2027, 0, 1, 0, 0)), '2027-01-01');
});

// ==================== B1/S6: escape e links ====================
const fs = require('fs');
const path = require('path');
const { esc, urlSegura } = require('../public/js/util.js');

test('B1: esc neutraliza apóstrofo, aspas e tags', () => {
    assert.equal(esc("Troca d'óleo"), 'Troca d&#39;óleo');
    assert.equal(esc('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    assert.equal(esc(null), '');
    assert.equal(esc(2004), '2004');
});

test('S6: urlSegura só aceita http(s)', () => {
    assert.equal(urlSegura('https://drive.google.com/a?b=1'), 'https://drive.google.com/a?b=1');
    assert.equal(urlSegura('javascript:alert(1)'), null);
    assert.equal(urlSegura(' JavaScript:alert(1)'), null);
    assert.equal(urlSegura('data:text/html,oi'), null);
    assert.equal(urlSegura('não é link'), null);
    assert.equal(urlSegura(null), null);
});

test('B1: app.html não passa objetos em JSON dentro de onclick', () => {
    const html = fs.readFileSync(path.join(__dirname, '../public/app.html'), 'utf8');
    assert.doesNotMatch(html, /onclick='[^']*JSON\.stringify/);
    assert.doesNotMatch(html, /onclick="[^"]*JSON\.stringify/);
});

// ==================== B3: formulários ====================
test('B3: todo formulário do app.html passa por aoEnviar() e não sobra alert()', () => {
    const html = fs.readFileSync(path.join(__dirname, '../public/app.html'), 'utf8');
    // O JS dos formulários fica nos módulos de public/js (A5)
    const pasta = path.join(__dirname, '../public/js');
    const js = fs.readdirSync(pasta).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(pasta, f), 'utf8')).join('\n');
    const forms = [...html.matchAll(/<form id="([a-z-]+)"/g)].map(m => m[1]);
    assert.ok(forms.length >= 8);
    for (const id of forms) assert.ok(js.includes(`aoEnviar('${id}'`), `${id} sem aoEnviar()`);
    assert.doesNotMatch(html + js, /\balert\(/);
});

// ==================== B4: próxima parcela ====================
const { proximaParcela } = require('../public/js/util.js');

test('B4: próxima parcela é o maior número pago + 1, mesmo com buraco no meio', () => {
    assert.equal(proximaParcela([]), 1);
    assert.equal(proximaParcela([{ numero_parcela: 1 }, { numero_parcela: 2 }]), 3);
    // Pagas 1, 2, 4 e 5 (a 3 foi apagada): contar daria 5, que já existe
    assert.equal(proximaParcela([{ numero_parcela: 5 }, { numero_parcela: 4 }, { numero_parcela: 2 }, { numero_parcela: 1 }]), 6);
});

// ==================== Microtexto ====================
const { contarPendencias, nomePrioridade } = require('../public/js/util.js');

test('UX: contagem de pendências no singular e no plural', () => {
    assert.equal(contarPendencias(0), 'Nenhuma pendência');
    assert.equal(contarPendencias(1), '1 pendência');
    assert.equal(contarPendencias(4), '4 pendências');
});

test('UX: prioridade aparece com acento e sem caixa alta', () => {
    assert.equal(nomePrioridade('MEDIA'), 'Média');
    assert.equal(nomePrioridade('ALTA'), 'Alta');
    assert.equal(nomePrioridade('BAIXA'), 'Baixa');
});

// ==================== Fase 4: lembretes e KM ====================
const { formatarKm, textoLembrete, STATUS_LEMBRETE } = require('../public/js/util.js');

test('Fase 4: KM formatado em pt-BR', () => {
    assert.equal(formatarKm(150000), '150.000 km');
});

test('Fase 4: texto do lembrete por km e por mês', () => {
    assert.equal(textoLembrete({ faltam_km: 500, km_proxima: 150500 }), 'Faltam 500 km');
    assert.equal(textoLembrete({ faltam_km: -1200, km_proxima: 149000 }), 'Passou 1.200 km do previsto');
    assert.equal(textoLembrete({ faltam_km: null, km_proxima: 150500 }), 'Aos 150.500 km (atualize o KM do carro)');
    assert.equal(textoLembrete({ faltam_km: null, km_proxima: null, data_proxima: '2027-01', meses_restantes: 1 }), 'Previsto para 01/2027');
    assert.equal(textoLembrete({ faltam_km: null, km_proxima: null, data_proxima: '2026-11', meses_restantes: -1 }), 'Venceu em 11/2026');
    assert.equal(textoLembrete({ faltam_km: 300, km_proxima: 150300, data_proxima: '2026-12', meses_restantes: 0 }), 'Faltam 300 km · Previsto para este mês');
});

test('Fase 4: todo status de lembrete da API tem selo', () => {
    for (const s of ['vencido', 'proximo', 'ok']) assert.ok(STATUS_LEMBRETE[s].texto && STATUS_LEMBRETE[s].classe);
});

// ==================== Fase 4: relatório ====================
const { topoDoEixo } = require('../public/js/util.js');

test('Fase 4: topo do eixo do gráfico é um valor redondo que cobre o maior mês', () => {
    assert.equal(topoDoEixo(1730), 2000);
    assert.equal(topoDoEixo(2100), 2500);
    assert.equal(topoDoEixo(450), 500);
    assert.equal(topoDoEixo(1000), 1000);
    assert.equal(topoDoEixo(0), 0);
});

// ==================== Polimento visual: leituras de painel ====================
const { leitura, leituraMoeda, leituraKm } = require('../public/js/util.js');

test('visual: leitura separa número e unidade, com a unidade antes (R$) ou depois (km)', () => {
    assert.equal(leituraMoeda(1290), '<span class="leitura"><span class="unidade">R$</span>1.290,00</span>');
    assert.equal(leituraMoeda(null), '<span class="leitura"><span class="unidade">R$</span>0,00</span>');
    assert.equal(leituraKm(150000), '<span class="leitura">150.000<span class="unidade">km</span></span>');
    assert.equal(leitura('11,8', 'km/l'), '<span class="leitura">11,8<span class="unidade">km/l</span></span>');
});
