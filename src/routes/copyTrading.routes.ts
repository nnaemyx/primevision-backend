import { Router } from 'express';
import {
  getTraders,
  getTrader,
  copyTrader,
  getMyCopiedTrades,
  confirmGoAhead,
  cancelCopiedTrade,
} from '../controllers/copyTrading.controller';
import { protect } from '../middleware/auth.middleware';

const router = Router();

router.get('/', getTraders);
router.get('/my-copies', protect, getMyCopiedTrades);
router.get('/:id', getTrader);
router.post('/copy/:id', protect, copyTrader);
router.post('/go-ahead/:id', protect, confirmGoAhead);
router.post('/copy/:id/go-ahead', protect, confirmGoAhead);
router.post('/cancel/:id', protect, cancelCopiedTrade);

export default router;

