import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import connectDB from './config/db';
import authRoutes from './routes/auth.routes';
import userRoutes from './routes/user.routes';
import portfolioRoutes from './routes/portfolio.routes';
import tradeRoutes from './routes/trade.routes';
import walletRoutes from './routes/wallet.routes';
import copyTradingRoutes from './routes/copyTrading.routes';
import adminRoutes from './routes/admin.routes';

dotenv.config();
connectDB();

const app = express();

app.use(helmet());
const allowedOrigins = [
  process.env.FRONTEND_URL?.replace(/\/+$/, ''),
  'https://www.apexprime.app',
  'https://apexprime.app',
  'http://localhost:3000',
  'http://localhost:3001',
].filter((origin): origin is string => Boolean(origin));

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (e.g. mobile apps, curl, Postman)
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    callback(new Error(`CORS: origin ${origin} not allowed`));
  },
  credentials: true,
}));

app.use(express.json({ limit: '10kb' }));

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 100, message: 'Too many requests, please try again later.' });
app.use('/api', limiter);

// Chat endpoints
app.post('/api/chat/message', async (req, res) => {
  try {
    const { name, email, message, userId } = req.body;
    const ChatMessage = (await import('./models/ChatMessage')).default;
    const resend = (await import('./config/resend')).default;
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@apexprime.com';

    // Save to DB
    const chat = await ChatMessage.create({
      name,
      email,
      message,
      user: userId || undefined,
      sender: 'user',
    });

    // Notify admin by email
    await resend.emails.send({
      from: process.env.FROM_EMAIL || 'ApexPrime Chat <noreply@apexprime.com>',
      to: adminEmail,
      subject: `💬 New Support Message from ${name}`,
      html: `<div style="font-family:sans-serif;background:#0e0e52;color:#fff;padding:24px;border-radius:12px">
        <h3 style="color:#e9d758">New Chat Message</h3>
        <p><strong>From:</strong> ${name} &lt;${email}&gt;</p>
        <p><strong>Message:</strong></p>
        <div style="background:#150578;padding:16px;border-radius:8px">${message}</div>
        <p style="margin-top:16px"><a href="${process.env.FRONTEND_URL || 'https://www.apexprime.com'}/admin/chat" style="color:#e9d758">View in Admin Dashboard</a></p>
        <p style="color:#cdcacc;font-size:12px">Reply directly to user at: ${email}</p>
      </div>`,
    }).catch(() => {}); // non-blocking

    res.json({ ok: true, id: chat._id });
  } catch (err) {
    res.status(500).json({ message: 'Failed to send message' });
  }
});

// User: get my chat messages
app.get('/api/chat/my-messages', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ message: 'Unauthorized' });
      return;
    }
    const token = authHeader.split(' ')[1];
    const jwt = (await import('jsonwebtoken')).default;
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'crestline_secret_key') as { id: string };

    const ChatMessage = (await import('./models/ChatMessage')).default;
    const User = (await import('./models/User')).default;
    const user = await User.findById(decoded.id);
    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    const messages = await ChatMessage.find({
      $or: [{ user: user._id }, { email: user.email }],
    }).sort({ createdAt: 1 });

    res.json(messages);
  } catch {
    res.status(500).json({ message: 'Error fetching chats' });
  }
});

// Admin: get all chat messages
app.get('/api/admin/chats', async (req, res) => {
  try {
    const ChatMessage = (await import('./models/ChatMessage')).default;
    const chats = await ChatMessage.find()
      .populate('user', 'name email balance')
      .sort({ createdAt: -1 })
      .limit(200);
    res.json(chats);
  } catch {
    res.status(500).json({ message: 'Error fetching chats' });
  }
});

// Admin: send message/text to user first
app.post('/api/admin/chats/send-to-user', async (req, res) => {
  try {
    const { userId, message } = req.body;
    if (!userId || !message) {
      res.status(400).json({ message: 'userId and message are required' });
      return;
    }
    const User = (await import('./models/User')).default;
    const ChatMessage = (await import('./models/ChatMessage')).default;
    const resend = (await import('./config/resend')).default;

    const targetUser = await User.findById(userId);
    if (!targetUser) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    const chat = await ChatMessage.create({
      user: targetUser._id,
      name: 'ApexPrime Support',
      email: targetUser.email,
      message,
      sender: 'admin',
      isRead: false,
    });

    await resend.emails.send({
      from: process.env.FROM_EMAIL || 'ApexPrime Support <noreply@apexprime.com>',
      to: targetUser.email,
      subject: 'New message from ApexPrime Support',
      html: `<div style="font-family:sans-serif;background:#0e0e52;color:#fff;padding:24px;border-radius:12px">
        <h3 style="color:#e9d758">Support Message</h3>
        <p>Hi ${targetUser.name},</p>
        <div style="background:#150578;padding:16px;border-radius:8px;margin:16px 0">${message}</div>
        <p><a href="${process.env.FRONTEND_URL || 'https://www.apexprime.com'}/dashboard" style="display:inline-block;background:#f5a623;color:#fff;padding:10px 24px;border-radius:30px;text-decoration:none;font-weight:600">Open Chat in Dashboard</a></p>
        <hr style="border-color:#150578;margin:20px 0"/>
        <p style="color:#cdcacc;font-size:12px">ApexPrime Support Team</p>
      </div>`,
    }).catch(() => {});

    res.status(201).json(chat);
  } catch (err) {
    res.status(500).json({ message: 'Failed to send message to user' });
  }
});

// Admin: reply to a chat message
app.post('/api/admin/chats/:id/reply', async (req, res) => {
  try {
    const { reply } = req.body;
    const ChatMessage = (await import('./models/ChatMessage')).default;
    const resend = (await import('./config/resend')).default;

    const chat = await ChatMessage.findById(req.params.id);
    if (!chat) { res.status(404).json({ message: 'Chat not found' }); return; }

    chat.reply = reply;
    chat.repliedAt = new Date();
    chat.isRead = true;
    await chat.save();

    // Also create admin message entry for conversation continuity
    if (chat.user) {
      await ChatMessage.create({
        user: chat.user,
        name: 'ApexPrime Support',
        email: chat.email,
        message: reply,
        sender: 'admin',
        isRead: false,
      });
    }

    // Send reply email to user
    await resend.emails.send({
      from: process.env.FROM_EMAIL || 'ApexPrime Support <noreply@apexprime.com>',
      to: chat.email,
      subject: 'Reply from ApexPrime Support',
      html: `<div style="font-family:sans-serif;background:#0e0e52;color:#fff;padding:24px;border-radius:12px">
        <h3 style="color:#e9d758">Support Reply</h3>
        <p>Hi ${chat.name},</p>
        <p style="color:#cdcacc">Your message:</p>
        <div style="background:#150578;padding:12px;border-radius:8px;color:#cdcacc;margin-bottom:16px">${chat.message}</div>
        <p style="color:#cdcacc">Our response:</p>
        <div style="background:#150578;padding:16px;border-radius:8px">${reply}</div>
        <hr style="border-color:#150578;margin:20px 0"/>
        <p style="color:#cdcacc;font-size:12px">ApexPrime Support Team</p>
      </div>`,
    }).catch(() => {});

    res.json(chat);
  } catch {
    res.status(500).json({ message: 'Failed to reply' });
  }
});

// Admin: mark chat as read
app.patch('/api/admin/chats/:id/read', async (req, res) => {
  try {
    const ChatMessage = (await import('./models/ChatMessage')).default;
    const chat = await ChatMessage.findByIdAndUpdate(req.params.id, { isRead: true }, { new: true });
    res.json(chat);
  } catch {
    res.status(500).json({ message: 'Error' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/portfolio', portfolioRoutes);
app.use('/api/trades', tradeRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/copy-trading', copyTradingRoutes);
app.use('/api/admin', adminRoutes);

app.get('/health', (_, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

app.use((req, res) => res.status(404).json({ message: 'Route not found' }));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`ApexPrime API running on port ${PORT}`));

export default app;
