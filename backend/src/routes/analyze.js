import express from 'express';
import crypto from 'crypto';
import { groq, GROQ_MODEL, reasoningParams, describeGroqError } from '../llm.js';
import { query } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { validateCodeInput, SNIPPET_LIMIT, isValidSnippetId } from '../limits.js';

const router = express.Router();

// Helper to build the Groq prompt
export function buildPrompt(code, language) {
    return `You are a senior software engineer performing code analysis. Analyze the following ${language} code and respond with ONLY a valid JSON object — no markdown, no backticks, no explanation outside the JSON.

The JSON must have exactly these three keys:

{
  "explanation": "A clear plain-English explanation of what this code does. Use \\n\\n to separate paragraphs. No markdown.",
  "complexity": {
    "time": "O(...)",
    "space": "O(...)",
    "notes": "Explanation of why these complexities are what they are. Use **bold** for key terms. Use \\n\\n between paragraphs."
  },
  "refactor": "The full refactored version of the code as a plain string. Preserve the language. No markdown fences."
}

Code to analyze:
\`\`\`${language}
${code}
\`\`\``;
}

// Returns a normalized analysis object, or null if the shape is invalid.
export function validateAnalysis(obj) {
    const isStr = (v) => typeof v === 'string';
    if (!obj || typeof obj !== 'object') return null;
    const { explanation, complexity, refactor } = obj;
    if (!isStr(explanation) || !isStr(refactor)) return null;
    if (!complexity || typeof complexity !== 'object') return null;
    if (!isStr(complexity.time) || !isStr(complexity.space)) return null;
    return {
        explanation,
        complexity: {
            time: complexity.time,
            space: complexity.space,
            notes: isStr(complexity.notes) ? complexity.notes : '',
        },
        refactor,
    };
}

// POST /api/analyze - Main code analysis endpoint
router.post('/', requireAuth, async (req, res) => {
    const { code, language, snippetId } = req.body ?? {};

    const inputError = validateCodeInput(code, language);
    if (inputError) return res.status(400).json({ error: inputError });

    const lang = language.trim().toLowerCase();

    // Deterministic hash — dedup key for this user's snippets
    const codeHash = crypto
        .createHash('sha256')
        .update(code.trim() + '::' + lang)
        .digest('hex');

    // If the user is re-analyzing an existing snippet, update it in place instead
    // of creating a duplicate entry in their history.
    let targetSnippetId = null;
    try {
        if (snippetId !== undefined && snippetId !== null && isValidSnippetId(snippetId)) {
            try {
                const existing = await query(
                    `SELECT id FROM snippets WHERE id = $1 AND user_id = $2`,
                    [snippetId, req.userId]
                );
                if (existing.rows.length > 0) {
                    targetSnippetId = existing.rows[0].id;
                }
            } catch (err) {
                if (err.code !== '22P02') throw err;
            }
        }

        // Enforce per-user snippet limit only when creating a brand-new snippet
        if (targetSnippetId === null) {
            const { rows } = await query(
                `SELECT
                     (SELECT COUNT(*) FROM snippets WHERE user_id = $1)::int AS count,
                     EXISTS (SELECT 1 FROM snippets WHERE user_id = $1 AND code_hash = $2) AS already_exists`,
                [req.userId, codeHash]
            );
            const { count, already_exists } = rows[0];

            if (!already_exists && count >= SNIPPET_LIMIT) {
                return res.status(429).json({
                    error: `You have reached the ${SNIPPET_LIMIT}-snippet limit. Delete a snippet to analyze new code.`,
                });
            }
        }
    } catch (err) {
        console.error('[analyze] DB error during limit check:', err);
        return res.status(503).json({ error: 'Database is unavailable. Please try again shortly.' });
    }

    // Call Groq API for analysis
    let analysis;
    try {
        const completion = await groq.chat.completions.create({
            model: GROQ_MODEL,
            messages: [{ role: 'user', content: buildPrompt(code, lang) }],
            temperature: 0.2,
            max_tokens: 8192,
            response_format: { type: 'json_object' },
            ...reasoningParams,
        });

        const raw = (completion.choices?.[0]?.message?.content ?? '').trim();

        // Strip markdown fences in case the model ignores instructions
        const cleaned = raw.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');

        let parsed;
        try {
            parsed = JSON.parse(cleaned);
        } catch (parseErr) {
            console.error('[analyze] LLM returned invalid JSON:', parseErr.message, raw.slice(0, 500));
            return res.status(502).json({ error: 'LLM returned an invalid response. Try again.' });
        }

        analysis = validateAnalysis(parsed);
        if (!analysis) {
            console.error('[analyze] LLM JSON has unexpected shape:', cleaned.slice(0, 500));
            return res.status(502).json({ error: 'LLM returned an incomplete analysis. Try again.' });
        }
    } catch (err) {
        console.error('[analyze]', describeGroqError(err));
        const status = err?.status === 429 ? 503 : 502;
        const message = err?.status === 429
            ? 'The AI service is busy right now. Please try again in a minute.'
            : 'LLM analysis failed. Try again.';
        return res.status(status).json({ error: message });
    }

    // Save the snippet and analysis to the database
    try {
        const firstLine = code.trim().split('\n')[0].slice(0, 255);
        let snippet;

        if (targetSnippetId !== null) {
            // If another snippet already has this exact code_hash, reuse it instead
            // of violating UNIQUE (user_id, code_hash).
            const duplicate = await query(
                `SELECT id, first_line, language, label, created_at
                 FROM snippets
                 WHERE user_id = $1 AND code_hash = $2 AND id <> $3`,
                [req.userId, codeHash, targetSnippetId]
            );

            if (duplicate.rows.length > 0) {
                const updatedDup = await query(
                    `UPDATE snippets
                     SET updated_at = now()
                     WHERE id = $1 AND user_id = $2
                     RETURNING id, first_line, language, label, created_at`,
                    [duplicate.rows[0].id, req.userId]
                );
                snippet = updatedDup.rows[0];
            } else {
                // Update the existing snippet in place, preserving its id, label, and created_at
                const updated = await query(
                    `UPDATE snippets
                     SET language = $1, code = $2, code_hash = $3, first_line = $4, updated_at = now()
                     WHERE id = $5 AND user_id = $6
                     RETURNING id, first_line, language, label, created_at`,
                    [lang, code, codeHash, firstLine, targetSnippetId, req.userId]
                );
                snippet = updated.rows[0];
            }
        }

        if (!snippet) {
            // Upsert new snippet (same user + same hash = same row)
            const snippetResult = await query(
                `INSERT INTO snippets (user_id, language, code, code_hash, first_line)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (user_id, code_hash) DO UPDATE SET updated_at = now()
                 RETURNING id, first_line, language, label, created_at`,
                [req.userId, lang, code, codeHash, firstLine]
            );
            snippet = snippetResult.rows[0];
        }

        // Upsert analysis
        await query(
            `INSERT INTO analyses (snippet_id, explanation, time_complexity, space_complexity, complexity_notes, refactor)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (snippet_id) DO UPDATE
               SET explanation = EXCLUDED.explanation,
                   time_complexity = EXCLUDED.time_complexity,
                   space_complexity = EXCLUDED.space_complexity,
                   complexity_notes = EXCLUDED.complexity_notes,
                   refactor = EXCLUDED.refactor,
                   updated_at = now()`,
            [
                snippet.id,
                analysis.explanation,
                analysis.complexity.time,
                analysis.complexity.space,
                analysis.complexity.notes,
                analysis.refactor,
            ]
        );

        return res.json({
            snippetId: snippet.id,
            firstLine: snippet.first_line,
            language: snippet.language,
            label: snippet.label,
            createdAt: snippet.created_at,
            analysis,
            cached: false,
        });
    } catch (err) {
        console.error('[analyze] DB persist error:', err);
        // Analysis succeeded — return it even if DB write fails
        return res.json({ analysis, cached: false, dbError: true });
    }
});

export default router;
