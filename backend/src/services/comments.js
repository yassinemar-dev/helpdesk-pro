const pool = require("../db");
const { HttpError } = require("../utils/http-error");
const ticketsService = require("./tickets");

const COMMENT_SELECT = `
  SELECT
    c.id,
    c.ticket_id,
    c.user_id,
    c.body,
    c.created_at,
    u.name AS user_name,
    u.role AS user_role
  FROM comments c
  JOIN users u ON u.id = c.user_id
`;

async function getVisibleTicketOrThrow(user, ticketId) {
  const ticket = await ticketsService.getTicket(user, ticketId);
  if (!ticket) {
    throw new HttpError(404, "Ticket not found");
  }
  return ticket;
}

function validateBody(body) {
  if (typeof body !== "string" || body.trim() === "") {
    throw new HttpError(400, "body is required");
  }
  if (body.length > 2000) {
    throw new HttpError(400, "body must be at most 2000 characters");
  }
  return body;
}

async function listComments(user, ticketId) {
  await getVisibleTicketOrThrow(user, ticketId);

  const { rows } = await pool.query(
    `${COMMENT_SELECT}
     WHERE c.ticket_id = $1
     ORDER BY c.created_at ASC, c.id ASC`,
    [ticketId]
  );

  return rows;
}

async function createComment(user, ticketId, { body } = {}) {
  await getVisibleTicketOrThrow(user, ticketId);
  const validatedBody = validateBody(body);

  const { rows } = await pool.query(
    "INSERT INTO comments (ticket_id, user_id, body) VALUES ($1, $2, $3) RETURNING id",
    [ticketId, user.id, validatedBody]
  );

  const { rows: commentRows } = await pool.query(
    `${COMMENT_SELECT} WHERE c.id = $1`,
    [rows[0].id]
  );

  return commentRows[0];
}

module.exports = {
  listComments,
  createComment,
};
