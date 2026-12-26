import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../db.js';

const router = express.Router();

const BCRYPT_ROUNDS = 12;
const JWT_EXPIRES_IN = '7d';
const MAX_EMAIL_LENGTH = 254;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 72; // bcrypt silently truncates beyond 72 bytes
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Returns { email, password } normalized, or { error }.
function parseCredentials(body) {
    const { email, password } = body ?? {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password)
        return { error: 'Email and password are required.' };

    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(normalizedEmail))
        return { error: 'Please enter a valid email address.' };

    return { email: normalizedEmail, password };
}

const signToken = (userId) => jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

// Signup route
router.post('/signup', async (req, res) => {
    const { email, password, error } = parseCredentials(req.body);
    if (error) return res.status(400).json({ error });

    if (password.length < MIN_PASSWORD_LENGTH)
        return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
    if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_LENGTH)
        return res.status(400).json({ error: `Password must be at most ${MAX_PASSWORD_LENGTH} characters.` });

    try {
        const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);

        const result = await query(
            'INSERT INTO users (email, password) VALUES ($1, $2) RETURNING id, email',
            [email, hash]
        );

        const user = result.rows[0];
        return res.status(201).json({ token: signToken(user.id), user: { id: user.id, email: user.email } });
    } catch (err) {
        if (err.code === '23505') // unique_violation on users.email
            return res.status(409).json({ error: 'An account with that email already exists.' });
        console.error('Signup error:', err);
        return res.status(500).json({ error: 'Internal server error.' });
    }
});

// Login route
router.post('/login', async (req, res) => {
    const { email, password, error } = parseCredentials(req.body);
    if (error) return res.status(400).json({ error });

    try {
        const result = await query('SELECT id, email, password FROM users WHERE email = $1', [email]);

        // Deliberate: same error for "no user" and "wrong password" — avoids email enumeration
        if (result.rows.length === 0)
            return res.status(401).json({ error: 'Invalid email or password.' });

        const user = result.rows[0];
        const match = await bcrypt.compare(password, user.password);
        if (!match)
            return res.status(401).json({ error: 'Invalid email or password.' });

        return res.json({ token: signToken(user.id), user: { id: user.id, email: user.email } });
    } catch (err) {
        console.error('Login error:', err);
        return res.status(500).json({ error: 'Internal server error.' });
    }
});

export default router;
