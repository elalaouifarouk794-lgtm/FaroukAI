# Agent Instructions

## Project overview
- This is AGENT X AI, a Node.js application with an Express backend and a static frontend.
- The backend uses CommonJS modules. The application entry point is `server.js`.
- API route modules live in `server/routes/`; shared backend logic lives in `server/services/`, `server/middleware/`, and `server/config/`.
- The frontend is served from `public/`; preserve the existing API contracts between the frontend and `/api` routes.

## Working in this repository
- Read the relevant route, service, and frontend code before changing behavior; follow the existing module and naming patterns.
- Keep changes focused. Avoid introducing dependencies unless they are necessary, and update `package.json` only when required.
- Keep credentials and other secrets out of source control. Use environment variables for configuration and update `.env.example` with placeholder names when adding configuration.
- Validate input at API boundaries, handle failures explicitly, and avoid returning sensitive internal details to clients.
- Preserve existing authentication and authorization checks when changing protected routes or agent operations.
- There is currently no test script in `package.json`. If adding behavior, include focused tests where the project supports them; do not claim tests ran when none are configured.

## Available commands
- `npm run start` starts the server.
- `npm run dev` starts the server with Node's watch mode.
- The server expects dependencies to be installed and may need environment values such as `GEMINI_API_KEY` from a local `.env` file.
