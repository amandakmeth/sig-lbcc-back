import { gerarRelatorioDeOrdens } from '../services/relatorio-ordens.service.js';

export const obterRelatorioDeOrdens = async (req, res) => {
    try {
        const {
            data_inicio,
            data_fim,
            fornecedor_id,
            area_id,
            status
        } = req.query;

        const relatorio = await gerarRelatorioDeOrdens({
            dataInicio: data_inicio,
            dataFim: data_fim,
            fornecedorId: fornecedor_id,
            areaId: area_id,
            status
        });

        return res.status(200).json(relatorio);
    } catch (error) {
        console.error('Erro ao gerar relatório de ordens:', error);

        const errosValidacao = [
            'Informe um período válido para gerar o relatório.',
            'A data inicial não pode ser maior que a data final.',
            'Fornecedor inválido.',
            'Área inválida.',
            'Status inválido.'
        ];

        const statusCode = errosValidacao.includes(error.message) ? 400 : 500;

        return res.status(statusCode).json({
            mensagem: statusCode === 400
                ? error.message
                : 'Erro ao gerar relatório de ordens.'
        });
    }
};
