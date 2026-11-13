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
import { authenticateToken, optionalAuth } from '../middleware/auth.js';

const router = Router();

// 1. Endpoint Metadata Ujian (Publik / Semi-publik)
router.get('/exams', getExams);
router.get('/exams/:id', getExamById);
router.get('/final-exam', optionalAuth, getFinalExam);

// 2. Endpoint Pengerjaan Ujian (Wajib login mahasiswa)
router.get('/exams/:id/questions', authenticateToken, getExamQuestions);
router.post('/exams/:id/start', authenticateToken, startExam);
router.post('/exams/:id/submit', authenticateToken, submitExam);

// Shortcut Final Exam
router.post('/final-exam/start', authenticateToken, startFinalExam);

// Simpan pilihan jawaban sementara saat beralih soal (Prev/Next)
router.put('/attempts/:attemptId/answers/:questionId', authenticateToken, saveDraftAnswer);
router.post('/attempts/:attemptId/submit', authenticateToken, submitExam);

// 3. Endpoint Riwayat & Hasil Ujian (Wajib login)
router.get('/exams/history/my', authenticateToken, getMyExamHistory);
router.get('/exams/attempts/:attemptId', authenticateToken, getAttemptDetails);

// Alias Hasil & Rekap Nilai untuk Integrasi Frontend Layar 9 & Layar 10
router.get('/results', authenticateToken, getMyExamHistory);
router.get('/results/export/pdf-data', authenticateToken, getGradeReportPDFData);
router.get('/results/:resultId', authenticateToken, getAttemptDetails);

export default router;
