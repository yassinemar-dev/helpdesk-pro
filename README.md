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

### Ticket endpoints

All ticket endpoints require authentication (the `token` cookie). A `ticket` object includes `created_by_name` and `assigned_to_name`. Invalid/non-positive ticket ids return `400`; tickets that do not exist or are not visible to the caller return `404 { error: "Ticket not found" }`.

| Method | Path                         | Body / query                                                                 | Responses                                                                 |
| ------ | ---------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| GET    | `/api/tickets`               | Query: `?status=&priority=&page=&limit=` (`page` ≥ 1, `limit` 1–50, default 20) | `200 { tickets, page, limit, total }`, newest first |
| POST   | `/api/tickets`               | `{ title, description, priority? }` (title 1–200 chars, description non-empty, max 5000; priority defaults to `medium`) | `201 { ticket }`; `400 { error }` on invalid input |
| GET    | `/api/tickets/:id`           | —                                                                            | `200 { ticket }`; `404` if not found or not visible |
| PATCH  | `/api/tickets/:id`           | Any of `{ title, description, priority, status }` (role-dependent, see below) | `200 { ticket }`; `400` on invalid values/transitions; `403` on forbidden fields; `404` if not visible |
| POST   | `/api/tickets/:id/assign`    | `{ technicianId? }` — optional when a technician claims a ticket for themselves; required for admins | `200 { ticket }`; `400` if the target is not a technician or the ticket cannot be claimed; `403` for regular users |
| GET    | `/api/tickets/:id/comments`  | —                                                                            | `200 { comments }`, oldest first, each with `user_name` and `user_role`; `404` if the ticket is not visible |
| POST   | `/api/tickets/:id/comments`  | `{ body }` (1–2000 chars)                                                    | `201 { comment }`; `400` on invalid body; `404` if the ticket is not visible |
| DELETE | `/api/tickets/:id`           | — (admin only)                                                               | `204`; `403` for non-admins; `404` if not found |

### Ticket permissions and visibility

Visibility depends on role: regular users only see tickets they created, technicians see tickets assigned to them plus unassigned tickets, and admins see all tickets.

| Action                             | `user`                                  | `technician`                                        | `admin`                          |
| ---------------------------------- | --------------------------------------- | --------------------------------------------------- | -------------------------------- |
| Create ticket                      | Yes                                     | Yes                                                 | Yes                              |
| List / view tickets                | Own only                                | Assigned to me or unassigned                        | All                              |
| Edit title / description / priority | Own ticket, only while `open`          | No                                                  | Any ticket                       |
| Change status                      | Only `resolved → closed` on own ticket  | Only on tickets assigned to me                      | Any ticket                       |
| Assign / claim                     | No                                      | Claim an unassigned `open` ticket for myself (sets `in_progress`) | Assign any ticket to a technician |
| Delete ticket                      | No                                      | No                                                  | Yes                              |
| Read / post comments               | On tickets I can view                   | On tickets I can view                               | On any ticket                    |

### Status transitions

Allowed transitions are `open → in_progress`, `in_progress → resolved`, `resolved → closed`, and `resolved → in_progress` (reopen). Any other status change returns `400`.

### Real-time notifications

The backend also serves Socket.io on the same port (`http://localhost:4000`). Connections are authenticated during the handshake with the same httpOnly `token` cookie used by the HTTP API — there is no token-in-query-param auth. Connect with credentials so the browser sends the cookie; a missing/invalid cookie or unknown user is rejected with `Unauthorized`. On connect, each socket joins its own room `user:{id}`.

When a notification is persisted, it is emitted to that room as a `notification:new` event whose payload is the stored notification row:

```json
{
  "id": 1,
  "user_id": 7,
  "type": "ticket_created",
  "ticket_id": 42,
  "message": "New ticket: Printer broken",
  "read_at": null,
  "created_at": "2026-01-01T00:00:00.000Z"
}
```

Notifications are stored in the database first, so events missed while offline remain available via the REST endpoints below. The actor who triggered an event never receives their own notification.

| Type                     | Trigger              | Recipients                     | Message                                            |
| ------------------------ | -------------------- | ------------------------------ | -------------------------------------------------- |
| `ticket_created`         | Ticket created       | All technicians and admins     | `New ticket: <title>`                              |
| `ticket_assigned`        | Ticket claimed/assigned | Ticket creator and assignee | `Ticket assigned to <assignee name>`               |
| `ticket_status_changed`  | Ticket status changed | Ticket creator and assignee   | `Ticket status changed from <old> to <new>`        |
| `ticket_comment`         | Comment added        | Ticket creator and assignee   | `New comment on ticket <id>: <title>`              |

Notification endpoints (all require authentication):

| Method | Path                            | Body / query                                          | Responses                                                                 |
| ------ | ------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------- |
| GET    | `/api/notifications`            | Query: `?unread=true&page=&limit=` (`limit` max 50)   | `200 { notifications, page, limit, unreadCount }`, newest first          |
| POST   | `/api/notifications/:id/read`   | —                                                     | `204`; `404` if the notification is not yours; `400` on invalid id        |
| POST   | `/api/notifications/read-all`   | —                                                     | `204`                                                                       |

### Creating an admin

```sh
cd backend
npm run create-admin -- "Admin Name" admin@example.com password
```

This creates an `admin` user, or promotes the existing account with that email to `admin` (and updates its name and password). The password is never printed.
