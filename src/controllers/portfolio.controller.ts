import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.middleware';
import Trade from '../models/Trade';
import CopyTrade from '../models/CopyTrade';
import Transaction from '../models/Transaction';

export const getBalance = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const trades = await Trade.find({ user: user._id, status: 'open' });
    const copyTrades = await CopyTrade.find({ user: user._id, status: { $in: ['open', 'filled'] } });
    const tradePnl = trades.reduce((acc, t) => acc + (t.pnl || 0), 0);
    const copyTradePnl = copyTrades.reduce((acc, t) => acc + (t.pnl || 0), 0);
    const totalPnl = tradePnl + copyTradePnl;
    const deposits = await Transaction.find({ user: user._id, type: 'deposit', status: 'completed' });
    const totalDeposited = deposits.reduce((acc, t) => acc + t.amount, 0);
    const pnlPercent = totalDeposited > 0 ? (totalPnl / totalDeposited) * 100 : 0;

    // Distribution is manually managed by the user
    const distribution = user.distribution || {
      stocks: 0,
      futures: 0,
      crypto: 0,
    };

    res.json({ balance: user.balance, pnlValue: totalPnl, pnlPercent, distribution });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: (err as Error).message });
  }
};

export const getGrowthHistory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const data = months.map((month, i) => ({
      month,
      value: Math.floor(300 + Math.random() * 600 + i * 40),
    }));
    res.json({ data });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: (err as Error).message });
  }
};

export const getTransactionHistory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const transactions = await Transaction.find({ user: req.user?._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    res.json(transactions);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: (err as Error).message });
  }
};

export const allocatePortfolio = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { stocks, futures, crypto } = req.body;
    
    // Convert to numbers and default to 0 if invalid
    const distStocks = Number(stocks) || 0;
    const distFutures = Number(futures) || 0;
    const distCrypto = Number(crypto) || 0;
    
    const user = req.user!;
    user.distribution = {
      stocks: distStocks,
      futures: distFutures,
      crypto: distCrypto,
    };
    
    await user.save();
    
    res.json({ message: 'Allocation updated successfully', distribution: user.distribution });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: (err as Error).message });
  }
};
