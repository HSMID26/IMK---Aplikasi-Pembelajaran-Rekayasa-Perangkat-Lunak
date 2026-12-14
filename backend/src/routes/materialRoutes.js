import { Router } from 'express';
import {
  getMeetings,
  getMeetingByNumber,
  getSubmaterialById,
  markProgress,
  getUserProgress,
  getProgressSummary,
} from '../controllers/materialController.js';
import {
  startLearningSession,
  endLearningSession,
  getLearningTimeSummary,
} from '../controllers/learningSessionController.js';
import {
  authenticateToken,
  optionalAuth,
  requireActiveAccount,
  requireRole,
} from '../middleware/auth.js';

const router = Router();

// Endpoint materi bacaan (dapat diakses oleh Pelajar maupun Mentor aktif)
router.get('/meetings', optionalAuth, getMeetings);
router.get('/meetings/:meetingNumber', optionalAuth, getMeetingByNumber);
router.get('/submaterials/:id', optionalAuth, getSubmaterialById);

// Endpoint pelacakan progres belajar (Hanya Pelajar aktif)
router.post('/progress', authenticateToken, requireActiveAccount, requireRole('student'), markProgress);
router.get('/progress', authenticateToken, requireActiveAccount, requireRole('student'), getUserProgress);
router.get('/progress/summary', authenticateToken, requireActiveAccount, requireRole('student'), getProgressSummary);

// Endpoint pencatatan waktu belajar aktual (Hanya Pelajar aktif)
router.post('/learning-sessions/start', authenticateToken, requireActiveAccount, requireRole('student'), startLearningSession);
router.post('/learning-sessions/:sessionId/end', authenticateToken, requireActiveAccount, requireRole('student'), endLearningSession);
router.get('/learning-sessions/summary', authenticateToken, requireActiveAccount, requireRole('student'), getLearningTimeSummary);

export default router;
