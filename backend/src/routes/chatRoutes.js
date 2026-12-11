import { Router } from 'express';
import {
  sendMessage,
  createConversation,
  getConversations,
  getConversationById,
  deleteConversation,
} from '../controllers/chatController.js';
import { authenticateToken, requireActiveAccount } from '../middleware/auth.js';

const router = Router();

// Semua fitur AI Chatbot RantAI memerlukan autentikasi & akun aktif (Pelajar maupun Mentor)
router.use(authenticateToken, requireActiveAccount);

router.post('/chat/messages', sendMessage);
router.post('/chat/conversations', createConversation);
router.post('/chat/conversations/:id/messages', sendMessage);
router.get('/chat/conversations', getConversations);
router.get('/chat/conversations/:id', getConversationById);
router.delete('/chat/conversations/:id', deleteConversation);

export default router;
