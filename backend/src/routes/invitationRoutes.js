import { Router } from 'express';
import { validateInvitationCode } from '../services/invitationService.js';

const router = Router();

/**
 * Validasi publik kode undangan Mentor sebelum registrasi Pelajar
 * GET /api/invitations/validate/:code
 */
router.get('/validate/:code', async (req, res, next) => {
  try {
    const result = await validateInvitationCode(req.params.code);
    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Kode undangan valid.',
      data: result,
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        success: false,
        status: 'error',
        message: err.message,
      });
    }
    next(err);
  }
});

export default router;
