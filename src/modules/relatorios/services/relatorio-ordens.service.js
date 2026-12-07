
import supabaseAdmin from '../../../config/supabaseAdmin.js';

const inicioDoDia = (data) => `${data}T00:00:00.000Z`;

const inicioDoDiaSeguinte = (data) => {
    const [ano, mes, dia] = data.split('-').map(Number);

    const proximoDia = new Date(
        Date.UTC(ano, mes - 1, dia + 1)
    );

    return `${proximoDia.toISOString().slice(0, 10)}T00:00:00.000Z`;
};

async function buscarTodos(tabela, campos, preparar = (query) => query) {
    const resultado = [];

    for (let inicio = 0; ; inicio += 500) {
        const { data, error } = await preparar(
            supabaseAdmin.from(tabela).select(campos)
        )
            .order('id')
            .range(inicio, inicio + 499);

        if (error) throw error;

        resultado.push(...(data || []));

        if (!data || data.length < 500) return resultado;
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

function validarFiltros({ dataInicio, dataFim, fornecedorId, areaId, status }) {
    const dataValida = (data) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) return false;

        const [ano, mes, dia] = data.split('-').map(Number);
        const dataConvertida = new Date(Date.UTC(ano, mes - 1, dia));

        return dataConvertida.getUTCFullYear() === ano
            && dataConvertida.getUTCMonth() === mes - 1
            && dataConvertida.getUTCDate() === dia;
    };

    if (!dataValida(dataInicio) || !dataValida(dataFim)) {
        throw new Error('Informe um período válido para gerar o relatório.');
    }

    if (dataInicio > dataFim) {
        throw new Error('A data inicial não pode ser maior que a data final.');
    }
        if (fornecedorId && !/^[0-9a-f-]{36}$/i.test(String(fornecedorId))) {
        throw new Error('Fornecedor inválido.');
    }

    if (areaId && !/^[0-9a-f-]{36}$/i.test(String(areaId))) {
        throw new Error('Área inválida.');
    }

    if (status && typeof status !== 'string') {
        throw new Error('Status inválido.');
    }
}

export async function gerarRelatorioDeOrdens(filtros) {
    validarFiltros(filtros);

    const {
        dataInicio,
        dataFim,
        fornecedorId,
        areaId,
        status
} = filtros;

    
    const inicio = inicioDoDia(dataInicio);
    const limiteFim = inicioDoDiaSeguinte(dataFim);
        let cotacoesDaArea = null;

    if (areaId) {
        cotacoesDaArea = await buscarTodos(
            'cotacoes',
            'id',
            (query) => query.eq('area_id', areaId)
        );
    }

    const idsCotacoesDaArea = cotacoesDaArea?.map((cotacao) => cotacao.id);
    const aplicarFiltros = (query) => {
        if (fornecedorId) {
            query = query.eq('fornecedor_id', fornecedorId);
        }

        if (status) {
            query = query.eq('status', status);
        }

        if (areaId) {
            query = query.in('cotacao_id', idsCotacoesDaArea || []);
        }

        return query;
    };

    const [resultadoOF, resultadoOT] = await Promise.all([
        aplicarFiltros(
            supabaseAdmin
                .from('ordens_fornecimento')
                .select(`
                    *,
                    pacientes:paciente_id (id, nome),
                    fornecedores:fornecedor_id (
                        id,
                        razao_social,
                        nome_fantasia
                    ),
                    cotacao_propostas:proposta_id (
                        id,
                        cotacao_proposta_itens (
                            id,
                            valor_total,
                            selecionada
                        )
                    )
                `)
                .gte('data_emissao', inicio)
                .lt('data_emissao', limiteFim)
        ).order('data_emissao', { ascending: false }),

        aplicarFiltros(
            supabaseAdmin
                .from('ordens_transporte')
                .select(`
                    *,
                    pacientes:paciente_id (id, nome)
                `)
                .gte('data_emissao', inicio)
                .lt('data_emissao', limiteFim)
        ).order('data_emissao', { ascending: false })
    ]);

    if (resultadoOF.error) throw resultadoOF.error;
    if (resultadoOT.error) throw resultadoOT.error;

    const ordensOF = resultadoOF.data || [];
    const ordensOT = resultadoOT.data || [];
        let comprovacoesOF = [];

    const idsOF = ordensOF.map((ordem) => ordem.id);

    if (idsOF.length) {
        const { data, error } = await supabaseAdmin
            .from('comprovacoes_of')
            .select('*')
            .in('ordem_fornecimento_id', idsOF)
            .order('created_at', { ascending: false });

        if (error) throw error;

        const comprovacoes = data || [];
        const idsComprovacoes = comprovacoes.map((item) => item.id);

    let itens = [];
    let evidencias = [];

        if (idsComprovacoes.length) {
            const [resultadoItens, resultadoEvidencias] = await Promise.all([
                supabaseAdmin
                    .from('comprovacoes_of_itens')
                    .select('*')
                    .in('comprovacao_id', idsComprovacoes),

                supabaseAdmin
                    .from('ordem_evidencias')
                    .select('*')
                    .in('comprovacao_of_id', idsComprovacoes)
            ]);

            if (resultadoItens.error) throw resultadoItens.error;
            if (resultadoEvidencias.error) throw resultadoEvidencias.error;

            itens = resultadoItens.data || [];
            evidencias = resultadoEvidencias.data || [];
        }

        const itensPorComprovacao = agruparPor(itens, 'comprovacao_id');
        const evidenciasPorComprovacao = agruparPor(evidencias, 'comprovacao_of_id');

        comprovacoesOF = comprovacoes.map((comprovacao) => ({
            ...comprovacao,
            itens: itensPorComprovacao.get(comprovacao.id) || [],
            evidencias: evidenciasPorComprovacao.get(comprovacao.id) || []
        }));
    }

    let utilizacoesOT = [];

    const idsOT = ordensOT.map((ordem) => ordem.id);

    if (idsOT.length) {
        const [resultadoUtilizacoes, resultadoVouchers] = await Promise.all([
            supabaseAdmin
                .from('utilizacoes_voucher_ot')
                .select('*')
                .in('ordem_transporte_id', idsOT)
                .order('data_utilizacao', { ascending: false }),

            supabaseAdmin
                .from('ordem_transporte_vouchers')
                .select('id, ordem_transporte_id, numero_via, tipo_via, codigo, invalidado_em')
                .in('ordem_transporte_id', idsOT)
        ]);

        if (resultadoUtilizacoes.error) throw resultadoUtilizacoes.error;
        if (resultadoVouchers.error) throw resultadoVouchers.error;

        const utilizacoes = resultadoUtilizacoes.data || [];
        const vouchers = resultadoVouchers.data || [];

        const idsUtilizacoes = utilizacoes.map((item) => item.id);

    let evidencias = [];

        if (idsUtilizacoes.length) {
            const { data, error } = await supabaseAdmin
                .from('ordem_evidencias')
                .select('id, utilizacao_ot_id, nome_arquivo, content_type, tamanho_bytes, created_at')
                .in('utilizacao_ot_id', idsUtilizacoes);

            if (error) throw error;

            evidencias = data || [];
        }

        const vouchersPorId = new Map(
            vouchers.map((voucher) => [voucher.id, voucher])
        );

        const evidenciasPorUtilizacao = agruparPor(
            evidencias,
            'utilizacao_ot_id'
        );

        utilizacoesOT = utilizacoes.map((utilizacao) => ({
            ...utilizacao,
            voucher: vouchersPorId.get(utilizacao.voucher_id) || null,
            evidencias: evidenciasPorUtilizacao.get(utilizacao.id) || []
        }));
    }

    let divergencias = [];

    const [divergenciasOF, divergenciasOT] = await Promise.all([
        idsOF.length
            ? buscarTodos(
                'divergencias_ordens',
                '*',
                (query) => query.in('ordem_fornecimento_id', idsOF)
            )
            : [],

        idsOT.length
            ? buscarTodos(
                'divergencias_ordens',
                '*',
                (query) => query.in('ordem_transporte_id', idsOT)
            )
            : []
    ]);

    divergencias = [
        ...new Map(
            [...divergenciasOF, ...divergenciasOT].map((item) => [item.id, item])
        ).values()
    ];

        const idsDivergencias = divergencias.map((item) => item.id);

    let eventosDivergencias = [];
    let providenciasDivergencias = [];
    let evidenciasDivergencias = [];

    if (idsDivergencias.length) {
        const [
            resultadoEventos,
            resultadoProvidencias,
            resultadoEvidencias
        ] = await Promise.all([
            supabaseAdmin
                .from('divergencia_eventos')
                .select('*')
                .in('divergencia_id', idsDivergencias)
                .order('created_at', { ascending: false }),

            supabaseAdmin
                .from('divergencia_providencias')
                .select('*')
                .in('divergencia_id', idsDivergencias)
                .order('data_providencia', { ascending: false }),

            supabaseAdmin
                .from('ordem_evidencias')
                .select('id, divergencia_id, providencia_id, nome_arquivo, content_type, tamanho_bytes, enviado_por, created_at')
                .in('divergencia_id', idsDivergencias)
        ]);

        if (resultadoEventos.error) throw resultadoEventos.error;
        if (resultadoProvidencias.error) throw resultadoProvidencias.error;
        if (resultadoEvidencias.error) throw resultadoEvidencias.error;

        eventosDivergencias = resultadoEventos.data || [];
        providenciasDivergencias = resultadoProvidencias.data || [];
        evidenciasDivergencias = resultadoEvidencias.data || [];

        const idsProvidencias = providenciasDivergencias.map((item) => item.id);

        if (idsProvidencias.length) {
            const { data, error } = await supabaseAdmin
                .from('ordem_evidencias')
                .select('id, divergencia_id, providencia_id, nome_arquivo, content_type, tamanho_bytes, enviado_por, created_at')
                .in('providencia_id', idsProvidencias);

            if (error) throw error;

            evidenciasDivergencias.push(...(data || []));
        }
    }

    let cancelamentos = [];

    const [cancelamentosOF, cancelamentosOT] = await Promise.all([
        idsOF.length
            ? buscarTodos(
                'solicitacoes_cancelamento_ordem',
                '*',
                (query) => query.in('ordem_fornecimento_id', idsOF)
            )
            : [],

        idsOT.length
            ? buscarTodos(
                'solicitacoes_cancelamento_ordem',
                '*',
                (query) => query.in('ordem_transporte_id', idsOT)
            )
            : []
    ]);

    cancelamentos = [...cancelamentosOF, ...cancelamentosOT];

        const eventosPorDivergencia = agruparPor(
        eventosDivergencias,
        'divergencia_id'
    );

    const providenciasPorDivergencia = agruparPor(
        providenciasDivergencias,
        'divergencia_id'
    );

    const evidenciasPorDivergencia = agruparPor(
        evidenciasDivergencias,
        'divergencia_id'
    );

    const evidenciasPorProvidencia = agruparPor(
        evidenciasDivergencias.filter((item) => item.providencia_id),
        'providencia_id'
    );

    const cancelamentosPorDivergencia = agruparPor(
        cancelamentos,
        'divergencia_id'
    );

    const divergenciasComHistorico = divergencias.map((divergencia) => ({
        ...divergencia,
        eventos: eventosPorDivergencia.get(divergencia.id) || [],
        providencias: (providenciasPorDivergencia.get(divergencia.id) || []).map((item) => ({
            ...item,
            evidencias: evidenciasPorProvidencia.get(item.id) || []
        })),
        evidencias: (evidenciasPorDivergencia.get(divergencia.id) || [])
            .filter((item) => !item.providencia_id),
        cancelamentos: cancelamentosPorDivergencia.get(divergencia.id) || []
    }));

    const divergenciasPorOF = agruparPor(
        divergenciasComHistorico,
        'ordem_fornecimento_id'
    );

    const divergenciasPorOT = agruparPor(
        divergenciasComHistorico,
        'ordem_transporte_id'
    );

    const cancelamentosPorOF = agruparPor(
        cancelamentos.filter((item) => item.ordem_fornecimento_id),
        'ordem_fornecimento_id'
    );

    const cancelamentosPorOT = agruparPor(
        cancelamentos.filter((item) => item.ordem_transporte_id),
        'ordem_transporte_id'
    );

    return {
        periodo: {
            data_inicio: dataInicio,
            data_fim: dataFim
        },
        resumo: {
            total_of: ordensOF.length,
            total_ot: ordensOT.length,
            total_ordens: ordensOF.length + ordensOT.length
        },
        ordens_fornecimento: ordensOF.map((ordem) => ({
        ...ordem,
            comprovacoes: comprovacoesOF.filter(
                (comprovacao) => comprovacao.ordem_fornecimento_id === ordem.id
            ),
            divergencias: divergenciasPorOF.get(ordem.id) || [],
            cancelamentos: cancelamentosPorOF.get(ordem.id) || []
        })),
        ordens_transporte: ordensOT.map((ordem) => ({
            ...ordem,
            utilizacoes: utilizacoesOT.filter(
                (utilizacao) => utilizacao.ordem_transporte_id === ordem.id
            ),
            divergencias: divergenciasPorOT.get(ordem.id) || [],
            cancelamentos: cancelamentosPorOT.get(ordem.id) || []
        }))
        }
};
