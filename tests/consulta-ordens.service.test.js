import { jest } from '@jest/globals';

const tabelas = {
    ordens_fornecimento: [{ id: 'of', numero: 'OF-1', paciente_id: 'p', fornecedor_id: 'f', cotacao_id: 'c', status: 'enviada', data_envio: '2026-10-01', data_previsao_entrega: '2026-10-02' }],
    ordens_transporte: [], pacientes: [{ id: 'p', nome: 'Ana' }], fornecedores: [{ id: 'f', razao_social: 'Empresa' }], cotacoes: [{ id: 'c', area_id: 'a' }],
    ordem_fornecimento_itens: [{ id: 'i', ordem_fornecimento_id: 'of', quantidade_solicitada: 4, quantidade_entregue: 2 }],
    ordem_transporte_vouchers: [], utilizacoes_voucher_ot: [],
    divergencias_ordens: [{ id: 'd', ordem_fornecimento_id: 'of', impeditiva: true, identificado_em: '2026-10-02', status: 'aberta' }],
    solicitacoes_cancelamento_ordem: []
};
const from = jest.fn((tabela) => {
    let rows = tabelas[tabela];
    const query = {
        select: () => query,
        in: (campo, valores) => { rows = rows.filter((row) => valores.includes(row[campo])); return query; },
        eq: (campo, valor) => { rows = rows.filter((row) => row[campo] === valor); return query; },
        order: () => query,
        range: async (inicio, fim) => ({ data: rows.slice(inicio, fim + 1), error: null })
    };
    return query;
});
jest.unstable_mockModule('../src/config/supabaseAdmin.js', () => ({ default: { from } }));
jest.unstable_mockModule('../src/modules/calendario/services/calendario.service.js', () => ({ listarDatasFeriadosAtivos: async () => ({ data: [], error: null }) }));
const { consultarOrdens } = await import('../src/modules/fornecimento/services/consulta-ordens.service.js');

test('reúne informações e aplica os filtros às ordens', async () => {
    const resultado = await consultarOrdens({ paciente: 'ana', area: 'a', divergencia: 'sim' });
    expect(resultado).toHaveLength(1);
    expect(resultado[0]).toMatchObject({ paciente_nome: 'Ana', fornecedor_nome: 'Empresa', comprovacao: 'parcial', divergencias: [{ id: 'd' }] });
});
