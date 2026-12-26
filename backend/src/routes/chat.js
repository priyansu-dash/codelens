import express from 'express';
import { groq, GROQ_MODEL, reasoningParams, describeGroqError } from '../llm.js';
import { requireAuth } from '../middleware/auth.js';
import {
    validateCodeInput,
    ALLOWED_CHAT_ROLES,
    MAX_CHAT_MESSAGES,
    MAX_CHAT_MESSAGE_CHARS,
} from '../limits.js';

const router = express.Router();

// Returns sanitized [{ role, content }] or an error string.
function sanitizeMessages(messages) {
    if (!Array.isArray(messages) || messages.length === 0)
        return 'messages must be a non-empty array.';

    // Keep only the most recent history to bound payload size
    const recent = messages.slice(-MAX_CHAT_MESSAGES);
    const clean = [];

    for (const msg of recent) {
        if (!msg || typeof msg !== 'object') return 'Each message must be an object.';
        if (!ALLOWED_CHAT_ROLES.has(msg.role)) return 'Message role must be "user" or "assistant".';
        if (typeof msg.content !== 'string' || !msg.content.trim())
            return 'Message content must be a non-empty string.';
        if (msg.content.length > MAX_CHAT_MESSAGE_CHARS)
            return `Each message must be at most ${MAX_CHAT_MESSAGE_CHARS.toLocaleString()} characters.`;
        clean.push({ role: msg.role, content: msg.content });
    }

    if (clean[clean.length - 1].role !== 'user')
        return 'The last message must be from the user.';

    return clean;
}

router.post('/', requireAuth, async (req, res) => {
    const { code, language, messages } = req.body ?? {};

    const inputError = validateCodeInput(code, language);
    if (inputError) return res.status(400).json({ error: inputError });

    const cleanMessages = sanitizeMessages(messages);
    if (typeof cleanMessages === 'string') return res.status(400).json({ error: cleanMessages });

    try {
        const systemPrompt = `You are a helpful and expert senior software engineer. The user is asking questions or requesting changes related to the following ${language} code snippet.
Please provide a clear and concise answer. If providing code, use standard markdown formatting.

Code Snippet:
\`\`\`${language}
${code}
\`\`\``;

        const completion = await groq.chat.completions.create({
            model: GROQ_MODEL,
            messages: [{ role: 'system', content: systemPrompt }, ...cleanMessages],
            temperature: 0.5,
            max_tokens: 4096,
            ...reasoningParams,
        });

        const content = completion.choices?.[0]?.message?.content ?? '';
        return res.json({ message: { role: 'assistant', content } });
    } catch (err) {
        console.error('[chat]', describeGroqError(err));
        const message = err?.status === 429
            ? 'The AI service is busy right now. Please try again in a minute.'
            : 'Failed to generate chat response. Try again.';
        return res.status(err?.status === 429 ? 503 : 502).json({ error: message });
    }
});

export default router;
