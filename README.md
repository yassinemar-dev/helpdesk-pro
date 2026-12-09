# HelpDesk Pro

HelpDesk Pro is an IT ticketing system that lets users submit support tickets, lets technicians and admins triage and resolve them, and keeps everyone in sync with real-time notifications and a stats dashboard.

## Stack

- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS
- **Backend:** Node.js with Express
- **Database:** PostgreSQL with raw SQL via `pg` (no ORM)
- **Real-time:** Socket.io
- **Auth (planned):** JWT stored in an httpOnly cookie

## Getting started

1. Create the database:

   ```sh
   createdb helpdesk
   ```

2. Copy the example environment file and adjust `DATABASE_URL` for your local Postgres if needed:

   ```sh
   cp backend/.env.example backend/.env
   ```

3. Install backend dependencies and run migrations:

   ```sh
   cd backend
   npm install
   npm run migrate
   ```

4. Start the backend in development mode:

   ```sh
   npm run dev
   ```
