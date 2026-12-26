// Shared Groq client + model config. Override the model with GROQ_MODEL in .env
// (Groq retires models periodically — run `npm run diagnose` to check availability).
import Groq from 'groq-sdk';

export const GROQ_MODEL = process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b';

export const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// gpt-oss models are reasoning models: reasoning tokens count against max_tokens,
// so keep effort low for latency and leave headroom in the token budget.
export const reasoningParams = GROQ_MODEL.startsWith('openai/gpt-oss')
    ? { reasoning_effort: 'low' }
    : {};

// Classifies a Groq SDK error into a log-friendly string.
export function describeGroqError(err) {
    const status = err?.status;
    if (status === 401) return 'Groq auth failed (invalid GROQ_API_KEY)';
    if (status === 404) return `Groq model not found (${GROQ_MODEL}) — set GROQ_MODEL to an available model`;
    if (status === 429) return 'Groq rate limit / quota exceeded';
    if (status >= 500) return `Groq server error (${status})`;
    return `Groq error${status ? ` (${status})` : ''}: ${err?.message}`;
}
