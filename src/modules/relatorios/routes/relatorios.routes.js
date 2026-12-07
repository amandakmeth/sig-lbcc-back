import express from 'express';
import { authMiddleware } from '../../auth/middlewares/auth.middleware.js';
import { obterRelatorioPorPeriodo } from '../controllers/relatorios.controller.js';
import { obterRelatorioDeOrdens } from '../controllers/relatorioOrdens.controller.js';

const router = express.Router();

router.use(authMiddleware);

router.get('/periodo', obterRelatorioPorPeriodo);

router.get('/ordens', (req, res, next) => {
    if (!['admin', 'gestor'].includes(req.user?.perfil)) {
        return res.status(403).json({
            mensagem: 'Apenas administrador ou gestor pode acessar o relatório de ordens.'
        });
    }

    next();
}, obterRelatorioDeOrdens);

export default router;