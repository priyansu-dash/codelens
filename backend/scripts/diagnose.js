// Read-only health diagnostic: checks Groq and Postgres independently so an
// "analysis failed" error can be traced to the right service.
// Usage: npm run diagnose   (from backend/)
import 'dotenv/config';
import pg from 'pg';
import { groq, GROQ_MODEL as MODEL, reasoningParams } from '../src/llm.js';
const ok = (msg) => console.log(`  ✔ ${msg}`);
const fail = (msg) => console.log(`  ✘ ${msg}`);
let failures = 0;

console.log('\n[1] Environment');
for (const key of ['DATABASE_URL', 'JWT_SECRET', 'GROQ_API_KEY']) {
    if (process.env[key]?.trim()) ok(`${key} is set`);
    else { fail(`${key} is MISSING`); failures++; }
}

console.log('\n[2] Groq');
if (process.env.GROQ_API_KEY) {
    console.log(`  model: ${MODEL}`);
    try {
        const models = await groq.models.list();
        ok('API key is valid');
        if (models.data.some((m) => m.id === MODEL)) ok(`model ${MODEL} is available`);
        else { fail(`model ${MODEL} NOT available on this key`); failures++; }
    } catch (err) {
        fail(`models.list failed: ${err.status ?? ''} ${err.message}`);
        failures++;
    }
    try {
        const c = await groq.chat.completions.create({
            model: MODEL,
            messages: [{ role: 'user', content: 'Reply with the JSON object {"ok": true} and nothing else.' }],
            response_format: { type: 'json_object' },
            max_tokens: 200,
            ...reasoningParams,
        });
        JSON.parse(c.choices[0].message.content);
        ok('JSON-mode completion succeeded');
    } catch (err) {
        fail(`completion failed: ${err.status ?? ''} ${err.message}`);
        failures++;
    }
}

console.log('\n[3] Postgres');
if (process.env.DATABASE_URL) {
    const isLocal = /@(localhost|127\.0\.0\.1)(:|\/)/.test(process.env.DATABASE_URL);
    const client = new pg.Client({
        connectionString: process.env.DATABASE_URL,
        ssl: isLocal || process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: true },
        connectionTimeoutMillis: 15_000,
    });
    try {
        await client.connect();
        ok('connected (TLS verified)');
        const { rows } = await client.query(
            `SELECT table_name FROM information_schema.tables
             WHERE table_schema = 'public' AND table_name IN ('users','snippets','analyses')`
        );
        const found = rows.map((r) => r.table_name);
        for (const t of ['users', 'snippets', 'analyses']) {
            if (found.includes(t)) ok(`table ${t} exists`);
            else { fail(`table ${t} MISSING (run schema.sql)`); failures++; }
        }
        const c = await client.query(
            `SELECT 1 FROM pg_constraint WHERE conname = 'snippets_user_id_code_hash_key'`
        );
        if (c.rows.length) ok('UNIQUE (user_id, code_hash) constraint present');
        else { fail('UNIQUE (user_id, code_hash) MISSING (run migrate.sql)'); failures++; }
    } catch (err) {
        fail(`DB error: ${err.code ?? ''} ${err.message}`);
        failures++;
    } finally {
        await client.end().catch(() => {});
    }
}

console.log(failures ? `\n${failures} check(s) failed.\n` : '\nAll checks passed.\n');
process.exit(failures ? 1 : 0);
