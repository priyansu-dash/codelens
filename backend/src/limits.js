// Shared limits used across routes.

// Max saved snippets per user (enforced in /api/analyze, also caps the history list).
export const SNIPPET_LIMIT = 10;

// Input limits for LLM-backed endpoints.
export const MAX_CODE_CHARS = 20_000;
export const MAX_LANGUAGE_CHARS = 32;
export const MAX_CHAT_MESSAGES = 20;
export const MAX_CHAT_MESSAGE_CHARS = 4_000;
export const ALLOWED_CHAT_ROLES = new Set(['user', 'assistant']);

// Validates { code, language } and returns an error string, or null if valid.
export function validateCodeInput(code, language) {
    if (typeof code !== 'string' || !code.trim()) return 'code is required.';
    if (typeof language !== 'string' || !language.trim()) return 'language is required.';
    if (code.length > MAX_CODE_CHARS)
        return `code must be at most ${MAX_CODE_CHARS.toLocaleString()} characters.`;
    if (language.length > MAX_LANGUAGE_CHARS) return 'language is invalid.';
    return null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INT_ID_RE = /^[1-9]\d{0,9}$/;

// Accepts either positive integer IDs (legacy/live DB) or UUIDs (schema.sql).
export function isValidSnippetId(id) {
    if (typeof id === 'number') return Number.isInteger(id) && id > 0 && id <= 2147483647;
    if (typeof id !== 'string') return false;
    return INT_ID_RE.test(id) || UUID_RE.test(id);
}
