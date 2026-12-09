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

## API

The backend runs on `http://localhost:4000` by default. Authentication uses a JWT stored in an httpOnly cookie named `token`, set by register and login.

### Authentication endpoints

| Method | Path              | Auth           | Body                             | Responses                                                                 |
| ------ | ----------------- | -------------- | -------------------------------- | ------------------------------------------------------------------------- |
| POST   | `/api/auth/register` | No             | `{ name, email, password }`      | `201 { user }` and sets the auth cookie; `400 { error }` on invalid input; `409 { error: "Email already registered" }` on duplicate email |
| POST   | `/api/auth/login`    | No             | `{ email, password }`            | `200 { user }` and sets the auth cookie; `401 { error: "Invalid email or password" }` |
| POST   | `/api/auth/logout`   | No             | —                                | `204`, clears the auth cookie                                             |
| GET    | `/api/auth/me`       | Yes (cookie)   | —                                | `200 { user }`; `401 { error: "Unauthorized" }` without a valid cookie   |

A `user` object is `{ id, name, email, role }` and never includes the password hash. Registration rules: name required (max 100 chars), email must be valid (stored trimmed and lowercased), password 8–72 characters. New accounts always get the `user` role.

### Creating an admin

```sh
cd backend
npm run create-admin -- "Admin Name" admin@example.com password
```

This creates an `admin` user, or promotes the existing account with that email to `admin` (and updates its name and password). The password is never printed.
