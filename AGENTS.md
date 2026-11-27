# AGENTS.md

Instructions for AI agents and contributors working in this repository.

## Project: HelpDesk Pro

An IT ticketing system where users submit tickets, technicians and admins triage and resolve them, and everyone gets real-time updates.

### Stack

- Frontend: Next.js (App Router, TypeScript, Tailwind CSS)
- Backend: Node.js + Express (JavaScript)
- Database: PostgreSQL, accessed with raw SQL via the `pg` package (no ORM)
- Real-time: Socket.io
- Auth (planned): JWT stored in an httpOnly cookie

### Monorepo layout

- `frontend/` — Next.js application
- `backend/` — Express API and Socket.io server

### Features

- Tickets with priority and status
- Roles: user, technician, admin
- Real-time notifications
- Stats dashboard

## Git rules

- Never work directly on `main`. Create one branch per step: `feat/step-N-name`.
- Make small, focused commits using Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
- One commit = one logical change. Never put unrelated changes in one commit.
- Never commit secrets or `.env` files. Commit a `.env.example` instead.
- After finishing a step, show the user `git log --oneline` and stop; they push and merge themselves.
- Work in small steps and wait for the user after each step.

## Status

Step 1 foundations: repository docs and backend skeleton only. Do not scaffold the frontend or database until asked.
