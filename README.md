# CodeLens

**🌍 Live Demo:** [https://codelens-ecru-psi.vercel.app/](https://codelens-ecru-psi.vercel.app/)

An AI-powered web application that analyzes, explains, and refactors your code in real time. Built with a React 19 (Vite) frontend, a Node.js (Express 5) backend, and powered by the Groq API for fast inference.

## Features

- **Code Analysis**: Paste any code snippet and get a detailed breakdown of what it does, its time and space complexity, and a refactored version.
- **AI Code Chat**: Have a direct conversation with the AI about your specific code snippet to ask questions or request custom changes.
- **Fast AI Inference**: Powered by Groq (`openai/gpt-oss-120b` by default, configurable via `GROQ_MODEL`), returning complete code analysis in sub-second speeds.
- **Monaco Editor Integration**: Built-in VS Code-style editor (Monaco Editor) for smooth, syntax-highlighted code input.
- **Multi-language Support**: Supports Python, JavaScript, TypeScript, Go, Rust, Java, C, C++, C#, and Ruby.
- **Secure Authentication**: User registration and login using JWTs and bcrypt, with rate limiting on auth and AI endpoints.
- **History Management**: Automatically saves up to 10 snippet analyses per user in a PostgreSQL (Neon) database. Rename snippets for easy reference or delete them directly from the sidebar.
- **Modern UI**: Responsive, dark-mode-first aesthetic built with Tailwind CSS v4.

## Tech Stack

### Frontend
- React 19 (Vite)
- Monaco Editor (`@monaco-editor/react`)
- Tailwind CSS v4
- React Markdown (safe rendering of AI responses)
- Axios

### Backend
- Node.js & Express 5
- PostgreSQL (via Neon Serverless)
- Groq SDK (`openai/gpt-oss-120b`, overridable with `GROQ_MODEL`)
- JWT (`jsonwebtoken`) & `bcryptjs`
- `express-rate-limit`

## Local Development

### Prerequisites
- Node.js installed
- A PostgreSQL database (e.g., Neon free tier)
- A Groq API key

### Setup Backend

1. Navigate to the backend directory and install dependencies:
   ```bash
   cd backend
   npm install
   ```
2. Initialize the database schema (once per fresh database):
   ```bash
   psql "$DATABASE_URL" -f src/schema.sql
   ```
3. Create a `.env` file in `backend/`:
   ```env
   PORT=5000
   DATABASE_URL=your_postgres_connection_string
   JWT_SECRET=your_super_secret_jwt_key_at_least_32_chars
   GROQ_API_KEY=your_groq_api_key
   FRONTEND_URL=http://localhost:5173
   # Optional: override the default Groq model (openai/gpt-oss-120b)
   # GROQ_MODEL=openai/gpt-oss-120b
   ```
4. Verify your Groq and Postgres setup:
   ```bash
   npm run diagnose
   ```
5. Start the backend:
   ```bash
   npm run dev
   ```

### Setup Frontend

1. Navigate to the frontend directory and install dependencies:
   ```bash
   cd frontend
   npm install
   ```
2. Create a `.env` file in `frontend/`:
   ```env
   VITE_API_URL=http://localhost:5000
   ```
3. Start the frontend:
   ```bash
   npm run dev
   ```

## Deployment

- **Frontend**: Deployed on Vercel (set `VITE_API_URL` to your backend URL).
- **Backend**: Deployed on Render, Railway, or Fly.io. Configure `DATABASE_URL`, `JWT_SECRET`, `GROQ_API_KEY`, and `FRONTEND_URL` (and optionally `GROQ_MODEL`) on your hosting platform. Pushing to `main` triggers automatic redeploys when GitHub auto-deploy is enabled.

## License
MIT
