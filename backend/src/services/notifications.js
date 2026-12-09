const pool = require("../db");
const { HttpError } = require("../utils/http-error");
const { getIo } = require("../realtime/socket");

function normalizeUserIds(userIds, actorId) {
  const seen = new Set();
  const result = [];

  for (const rawId of userIds || []) {
    if (rawId === null || rawId === undefined) continue;
    const id = Number(rawId);
    if (!Number.isInteger(id) || id < 1) continue;
    if (actorId !== undefined && actorId !== null && id === Number(actorId)) {
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }

  return result;
}

async function notifyUsers(userIds, { type, ticketId, message } = {}, actorId) {
  try {
    const recipientIds = normalizeUserIds(userIds, actorId);

    if (recipientIds.length === 0) {
      return [];
    }

    const params = [];
    const valueTuples = recipientIds.map((userId) => {
      params.push(userId, type, ticketId ?? null, message);
      const base = params.length - 3;
      return `($${base}, $${base + 1}, $${base + 2}, $${base + 3})`;
    });

    const { rows } = await pool.query(
      `INSERT INTO notifications (user_id, type, ticket_id, message)
       VALUES ${valueTuples.join(", ")}
       RETURNING id, user_id, type, ticket_id, message, read_at, created_at`,
      params
    );

    const io = getIo();
    if (io) {
      for (const row of rows) {
        io.to(`user:${row.user_id}`).emit("notification:new", row);
      }
    }

    return rows;
  } catch (err) {
    console.error("Failed to send notifications:", err);
    return [];
  }
}

async function staffIds() {
  const { rows } = await pool.query(
    "SELECT id FROM users WHERE role IN ('technician', 'admin')"
  );
  return rows.map((row) => row.id);
}

function ticketRecipientIds(ticket) {
  if (!ticket) return [];
  return [ticket.created_by, ticket.assigned_to].filter(
    (id) => id !== null && id !== undefined
  );
}

const creatorAndAssigneeIds = ticketRecipientIds;

function parsePagination(pageInput, limitInput) {
  const page =
    pageInput === undefined || pageInput === null || pageInput === ""
      ? 1
      : Number(pageInput);
  let limit =
    limitInput === undefined || limitInput === null || limitInput === ""
      ? 20
      : Number(limitInput);

  if (!Number.isInteger(page) || page < 1) {
    throw new HttpError(400, "page must be a positive integer");
  }
  if (!Number.isInteger(limit) || limit < 1) {
    throw new HttpError(400, "limit must be a positive integer");
  }
  if (limit > 50) limit = 50;

  return { page, limit, offset: (page - 1) * limit };
}

function isUnreadOnly(value) {
  return value === true || value === "true" || value === "1";
}

async function listNotifications(
  userId,
  { unreadOnly, page, limit } = {}
) {
  const { page: pageNum, limit: limitNum, offset } = parsePagination(
    page,
    limit
  );

  const conditions = ["user_id = $1"];
  const params = [userId];

  if (isUnreadOnly(unreadOnly)) {
    conditions.push("read_at IS NULL");
  }

  const whereClause = `WHERE ${conditions.join(" AND ")}`;

  const { rows: unreadRows } = await pool.query(
    "SELECT COUNT(*)::int AS unread_count FROM notifications WHERE user_id = $1 AND read_at IS NULL",
    [userId]
  );
  const unreadCount = unreadRows[0].unread_count;

  const listParams = [...params, limitNum, offset];
  const { rows } = await pool.query(
    `SELECT id, user_id, type, ticket_id, message, read_at, created_at
     FROM notifications
     ${whereClause}
     ORDER BY created_at DESC, id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return { notifications: rows, page: pageNum, limit: limitNum, unreadCount };
}

async function markRead(userId, id) {
  const { rows } = await pool.query(
    "SELECT id FROM notifications WHERE id = $1 AND user_id = $2",
    [id, userId]
  );

  if (rows.length === 0) {
    throw new HttpError(404, "Notification not found");
  }

  await pool.query(
    "UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL",
    [id, userId]
  );

  return true;
}

async function markAllRead(userId) {
  const result = await pool.query(
    "UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL",
    [userId]
  );
  return result.rowCount;
}

module.exports = {
  notifyUsers,
  staffIds,
  ticketRecipientIds,
  creatorAndAssigneeIds,
  listNotifications,
  markRead,
  markAllRead,
};
