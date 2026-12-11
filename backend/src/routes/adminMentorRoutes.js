import { Router } from 'express';
import {
  listMentorApplications,
  getMentorApplicationDetail,
  getMentorIdentityDocument,
  approveMentorApplication,
  rejectMentorApplication,
} from '../controllers/adminMentorController.js';
import {
  authenticateToken,
  requireActiveAccount,
  requireRole,
  requirePermission,
} from '../middleware/auth.js';

const router = Router();

// Seluruh endpoint persetujuan Mentor HANYA untuk pengelola berwenang (admin)
router.use(authenticateToken, requireActiveAccount, requireRole('admin'));

router.get('/mentor-applications', requirePermission('mentor:review'), listMentorApplications);
router.get('/mentor-applications/:id', requirePermission('mentor:review'), getMentorApplicationDetail);
router.get('/mentor-applications/:id/document', requirePermission('mentor:view_document'), getMentorIdentityDocument);
router.post('/mentor-applications/:id/approve', requirePermission('mentor:approve'), approveMentorApplication);
router.post('/mentor-applications/:id/reject', requirePermission('mentor:reject'), rejectMentorApplication);

export default router;
