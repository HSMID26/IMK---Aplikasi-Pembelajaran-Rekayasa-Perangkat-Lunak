import { Router } from 'express';
import { getDashboardSummary } from '../controllers/dashboardController.js';
import { authenticateToken, requireActiveAccount } from '../middleware/auth.js';

const router = Router();

// GET /api/dashboard - Data agregat progres & aktivitas untuk halaman dashboard (wajib akun aktif)
router.get('/dashboard', authenticateToken, requireActiveAccount, getDashboardSummary);

export default router;
