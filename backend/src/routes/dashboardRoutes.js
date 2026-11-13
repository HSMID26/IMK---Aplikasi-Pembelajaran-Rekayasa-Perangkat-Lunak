import { Router } from 'express';
import { getDashboardSummary } from '../controllers/dashboardController.js';
import { authenticateToken } from '../middleware/auth.js';

const router = Router();

// GET /api/dashboard - Data agregat progres & aktivitas untuk halaman dashboard
router.get('/dashboard', authenticateToken, getDashboardSummary);

export default router;
