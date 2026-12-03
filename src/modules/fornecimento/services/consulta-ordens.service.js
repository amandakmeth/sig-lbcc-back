import supabase from '../../../config/supabaseAdmin.js';
import { listarDatasFeriadosAtivos } from '../../calendario/services/calendario.service.js';
import { calculateDeadlineStatus, getBrasiliaDate } from './prazo.utils.js';
import { filtrarAtencao, filtrarConsulta } from './consulta-ordens.utils.js';

async function buscarTodos(tabela, campos, preparar = (query) => query) {
    const resultado = [];
    for (let inicio = 0; ; inicio += 500) {
        const { data, error } = await preparar(supabase.from(tabela).select(campos)).order('id').range(inicio, inicio + 499);
        if (error) throw error;
        resultado.push(...data);
        if (data.length < 500) return resultado;
    }
}

function agruparPor(rows, chave) {
    const grupos = new Map();
    for (const row of rows) {
        const id = row[chave];
        if (!id) continue;
        if (!grupos.has(id)) grupos.set(id, []);
        grupos.get(id).push(row);
    }
    return grupos;
}

export async function consultarOrdens(filtros, atencao = false) {
    const [ofs, ots, pacientes, fornecedores, cotacoes, itens, vouchers, utilizacoes, divergencias, cancelamentos, feriados] = await Promise.all([
        buscarTodos('ordens_fornecimento', 'id,numero,paciente_id,fornecedor_id,cotacao_id,status,data_emissao,data_envio,data_previsao_entrega,status_prazo'),
        buscarTodos('ordens_transporte', 'id,numero,paciente_id,fornecedor_id,cotacao_id,status,data_emissao,validade_ate'),
        buscarTodos('pacientes', 'id,nome'),
        buscarTodos('fornecedores', 'id,razao_social,nome_fantasia'),
        buscarTodos('cotacoes', 'id,area_id,numero,descricao'),
        buscarTodos('ordem_fornecimento_itens', 'id,ordem_fornecimento_id,quantidade_solicitada,quantidade_entregue'),
        buscarTodos('ordem_transporte_vouchers', 'id,ordem_transporte_id,entregue_em,invalidado_em'),
        buscarTodos('utilizacoes_voucher_ot', 'id,ordem_transporte_id,voucher_id'),
        buscarTodos('divergencias_ordens', 'id,ordem_fornecimento_id,ordem_transporte_id,impeditiva,identificado_em', (q) => q.in('status', ['aberta', 'em_tratamento'])),
        buscarTodos('solicitacoes_cancelamento_ordem', 'id,ordem_fornecimento_id,ordem_transporte_id,solicitado_em', (q) => q.eq('status', 'solicitada')),
        listarDatasFeriadosAtivos()
    ]);
    if (feriados.error) throw feriados.error;
    const hoje = getBrasiliaDate();
    const nomes = new Map(pacientes.map((p) => [p.id, p.nome]));
    const empresas = new Map(fornecedores.map((f) => [f.id, f.nome_fantasia || f.razao_social]));
    const areas = new Map(cotacoes.map((c) => [c.id, c.area_id]));
    const cotacoesPorId = new Map(cotacoes.map((c) => [c.id, c]));
    const itensPorOrdem = agruparPor(itens, 'ordem_fornecimento_id');
    const vouchersPorOrdem = agruparPor(vouchers.filter((v) => !v.invalidado_em), 'ordem_transporte_id');
    const ordensUtilizadas = new Set(utilizacoes.map((u) => u.ordem_transporte_id));
    const divergenciasOF = agruparPor(divergencias, 'ordem_fornecimento_id');
    const divergenciasOT = agruparPor(divergencias, 'ordem_transporte_id');
    const cancelamentosOF = agruparPor(cancelamentos, 'ordem_fornecimento_id');
    const cancelamentosOT = agruparPor(cancelamentos, 'ordem_transporte_id');
    const ordens = [...ofs.map((o) => ({ ...o, tipo: 'OF' })), ...ots.map((o) => ({ ...o, tipo: 'OT' }))].map((ordem) => {
        const itensOrdem = itensPorOrdem.get(ordem.id) || [];
        const ativos = vouchersPorOrdem.get(ordem.id) || [];
        const utilizado = ordensUtilizadas.has(ordem.id);
        const integral = itensOrdem.length > 0 && itensOrdem.every((i) => Number(i.quantidade_entregue || 0) + 0.0005 >= Number(i.quantidade_solicitada || 0));
        const parcial = itensOrdem.some((i) => Number(i.quantidade_entregue || 0) > 0);
        return {
            ...ordem, paciente_nome: nomes.get(ordem.paciente_id) || null,
            fornecedor_nome: empresas.get(ordem.fornecedor_id) || null, area_id: areas.get(ordem.cotacao_id) || null,
            cotacao_numero: cotacoesPorId.get(ordem.cotacao_id)?.numero || null,
            cotacao_descricao: cotacoesPorId.get(ordem.cotacao_id)?.descricao || null,
            status_prazo: ordem.tipo !== 'OF' ? null : (!ordem.data_envio || ['cancelada', 'finalizada'].includes(ordem.status))
                ? ordem.status_prazo : calculateDeadlineStatus({ deadline: ordem.data_previsao_entrega, today: hoje, holidays: feriados.data }),
            comprovacao: ordem.tipo === 'OF' ? (integral ? 'comprovada' : parcial ? 'parcial' : 'nao_comprovada') : (utilizado ? 'comprovada' : 'nao_comprovada'),
            voucher_ativo: ativos.length > 0, entregue: ativos.some((v) => v.entregue_em), utilizado,
            divergencias: (ordem.tipo === 'OF' ? divergenciasOF : divergenciasOT).get(ordem.id) || [],
            cancelamentos: (ordem.tipo === 'OF' ? cancelamentosOF : cancelamentosOT).get(ordem.id) || []
        };
    });
    return atencao ? filtrarAtencao(ordens, filtros, { hoje, feriados: feriados.data }) : filtrarConsulta(ordens, filtros);
}
