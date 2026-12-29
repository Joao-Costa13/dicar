// Lembretes de manutenção a partir dos campos "próxima troca" (km_proxima / data_proxima).
//
// Para cada tipo de serviço (mesmo título, sem diferenciar maiúsculas e acentos) vale só
// o registro mais recente: registrar uma troca de óleo nova substitui o lembrete da anterior.
//   vencido: passou do km ou do mês previsto
//   proximo: faltam até 1.000 km, ou o mês previsto é este ou o próximo
//   ok:      ainda longe

const LIMITE_KM = 1000;
const LIMITE_MESES = 1;
const ORDEM_STATUS = { vencido: 0, proximo: 1, ok: 2 };

// O mysql2 devolve colunas DATE como Date; nos testes elas chegam como texto
const dataISO = (v) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);

const chaveDoServico = (titulo) => String(titulo).trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');

// Data de hoje no Brasil (o servidor da Vercel roda em UTC)
function hojeNoBrasil() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function calcularLembretes(manutencoes, kmAtual, hoje = hojeNoBrasil()) {
    const [anoHoje, mesHoje] = hoje.split('-').map(Number);

    const maisRecentes = new Map();
    for (const m of manutencoes) {
        const chave = chaveDoServico(m.titulo);
        const data = dataISO(m.data_servico);
        const atual = maisRecentes.get(chave);
        if (!atual || data > atual.data || (data === atual.data && m.id > atual.m.id)) {
            maisRecentes.set(chave, { m, data });
        }
    }

    const lembretes = [];
    for (const { m } of maisRecentes.values()) {
        const temKm = m.km_proxima !== null && m.km_proxima !== undefined;
        if (!temKm && !m.data_proxima) continue;

        const faltamKm = temKm && kmAtual !== null && kmAtual !== undefined ? Number(m.km_proxima) - Number(kmAtual) : null;
        let mesesRestantes = null;
        if (m.data_proxima) {
            const [ano, mes] = m.data_proxima.split('-').map(Number);
            mesesRestantes = (ano * 12 + mes) - (anoHoje * 12 + mesHoje);
        }

        const vencido = (faltamKm !== null && faltamKm <= 0) || (mesesRestantes !== null && mesesRestantes < 0);
        const proximo = (faltamKm !== null && faltamKm <= LIMITE_KM) || (mesesRestantes !== null && mesesRestantes <= LIMITE_MESES);

        lembretes.push({
            manutencao_id: m.id,
            titulo: m.titulo,
            km_proxima: temKm ? Number(m.km_proxima) : null,
            data_proxima: m.data_proxima || null,
            faltam_km: faltamKm,
            meses_restantes: mesesRestantes,
            status: vencido ? 'vencido' : proximo ? 'proximo' : 'ok'
        });
    }

    // Mais urgente primeiro: status e, dentro dele, o que vence antes (1 mês ≈ 1.000 km)
    const urgencia = (l) => Math.min(
        l.faltam_km === null ? Infinity : l.faltam_km / LIMITE_KM,
        l.meses_restantes === null ? Infinity : l.meses_restantes
    );
    return lembretes.sort((a, b) => ORDEM_STATUS[a.status] - ORDEM_STATUS[b.status] || urgencia(a) - urgencia(b));
}

module.exports = { calcularLembretes, hojeNoBrasil };
