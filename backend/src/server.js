import './env.js'; // must be first: loads .env and validates required vars
import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';

import { query } from './db.js';
import authRoutes from './routes/auth.js';
import analyzeRoutes from './routes/analyze.js';
import snippetRoutes from './routes/snippets.js';
import chatRoutes from './routes/chat.js';

const app = express();

// Behind a single reverse proxy (Render/Railway/etc.) so req.ip is the real client IP
app.set('trust proxy', 1);

const frontendUrl = process.env.FRONTEND_URL ? process.env.FRONTEND_URL.replace(/\/$/, '') : null;
const allowedOrigins = frontendUrl
    ? [frontendUrl, 'http://localhost:5173', 'http://localhost:5174']
    : ['http://localhost:5173', 'http://localhost:5174'];

app.use(cors({
    origin: allowedOrigins,
    credentials: true,
}));
app.use(express.json({ limit: '256kb' }));

// Rate limiters
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again later.' },
});

const llmLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a minute and try again.' },
});

// Health check to verify server and DB connection
app.get('/api/health', async (req, res) => {
    try {
        await query('SELECT 1');
        return res.json({ status: 'ok', db: 'connected' });
    } catch (err) {
        console.error('Health check DB error:', err);
        return res.status(503).json({ status: 'error', db: 'unreachable' });
    }
});

// API Routes
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/analyze', llmLimiter, analyzeRoutes);
app.use('/api/snippets', snippetRoutes);
app.use('/api/chat', llmLimiter, chatRoutes);

// Catch-all for 404s
app.use((req, res) => res.status(404).json({ error: 'Not found.' }));

// JSON error handler (Express 5 forwards rejected async handlers here)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large')
        return res.status(413).json({ error: 'Request body is too large.' });
    if (err.type === 'entity.parse.failed')
        return res.status(400).json({ error: 'Malformed JSON body.' });

    console.error('Unhandled error:', err);
    return res.status(err.status || 500).json({ error: 'Internal server error.' });
});

// Start server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`CodeLens backend running on port ${PORT}`));
