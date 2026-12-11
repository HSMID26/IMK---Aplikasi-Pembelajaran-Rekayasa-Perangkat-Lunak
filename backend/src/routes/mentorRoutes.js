import { Router } from 'express';
import {
  getMentorDashboard,
  getMentorProfile,
  updateMentorProfile,
  listAssignedStudents,
  getAssignedStudentDetail,
  getAssignedStudentProgress,
  getAssignedStudentExamResults,
  listMentorInvitations,
  createInvitationHandler,
  getMentorInvitationById,
  revokeMentorInvitation,
} from '../controllers/mentorController.js';
import {
  authenticateToken,
  requireActiveAccount,
  requireRole,
  requireMentorOwnership,
} from '../middleware/auth.js';

const router = Router();

// Seluruh endpoint Mentor wajib terautentikasi, aktif (email+OTP+approved), dan ber-role 'mentor'
router.use(authenticateToken, requireActiveAccount, requireRole('mentor'));

router.get('/dashboard', getMentorDashboard);
router.get('/profile', getMentorProfile);
router.put('/profile', updateMentorProfile);

// Monitoring Pelajar terhubung (ownership-enforced)
router.get('/students', listAssignedStudents);
router.get('/students/:studentId', requireMentorOwnership, getAssignedStudentDetail);
router.get('/students/:studentId/progress', requireMentorOwnership, getAssignedStudentProgress);
router.get('/students/:studentId/exam-results', requireMentorOwnership, getAssignedStudentExamResults);

// Manajemen Undangan Pelajar
router.get('/invitations', listMentorInvitations);
router.post('/invitations', createInvitationHandler);
router.get('/invitations/:id', getMentorInvitationById);
router.delete('/invitations/:id', revokeMentorInvitation);

export default router;
