import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth.middleware';
import CopyTrader from '../models/CopyTrader';
import CopyTrade from '../models/CopyTrade';

export const getTraders = async (req: Request, res: Response): Promise<void> => {
  try {
    const traders = await CopyTrader.find({ isActive: true }).sort({ roi30d: -1 });
    res.json(traders);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: (err as Error).message });
  }
};

export const getTrader = async (req: Request, res: Response): Promise<void> => {
  try {
    const trader = await CopyTrader.findById(req.params.id);
    if (!trader) {
      res.status(404).json({ message: 'Trader not found' });
      return;
    }
    res.json(trader);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: (err as Error).message });
  }
};

export const copyTrader = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { symbol, side, market, amount, entryPrice, currentPrice, pnl, status } = req.body;

    const trader = await CopyTrader.findByIdAndUpdate(
      req.params.id,
      { $inc: { copiers: 1, totalFollowers: 1 } },
      { new: true }
    );
    if (!trader) {
      res.status(404).json({ message: 'Trader not found' });
      return;
    }

    // Default to trader's primary trade if not provided
    const topTrade = trader.topTrades?.[0];
    const tradeSymbol = symbol || topTrade?.symbol || 'BTC/USD';
    const tradeSide = side || 'long';
    const tradeMarket = market || 'crypto';
    const parsedAmount = Number(amount) || 500;

    // Realistic default entry prices if not given
    let resolvedEntry = Number(entryPrice) || 0;
    if (!resolvedEntry) {
      if (tradeSymbol.includes('BTC')) resolvedEntry = 67450;
      else if (tradeSymbol.includes('ETH')) resolvedEntry = 3480;
      else if (tradeSymbol.includes('SOL')) resolvedEntry = 182;
      else if (tradeSymbol.includes('NVDA')) resolvedEntry = 138;
      else if (tradeSymbol.includes('TSLA')) resolvedEntry = 245;
      else resolvedEntry = 100;
    }

    const resolvedCurrent = Number(currentPrice) || resolvedEntry;
    const initialPnl = pnl !== undefined ? Number(pnl) : 0;
    const initialStatus = status || 'pending';

    // Create an exact CopyTrade record for the user (defaulting to pending until 'Go Ahead' is clicked)
    const copyTrade = await CopyTrade.create({
      user: req.user?._id,
      trader: trader._id,
      traderName: trader.name,
      symbol: tradeSymbol,
      side: tradeSide,
      market: tradeMarket,
      amount: parsedAmount,
      entryPrice: resolvedEntry,
      currentPrice: resolvedCurrent,
      pnl: initialPnl,
      status: initialStatus,
    });

    res.json({
      message: `Trade copied from ${trader.name}! Review details and click Go Ahead to start trading.`,
      trader,
      copyTrade,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: (err as Error).message });
  }
};

export const confirmGoAhead = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const trade = await CopyTrade.findOne({
      _id: req.params.id,
      user: req.user?._id,
    });

    if (!trade) {
      res.status(404).json({ message: 'Copied trade not found' });
      return;
    }

    if (trade.status === 'open') {
      res.json({ message: 'Trade is already live and trading.', copyTrade: trade });
      return;
    }

    if (trade.status === 'cancelled') {
      res.status(400).json({ message: 'This trade was cancelled and cannot be started.' });
      return;
    }

    trade.status = 'open';
    trade.startedAt = new Date();
    await trade.save();

    res.json({
      message: `Trade for ${trade.symbol} is now active! Live market execution has begun.`,
      copyTrade: trade,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: (err as Error).message });
  }
};

export const cancelCopiedTrade = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const trade = await CopyTrade.findOne({
      _id: req.params.id,
      user: req.user?._id,
    });

    if (!trade) {
      res.status(404).json({ message: 'Copied trade not found' });
      return;
    }

    trade.status = 'cancelled';
    await trade.save();

    res.json({ message: 'Copied trade cancelled successfully', copyTrade: trade });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: (err as Error).message });
  }
};

export const getMyCopiedTrades = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const trades = await CopyTrade.find({ user: req.user?._id })
      .sort({ createdAt: -1 })
      .limit(100);
    res.json(trades);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: (err as Error).message });
  }
};
