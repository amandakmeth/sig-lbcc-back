import {
    listarNotificacoes,
    marcarNotificacaoComoLida,
    arquivarNotificacao
} from '../services/notificacoes.service.js'


export async function listar(req, res) {
    const {
        data_inicio,
        data_fim,
        tipo,
        situacao = 'todas'
    } = req.query

    const dataValida = (valor) =>
        !valor || (
            /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
            !Number.isNaN(Date.parse(`${valor}T00:00:00.000Z`)) &&
            new Date(`${valor}T00:00:00.000Z`).toISOString().slice(0, 10) === valor
        )

    if (!dataValida(data_inicio) || !dataValida(data_fim)) {
        return res.status(400).json({
            message: 'Informe datas válidas no formato AAAA-MM-DD.'
        })
    }

    if (data_inicio && data_fim && data_inicio > data_fim) {
        return res.status(400).json({
            message: 'A data inicial não pode ser posterior à data final.'
        })
    }

    if (!['todas', 'lida', 'nao_lida'].includes(situacao)) {
        return res.status(400).json({
            message: 'Situação de notificação inválida.'
        })
    }

    const { data, error } = await listarNotificacoes({
        destinatarioId: req.user.id,
        apenasNaoLidas: req.query.apenas_nao_lidas === 'true',
        incluirArquivadas: req.query.incluir_arquivadas === 'true',
        dataInicio: data_inicio || null,
        dataFim: data_fim || null,
        tipo: tipo || null,
        situacao
    })

    if (error) {
        return res.status(500).json({ message: error.message })
    }

    return res.json(data || [])
}


export async function marcarComoLida(req, res) {
    const resultado = await marcarNotificacaoComoLida({
        id: req.params.id,
        destinatarioId: req.user.id
    })

    if (resultado.error) {
        const status = resultado.error.message === 'Notificacao nao encontrada' ? 404 : 500
        return res.status(status).json({ message: resultado.error.message })
    }

    return res.json(resultado.data)
}

export async function arquivar(req, res) {
    const resultado = await arquivarNotificacao({
        id: req.params.id,
        destinatarioId: req.user.id
    })

    if (resultado.error) {
        const status = resultado.error.message === 'Notificacao nao encontrada' ? 404 : 500
        return res.status(status).json({ message: resultado.error.message })
    }

    return res.json(resultado.data)
}
