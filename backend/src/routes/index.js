import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import authRoutes from './authRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import materialRoutes from './materialRoutes.js';
import examRoutes from './examRoutes.js';
import chatRoutes from './chatRoutes.js';

const router = Router();

// Endpoint info dokumentasi API RPLearn
router.get('/', (req, res) => {
  res.json({
    success: true,
    status: 'success',
    service: 'RPLearn REST API',
    description: 'Backend API Pembelajaran Rekayasa Perangkat Lunak sesuai HTA & Mockup UI',
    modules: {
      health: 'GET /api/health',
      authentication: 'POST /api/auth/register, POST /api/auth/login, GET /api/auth/me, PUT /api/auth/profile, POST /api/auth/logout',
      dashboard: 'GET /api/dashboard',
      learning_materials: 'GET /api/meetings, GET /api/meetings/:meetingNumber, GET /api/submaterials/:id, POST /api/progress, GET /api/progress, GET /api/progress/summary',
      exams: 'GET /api/exams, GET /api/exams/:id, GET /api/exams/:id/questions, POST /api/exams/:id/start, POST /api/exams/:id/submit, PUT /api/attempts/:attemptId/answers/:questionId, GET /api/final-exam, POST /api/final-exam/start, GET /api/results, GET /api/results/:resultId, GET /api/results/export/pdf-data',
      ai_chatbot: 'POST /api/chat/messages, POST /api/chat/conversations, POST /api/chat/conversations/:id/messages, GET /api/chat/conversations, GET /api/chat/conversations/:id, DELETE /api/chat/conversations/:id',
    },
  });
});

// Daftarkan seluruh modul routes
router.use('/', healthRoutes);
router.use('/auth', authRoutes);
router.use('/', dashboardRoutes);
router.use('/', materialRoutes);
router.use('/', examRoutes);
router.use('/', chatRoutes);

export default router;
