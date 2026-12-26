// Loads .env and fails fast if required configuration is missing.
// Must be the first import in server.js so every other module sees the env.
import 'dotenv/config';

const REQUIRED = ['DATABASE_URL', 'JWT_SECRET', 'GROQ_API_KEY'];

const missing = REQUIRED.filter((key) => !process.env[key]?.trim());
if (missing.length > 0) {
    console.error(`Missing required environment variables: ${missing.join(', ')}`);
    process.exit(1);
}

if (process.env.JWT_SECRET.length < 32) {
    console.warn('Warning: JWT_SECRET is shorter than 32 characters. Use a long random secret in production.');
}
