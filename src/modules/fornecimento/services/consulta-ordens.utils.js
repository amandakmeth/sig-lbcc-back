import { calculateDeadlineStatus, countBusinessDaysInclusive, getBrasiliaDate, isBusinessDay, toDateOnly } from './prazo.utils.js';

const encerrada = (ordem) => ['cancelada', 'finalizada'].includes(ordem.status);
const emPeriodo = (data, inicio, fim) => {
    const dia = toDateOnly(data);
    return Boolean(dia && (!inicio || dia >= inicio) && (!fim || dia <= fim));
};

export function montarPendencias(ordem, { hoje = getBrasiliaDate(), feriados = [] } = {}) {
    const pendencias = [];
    if (!encerrada(ordem) && ordem.tipo === 'OF' && ordem.data_envio && ordem.data_previsao_entrega) {
        const data = toDateOnly(ordem.data_previsao_entrega);
        const status = calculateDeadlineStatus({ deadline: data, today: hoje, holidays: feriados });
        if (status !== 'normal') {
            const dias = data >= hoje
                ? countBusinessDaysInclusive(hoje, data, feriados)
                : -(countBusinessDaysInclusive(data, hoje, feriados) - (isBusinessDay(data, feriados) ? 1 : 0));
            pendencias.push({ tipo: status, data, dias_uteis: dias });
        }
    }
    if (!encerrada(ordem) && ordem.tipo === 'OT' && ordem.voucher_ativo && !ordem.utilizado && ordem.validade_ate && toDateOnly(ordem.validade_ate) < hoje) {
        pendencias.push({ tipo: 'voucher_vencido', data: toDateOnly(ordem.validade_ate) });
    }
    for (const divergencia of ordem.divergencias || []) {
        if (divergencia.impeditiva) pendencias.push({ tipo: 'divergencia_impeditiva', data: toDateOnly(divergencia.identificado_em), id: divergencia.id });
    }
    for (const pedido of ordem.cancelamentos || []) {
        pendencias.push({ tipo: 'cancelamento_pendente', data: toDateOnly(pedido.solicitado_em), id: pedido.id });
    }
    return pendencias;
}

export function filtrarConsulta(ordens, filtros = {}) {
    const contem = (valor, busca) => !busca || String(valor || '').toLocaleLowerCase('pt-BR').includes(busca.trim().toLocaleLowerCase('pt-BR'));
    return ordens.filter((ordem) => {
        if (filtros.tipo && ordem.tipo !== filtros.tipo) return false;
        if (filtros.paciente_id && ordem.paciente_id !== filtros.paciente_id) return false;
        if (filtros.fornecedor_id && ordem.fornecedor_id !== filtros.fornecedor_id) return false;
        if (filtros.cotacao_id && ordem.cotacao_id !== filtros.cotacao_id) return false;
        if (!contem(ordem.paciente_nome, filtros.paciente) || !contem(ordem.fornecedor_nome, filtros.fornecedor) || !contem(ordem.cotacao_id, filtros.cotacao)) return false;
        if (filtros.area && ordem.area_id !== filtros.area) return false;
        if (filtros.status && ordem.status !== filtros.status) return false;
        if (filtros.status_prazo && (ordem.tipo !== 'OF' || ordem.status_prazo !== filtros.status_prazo)) return false;
        if ((filtros.inicio || filtros.fim) && !emPeriodo(ordem.data_emissao, filtros.inicio, filtros.fim)) return false;
        if (filtros.divergencia === 'sim' && !ordem.divergencias.length) return false;
        if (filtros.divergencia === 'nao' && ordem.divergencias.length) return false;
        if (filtros.cancelamento === 'cancelada' && ordem.status !== 'cancelada') return false;
        if (filtros.cancelamento === 'pendente' && !ordem.cancelamentos.length) return false;
        if (filtros.cancelamento === 'sem_pendente' && ordem.cancelamentos.length) return false;
        return true;
    });
}

export function filtrarAtencao(ordens, filtros = {}, contexto = {}) {
    return ordens.map((ordem) => ({
        ...ordem,
        pendencias: montarPendencias(ordem, contexto).filter((pendencia) => {
            if ((filtros.inicio || filtros.fim) && !emPeriodo(pendencia.data, filtros.inicio, filtros.fim)) return false;
            return true;
        })
    })).filter((ordem) => filtros.status_prazo
        ? ordem.pendencias.some((pendencia) => pendencia.tipo === filtros.status_prazo)
        : ordem.pendencias.length > 0);
}
