
import express from 'express';

import {
    gerarOrdens,
    listarOrdens,
    buscarOrdem,
    confirmarRecebimento,
    finalizarOrdem,
    listarGestores,
    atualizarPrazo,
    atualizarStatusPrazo,
    obterLembreteFornecedor,
    reenviarLembreteFornecedor,
    reenviarEmailOrdem,
    reenviarReciboOF,
    baixarPdfOrdem,
    atualizarObservacoes,
    solicitarCancelamento,
    decidirCancelamento,
    listarCancelamentosDiretos
} from '../controller/fornecimento.controller.js';

import { authMiddleware } from '../../auth/middlewares/auth.middleware.js';
import { consultarOrdens } from '../services/consulta-ordens.service.js';
import { buscarOpcoes } from '../services/consulta-opcoes.service.js';
import { toDateOnly } from '../services/prazo.utils.js';

const router = express.Router();

router.use(authMiddleware);

router.get('/consulta/opcoes/:tipo', async (req, res) => {
    if (!['admin', 'gestor', 'operador'].includes(req.user?.perfil)) {
        return res.status(403).json({ erro: 'Sem permissão para consultar ordens.' });
    }
    const { tipo } = req.params;
    const { busca = '', pagina = '1' } = req.query;
    if (!['pacientes', 'fornecedores'].includes(tipo) || typeof busca !== 'string' || busca.length > 100 ||
        typeof pagina !== 'string' || !/^[1-9]\d{0,5}$/.test(pagina)) {
        return res.status(400).json({ erro: 'Parâmetros de busca inválidos.' });
    }
    try {
        return res.json(await buscarOpcoes(tipo, busca, Number(pagina)));
    } catch (error) {
        console.error('Erro ao buscar opções:', error);
        return res.status(500).json({ erro: 'Não foi possível buscar as opções.' });
    }
});

router.get('/consulta/ordens', async (req, res) => {
    if (!['admin', 'gestor', 'operador'].includes(req.user?.perfil)) {
        return res.status(403).json({ erro: 'Sem permissão para consultar ordens.' });
    }
    const { inicio, fim, visao, status_prazo } = req.query;
    if (Object.values(req.query).some((valor) => typeof valor !== 'string') ||
        (inicio && (typeof inicio !== 'string' || toDateOnly(inicio) !== inicio)) ||
        (fim && (typeof fim !== 'string' || toDateOnly(fim) !== fim)) ||
        (inicio && fim && inicio > fim) ||
        (visao && !['consulta', 'atencao'].includes(visao)) ||
        (status_prazo && !['normal', 'proxima_expiracao', 'atrasada'].includes(status_prazo))) {
        return res.status(400).json({ erro: 'Filtros inválidos.' });
    }
    try {
        return res.json(await consultarOrdens(req.query, visao === 'atencao'));
    } catch (error) {
        console.error('Erro ao consultar ordens:', error);
        return res.status(500).json({ erro: 'Não foi possível consultar as ordens.' });
    }
});

/**
 * @swagger
 * tags:
 *   name: Fornecimento
 *   description: Gestão de ordens de fornecimento
 */

// =========================
// GERAR ORDENS DE FORNECIMENTO
// =========================

/**
 * @swagger
 * /fornecimento/cotacoes/{cotacaoId}/gerar:
 *   post:
 *     summary: Gera as ordens de fornecimento de uma cotação
 *     description: Gera uma ordem de fornecimento para cada fornecedor vencedor da cotação, agrupando os itens vencidos pelo mesmo fornecedor. A cotação precisa estar finalizada.
 *     tags: [Fornecimento]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: cotacaoId
 *         required: true
 *         description: ID da cotação finalizada
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       201:
 *         description: Ordens de fornecimento geradas com sucesso
 *       400:
 *         description: Cotação não encontrada, não está finalizada ou não possui vencedores
 *       401:
 *         description: Sem autenticação
 *       500:
 *         description: Erro interno ao gerar ordens de fornecimento
 */
router.post(
    '/cotacoes/:cotacaoId/gerar',
    gerarOrdens
);

// =========================
// LISTAR ORDENS DE FORNECIMENTO
// =========================

/**
 * @swagger
 * /fornecimento:
 *   get:
 *     summary: Lista as ordens de fornecimento
 *     description: Retorna todas as ordens de fornecimento cadastradas, incluindo seus itens e dados do fornecedor.
 *     tags: [Fornecimento]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista de ordens de fornecimento retornada com sucesso
 *       401:
 *         description: Sem autenticação
 *       500:
 *         description: Erro interno ao listar ordens de fornecimento
 */
router.get(
    '/',
    listarOrdens
);

router.get(
    '/gestores-responsaveis',
    listarGestores
);

// =========================
// CONFIRMAR RECEBIMENTO
// =========================

/**
 * @swagger
 * /fornecimento/{id}/confirmar-recebimento:
 *   patch:
 *     summary: Confirma o recebimento da ordem de fornecimento
 *     description: Permite que um gestor ou operador confirme manualmente o recebimento da Ordem de Fornecimento. A ordem deve estar com status enviada e, após a confirmação, passa para em_entrega.
 *     tags: [Fornecimento]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: ID da ordem de fornecimento
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               canal_confirmacao:
 *                 type: string
 *                 enum:
 *                   - telefone
 *                   - whatsapp
 *                   - outro
 *                 description: Canal utilizado para confirmar o recebimento. Campo opcional.
 *                 example: whatsapp
 *     responses:
 *       200:
 *         description: Recebimento confirmado com sucesso
 *       400:
 *         description: Ordem inexistente ou não está com status enviada
 *       401:
 *         description: Sem autenticação
 *       500:
 *         description: Erro interno ao confirmar recebimento
 */
router.patch(
    '/:id/confirmar-recebimento',
    confirmarRecebimento
);

/**
 * @swagger
 * /fornecimento/{id}/observacoes:
 *   patch:
 *     summary: Atualiza as observações de uma ordem de fornecimento
 *     description: Permite que um gestor altere somente as observações da OF, mantendo o histórico da alteração.
 *     tags: [Fornecimento]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [observacoes]
 *             additionalProperties: false
 *             properties:
 *               observacoes:
 *                 type: string
 *                 nullable: true
 *     responses:
 *       200:
 *         description: Observações atualizadas
 *       400:
 *         description: Dados inválidos
 *       403:
 *         description: Usuário sem permissão
 *       404:
 *         description: Ordem não encontrada
 *       500:
 *         description: Erro interno
 */
router.patch(
    '/:id/observacoes',
    atualizarObservacoes
);

router.patch(
    '/:id/finalizar',
    finalizarOrdem
);

router.patch(
    '/:id/prazo',
    atualizarPrazo
);

router.patch(
    '/:id/status-prazo',
    atualizarStatusPrazo
);

router.get(
    '/:id/lembrete-fornecedor',
    obterLembreteFornecedor
);

router.post(
    '/:id/lembrete-fornecedor/reenvio',
    reenviarLembreteFornecedor
);

router.post(
    '/:id/email/reenvio',
    reenviarEmailOrdem
);

router.post(
    '/:id/recibo/reenvio',
    reenviarReciboOF
);

router.get(
    '/:id/pdf',
    baixarPdfOrdem
);

// =========================
// CANCELAMENTOS DIRETOS (RF_F14)
// =========================

router.get('/cancelamentos', listarCancelamentosDiretos);

router.post('/cancelamentos/solicitar', solicitarCancelamento);

router.patch('/cancelamentos/:solicitacaoId/decidir', decidirCancelamento);

// =========================
// BUSCAR ORDEM DE FORNECIMENTO
// =========================

/**
 * @swagger
 * /fornecimento/{id}:
 *   get:
 *     summary: Busca uma ordem de fornecimento
 *     description: Retorna os dados de uma ordem de fornecimento específica, incluindo seus itens e dados do fornecedor.
 *     tags: [Fornecimento]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: ID da ordem de fornecimento
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Ordem de fornecimento encontrada
 *       401:
 *         description: Sem autenticação
 *       404:
 *         description: Ordem de fornecimento não encontrada
 *       500:
 *         description: Erro interno ao buscar ordem de fornecimento
 */
router.get(
    '/:id',
    buscarOrdem
);

export default router;
