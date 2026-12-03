import { jest } from '@jest/globals';

let rows = [];
let ultimaTabela;
let filtro;
let intervalo;
const query = {
    select: jest.fn(() => query),
    ilike: jest.fn((campo, termo) => { filtro = { campo, termo }; return query; }),
    or: jest.fn((termo) => { filtro = termo; return query; }),
    order: jest.fn(() => query),
    range: jest.fn(async (inicio, fim) => { intervalo = [inicio, fim]; return { data: rows, error: null }; })
};
jest.unstable_mockModule('../src/config/supabaseAdmin.js', () => ({ default: { from: (tabela) => { ultimaTabela = tabela; return query; } } }));
const { buscarOpcoes } = await import('../src/modules/fornecimento/services/consulta-opcoes.service.js');

test('busca pacientes no cadastro e indica próxima página', async () => {
    rows = Array.from({ length: 21 }, (_, i) => ({ id: String(i), nome: `Lucas ${i}` }));
    const resultado = await buscarOpcoes('pacientes', 'Lucas', 2);
    expect(ultimaTabela).toBe('pacientes');
    expect(filtro).toEqual({ campo: 'nome', termo: '%Lucas%' });
    expect(intervalo).toEqual([20, 40]);
    expect(resultado).toMatchObject({ pagina: 2, temProxima: true });
    expect(resultado.opcoes).toHaveLength(20);
});

test('busca fornecedor por nome fantasia ou razão social e escapa caracteres especiais', async () => {
    rows = [{ id: '1', razao_social: 'Empresa', nome_fantasia: 'Farmácia' }];
    const resultado = await buscarOpcoes('fornecedores', 'A,"B', 1);
    expect(ultimaTabela).toBe('fornecedores');
    expect(filtro).toBe('razao_social.ilike."%A,\\"B%",nome_fantasia.ilike."%A,\\"B%"');
    expect(resultado).toEqual({ opcoes: [{ id: '1', label: 'Farmácia' }], pagina: 1, temProxima: false });
});
