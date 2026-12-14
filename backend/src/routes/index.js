import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import authRoutes from './authRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import materialRoutes from './materialRoutes.js';
import examRoutes from './examRoutes.js';
import chatRoutes from './chatRoutes.js';
import mentorRoutes from './mentorRoutes.js';
import studentRoutes from './studentRoutes.js';
import invitationRoutes from './invitationRoutes.js';
import adminMentorRoutes from './adminMentorRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import searchRoutes from './searchRoutes.js';

const router = Router();

// Endpoint info dokumentasi API RPLearn
router.get('/', (req, res) => {
  res.json({
    success: true,
    status: 'success',
    service: 'RPLearn REST API',
    description: 'Backend API Pembelajaran Rekayasa Perangkat Lunak (Role Mentor & Pelajar)',
    modules: {
      health: 'GET /api/health',
      authentication: 'POST /api/auth/register/mentor/teacher, POST /api/auth/register/mentor/lecturer, POST /api/auth/register/student/school, POST /api/auth/register/student/university, POST /api/auth/login, POST /api/auth/logout, GET /api/auth/me, POST /api/auth/verify-email, POST /api/auth/resend-verification, POST /api/auth/verify-phone, POST /api/auth/resend-otp, POST /api/auth/change-password',
      mentor: 'GET /api/mentor/dashboard, GET/PUT /api/mentor/profile, GET /api/mentor/students, GET /api/mentor/students/:studentId, GET /api/mentor/students/:studentId/progress, GET /api/mentor/students/:studentId/exam-results, GET/POST /api/mentor/invitations, GET/DELETE /api/mentor/invitations/:id',
      student: 'GET /api/student/dashboard, GET/PUT /api/student/profile, GET /api/student/mentor, GET /api/student/learning-progress, GET /api/student/exam-results, GET /api/student/exam-results/:id, GET /api/student/exam-results/:id/pdf, GET /api/student/calendar',
      invitations: 'GET /api/invitations/validate/:code',
      admin_mentor_approval: 'GET /api/admin/mentor-applications, GET /api/admin/mentor-applications/:id, GET /api/admin/mentor-applications/:id/document, POST /api/admin/mentor-applications/:id/approve, POST /api/admin/mentor-applications/:id/reject',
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
router.use('/mentor', mentorRoutes);
router.use('/student', studentRoutes);
router.use('/invitations', invitationRoutes);
router.use('/admin', adminMentorRoutes);
router.use('/notifications', notificationRoutes);
router.use('/search', searchRoutes);
router.use('/', dashboardRoutes);
router.use('/', materialRoutes);
router.use('/', examRoutes);
router.use('/', chatRoutes);

export default router;
