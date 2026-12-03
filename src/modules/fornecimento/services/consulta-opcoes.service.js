import supabase from '../../../config/supabaseAdmin.js';

export const TAMANHO_PAGINA_OPCOES = 20;

export async function buscarOpcoes(tipo, busca = '', pagina = 1) {
    const paciente = tipo === 'pacientes';
    const campo = paciente ? 'nome' : 'razao_social';
    const tabela = paciente ? 'pacientes' : 'fornecedores';
    const colunas = paciente ? 'id,nome' : 'id,razao_social,nome_fantasia';
    let query = supabase.from(tabela).select(colunas);
    const termo = busca.trim();
    if (termo) {
        if (paciente) {
            query = query.ilike('nome', `%${termo}%`);
        } else {
            const valor = `%${termo}%`.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
            query = query.or(`razao_social.ilike."${valor}",nome_fantasia.ilike."${valor}"`);
        }
    }
    const inicio = (pagina - 1) * TAMANHO_PAGINA_OPCOES;
    const { data, error } = await query.order(campo).order('id').range(inicio, inicio + TAMANHO_PAGINA_OPCOES);
    if (error) throw error;
    const temProxima = data.length > TAMANHO_PAGINA_OPCOES;
    return {
        opcoes: data.slice(0, TAMANHO_PAGINA_OPCOES).map((item) => ({
            id: item.id,
            label: paciente ? item.nome : (item.nome_fantasia || item.razao_social)
        })),
        pagina,
        temProxima
    };
}
