import { Router } from 'express';
import {
  getExams,
  getExamById,
  getExamQuestions,
  startExam,
  submitExam,
  saveDraftAnswer,
  getFinalExam,
  startFinalExam,
  getMyExamHistory,
  getAttemptDetails,
  getGradeReportPDFData,
} from '../controllers/examController.js';
import {
  authenticateToken,
  optionalAuth,
  requireActiveAccount,
  requireRole,
} from '../middleware/auth.js';

const router = Router();

// 1. Endpoint Metadata Ujian (Publik / Semi-publik, mendukung optionalAuth untuk status per user)
router.get('/exams', optionalAuth, getExams);
router.get('/exams/:id', getExamById);
router.get('/final-exam', optionalAuth, getFinalExam);

// 2. Endpoint Pengerjaan Ujian (Hanya Pelajar aktif)
router.get('/exams/:id/questions', authenticateToken, requireActiveAccount, requireRole('student'), getExamQuestions);
router.post('/exams/:id/start', authenticateToken, requireActiveAccount, requireRole('student'), startExam);
router.post('/exams/:id/submit', authenticateToken, requireActiveAccount, requireRole('student'), submitExam);

// Shortcut Final Exam (Hanya Pelajar aktif)
router.post('/final-exam/start', authenticateToken, requireActiveAccount, requireRole('student'), startFinalExam);

// Simpan pilihan jawaban sementara saat beralih soal (Prev/Next)
router.put('/attempts/:attemptId/answers/:questionId', authenticateToken, requireActiveAccount, requireRole('student'), saveDraftAnswer);
router.post('/attempts/:attemptId/submit', authenticateToken, requireActiveAccount, requireRole('student'), submitExam);

// 3. Endpoint Riwayat & Hasil Ujian (Hanya Pelajar aktif untuk data sendiri)
router.get('/exams/history/my', authenticateToken, requireActiveAccount, requireRole('student'), getMyExamHistory);
router.get('/exams/attempts/:attemptId', authenticateToken, requireActiveAccount, requireRole('student'), getAttemptDetails);

// Alias Hasil & Rekap Nilai
router.get('/results', authenticateToken, requireActiveAccount, requireRole('student'), getMyExamHistory);
router.get('/results/export/pdf-data', authenticateToken, requireActiveAccount, requireRole('student'), getGradeReportPDFData);
router.get('/results/:resultId', authenticateToken, requireActiveAccount, requireRole('student'), getAttemptDetails);

export default router;
