import { filtrarAtencao, filtrarConsulta } from '../src/modules/fornecimento/services/consulta-ordens.utils.js';

const ordem = { id: 'of', tipo: 'OF', status: 'emitida', data_emissao: '2026-10-01', data_envio: '2026-10-01', data_previsao_entrega: '2026-10-02', status_prazo: 'atrasada', paciente_nome: 'Ana', fornecedor_nome: 'Empresa', cotacao_id: 'cotacao', area_id: 'area', divergencias: [{ id: 'd', impeditiva: true, identificado_em: '2026-10-05' }], cancelamentos: [{ id: 'c', solicitado_em: '2026-10-06' }] };

test('consulta combina filtros e não aplica prazo de OF à OT', () => {
    const ot = { ...ordem, id: 'ot', tipo: 'OT' };
    expect(filtrarConsulta([ordem, ot], { paciente: 'ana', area: 'area', status_prazo: 'atrasada' })).toEqual([ordem]);
    expect(filtrarConsulta([ordem], { divergencia: 'nao' })).toEqual([]);
});

test('seleciona registros pelo identificador mesmo quando os nomes são iguais', () => {
    const primeira = { ...ordem, paciente_id: 'p1', fornecedor_id: 'f1', cotacao_id: 'c1' };
    const segunda = { ...primeira, id: 'outra', paciente_id: 'p2', fornecedor_id: 'f2', cotacao_id: 'c2' };
    expect(filtrarConsulta([primeira, segunda], { paciente_id: 'p1' })).toEqual([primeira]);
    expect(filtrarConsulta([primeira, segunda], { fornecedor_id: 'f2', cotacao_id: 'c2' })).toEqual([segunda]);
    expect(filtrarConsulta([primeira, segunda], { cotacao_id: 'c' })).toEqual([]);
});

test('filtra ordens pelo status do prazo e preserva outras pendências correspondentes ao período', () => {
    const atrasada = { ...ordem, divergencias: [{ ...ordem.divergencias[0], identificado_em: '2026-10-02' }] };
    const proxima = { ...ordem, id: 'proxima', data_previsao_entrega: '2026-10-06', divergencias: [], cancelamentos: [] };
    const ot = { ...ordem, id: 'ot', tipo: 'OT', voucher_ativo: true, utilizado: false, validade_ate: '2026-10-02' };
    const contexto = { hoje: '2026-10-05' };
    const filtros = { status_prazo: 'atrasada', inicio: '2026-10-02', fim: '2026-10-06' };
    const resultado = filtrarAtencao([atrasada, proxima, ot], filtros, contexto);
    expect(resultado.map((item) => item.id)).toEqual(['of']);
    expect(resultado[0].pendencias.map((p) => p.tipo)).toEqual(['atrasada', 'divergencia_impeditiva', 'cancelamento_pendente']);
    expect(filtrarAtencao([atrasada, proxima, ot], { ...filtros, status_prazo: 'proxima_expiracao' }, contexto).map((item) => item.id)).toEqual(['proxima']);
    expect(filtrarAtencao([atrasada], { ...filtros, inicio: '2026-10-05' }, contexto)).toEqual([]);
});

test('distingue voucher vencido de atraso de fornecimento', () => {
    const ot = { ...ordem, tipo: 'OT', voucher_ativo: true, utilizado: false, validade_ate: '2026-10-02', divergencias: [], cancelamentos: [] };
    const resultados = filtrarAtencao([ordem, ot], {}, { hoje: '2026-10-05' });
    expect(resultados[0].pendencias[0]).toMatchObject({ tipo: 'atrasada', dias_uteis: -1 });
    expect(resultados[1].pendencias[0].tipo).toBe('voucher_vencido');
    expect(filtrarAtencao([{ ...ot, utilizado: true }], {}, { hoje: '2026-10-05' })).toEqual([]);
});
