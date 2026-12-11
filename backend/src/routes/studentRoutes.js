import { Router } from 'express';
import {
  getStudentDashboard,
  getStudentProfile,
  updateStudentProfile,
  getConnectedMentor,
  getStudentLearningProgress,
  getStudentExamResults,
  getStudentExamResultById,
  getStudentExamResultPdf,
  getStudentCalendar,
} from '../controllers/studentController.js';
import {
  authenticateToken,
  requireActiveAccount,
  requireRole,
  requireStudentOwnership,
} from '../middleware/auth.js';

const router = Router();

// Seluruh endpoint Pelajar wajib login, akun aktif, role 'student', dan strictly own resources
router.use(authenticateToken, requireActiveAccount, requireRole('student'), requireStudentOwnership());

router.get('/dashboard', getStudentDashboard);
router.get('/profile', getStudentProfile);
router.put('/profile', updateStudentProfile);
router.get('/mentor', getConnectedMentor);
router.get('/learning-progress', getStudentLearningProgress);
router.get('/exam-results', getStudentExamResults);
router.get('/exam-results/:id', getStudentExamResultById);
router.get('/exam-results/:id/pdf', getStudentExamResultPdf);
router.get('/calendar', getStudentCalendar);

export default router;
