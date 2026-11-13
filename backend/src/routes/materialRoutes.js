import { Router } from 'express';
import {
  getMeetings,
  getMeetingByNumber,
  getSubmaterialById,
  markProgress,
  getUserProgress,
  getProgressSummary,
} from '../controllers/materialController.js';
import { authenticateToken, optionalAuth } from '../middleware/auth.js';

const router = Router();

// Endpoint publik / semi-publik (mendukung optional auth agar menyertakan status penyelesaian user)
router.get('/meetings', optionalAuth, getMeetings);
router.get('/meetings/:meetingNumber', optionalAuth, getMeetingByNumber);
router.get('/submaterials/:id', optionalAuth, getSubmaterialById);

// Endpoint pelacakan progres belajar mahasiswa (Wajib Login)
router.post('/progress', authenticateToken, markProgress);
router.get('/progress', authenticateToken, getUserProgress);
router.get('/progress/summary', authenticateToken, getProgressSummary);

export default router;
