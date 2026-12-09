const pool = require("../db");
const { HttpError } = require("../utils/http-error");

const TICKET_STATUSES = ["open", "in_progress", "resolved", "closed"];
const TICKET_PRIORITIES = ["low", "medium", "high", "critical"];

const ALLOWED_TRANSITIONS = {
  open: ["in_progress"],
  in_progress: ["resolved"],
  resolved: ["closed", "in_progress"],
  closed: [],
};

const TICKET_SELECT = `
  SELECT
    t.id,
    t.title,
    t.description,
    t.priority,
    t.status,
    t.created_by,
    t.assigned_to,
    t.created_at,
    t.updated_at,
    creator.name AS created_by_name,
    assignee.name AS assigned_to_name
  FROM tickets t
  JOIN users creator ON creator.id = t.created_by
  LEFT JOIN users assignee ON assignee.id = t.assigned_to
`;

const UPDATABLE_FIELDS = ["title", "description", "priority", "status"];

function buildVisibilityCondition(user, params, alias = "t") {
  if (!user || typeof user.id !== "number") {
    throw new HttpError(403, "Forbidden");
  }

  if (user.role === "admin") {
    return null;
  }

  if (user.role === "user") {
    params.push(user.id);
    return `${alias}.created_by = $${params.length}`;
  }

  if (user.role === "technician") {
    params.push(user.id);
    return `(${alias}.assigned_to = $${params.length} OR ${alias}.assigned_to IS NULL)`;
  }

  throw new HttpError(403, "Forbidden");
}

function assertValidTicketId(id) {
  if (!Number.isInteger(id) || id < 1) {
    throw new HttpError(400, "id must be a positive integer");
  }
}

function validateTitle(title) {
  if (typeof title !== "string" || title.trim() === "") {
    throw new HttpError(400, "title is required");
  }
  const trimmed = title.trim();
  if (trimmed.length > 200) {
    throw new HttpError(400, "title must be at most 200 characters");
  }
  return trimmed;
}

function validateDescription(description) {
  if (typeof description !== "string" || description.trim() === "") {
    throw new HttpError(400, "description is required");
  }
  if (description.length > 5000) {
    throw new HttpError(400, "description must be at most 5000 characters");
  }
  return description;
}

function validatePriority(priority) {
  if (!TICKET_PRIORITIES.includes(priority)) {
    throw new HttpError(
      400,
      `priority must be one of: ${TICKET_PRIORITIES.join(", ")}`
    );
  }
  return priority;
}

function validateStatus(status) {
  if (!TICKET_STATUSES.includes(status)) {
    throw new HttpError(
      400,
      `status must be one of: ${TICKET_STATUSES.join(", ")}`
    );
  }
  return status;
}

function parsePagination(pageInput, limitInput) {
  const page = pageInput === undefined || pageInput === null || pageInput === "" ? 1 : Number(pageInput);
  const limit =
    limitInput === undefined || limitInput === null || limitInput === ""
      ? 20
      : Number(limitInput);

  if (!Number.isInteger(page) || page < 1) {
    throw new HttpError(400, "page must be a positive integer");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new HttpError(400, "limit must be between 1 and 50");
  }

  return { page, limit, offset: (page - 1) * limit };
}

async function getTicketById(id) {
  const { rows } = await pool.query(`${TICKET_SELECT} WHERE t.id = $1`, [id]);
  return rows[0] || null;
}

async function listTickets(user, { status, priority, page, limit } = {}) {
  const conditions = [];
  const params = [];

  const visibility = buildVisibilityCondition(user, params);
  if (visibility) conditions.push(visibility);

  if (status !== undefined && status !== null && status !== "") {
    validateStatus(status);
    params.push(status);
    conditions.push(`t.status = $${params.length}`);
  }

  if (priority !== undefined && priority !== null && priority !== "") {
    validatePriority(priority);
    params.push(priority);
    conditions.push(`t.priority = $${params.length}`);
  }

  const { page: pageNum, limit: limitNum, offset } = parsePagination(page, limit);

  const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total FROM tickets t ${whereClause}`,
    params
  );
  const total = countResult.rows[0].total;

  const listParams = [...params, limitNum, offset];
  const { rows } = await pool.query(
    `${TICKET_SELECT} ${whereClause}
     ORDER BY t.created_at DESC, t.id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return { tickets: rows, page: pageNum, limit: limitNum, total };
}

async function getTicket(user, id) {
  assertValidTicketId(id);

  const params = [];
  const visibility = buildVisibilityCondition(user, params);
  const conditions = [];
  if (visibility) conditions.push(visibility);

  params.push(id);
  conditions.push(`t.id = $${params.length}`);

  const { rows } = await pool.query(
    `${TICKET_SELECT} WHERE ${conditions.join(" AND ")}`,
    params
  );
  return rows[0] || null;
}

async function createTicket(user, { title, description, priority } = {}) {
  const validatedTitle = validateTitle(title);
  const validatedDescription = validateDescription(description);
  const validatedPriority =
    priority === undefined || priority === null || priority === ""
      ? "medium"
      : validatePriority(priority);

  const { rows } = await pool.query(
    `INSERT INTO tickets (title, description, priority, status, created_by)
     VALUES ($1, $2, $3, 'open', $4)
     RETURNING id`,
    [validatedTitle, validatedDescription, validatedPriority, user.id]
  );

  return getTicketById(rows[0].id);
}

async function updateTicket(user, id, patch) {
  assertValidTicketId(id);

  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw new HttpError(400, "patch must be an object");
  }

  const keys = Object.keys(patch);
  if (keys.length === 0) {
    throw new HttpError(400, "No fields to update");
  }

  const ticket = await getTicket(user, id);
  if (!ticket) {
    throw new HttpError(404, "Ticket not found");
  }

  const unknownFields = keys.filter((key) => !UPDATABLE_FIELDS.includes(key));
  if (unknownFields.length > 0) {
    throw new HttpError(403, `Forbidden field(s): ${unknownFields.join(", ")}`);
  }

  if (user.role === "technician") {
    if (ticket.assigned_to !== user.id) {
      throw new HttpError(
        403,
        "Technicians can only update tickets assigned to them"
      );
    }
    const forbiddenFields = keys.filter((key) => key !== "status");
    if (forbiddenFields.length > 0) {
      throw new HttpError(
        403,
        `Forbidden field(s): ${forbiddenFields.join(", ")}`
      );
    }
  }

  // Validate values (400) before role-conditional restrictions (403).
  const validated = {};
  if ("title" in patch) validated.title = validateTitle(patch.title);
  if ("description" in patch) {
    validated.description = validateDescription(patch.description);
  }
  if ("priority" in patch) validated.priority = validatePriority(patch.priority);
  if ("status" in patch) validated.status = validateStatus(patch.status);

  if (user.role === "user") {
    const editingFields = ["title", "description", "priority"].filter(
      (field) => field in validated
    );
    if (editingFields.length > 0 && ticket.status !== "open") {
      throw new HttpError(
        403,
        "Users can only edit title, description and priority while the ticket is open"
      );
    }
    if (
      "status" in validated &&
      !(validated.status === "closed" && ticket.status === "resolved")
    ) {
      throw new HttpError(
        403,
        "Users can only close a ticket that is resolved"
      );
    }
  }

  if ("status" in validated) {
    const allowed = ALLOWED_TRANSITIONS[ticket.status] || [];
    if (!allowed.includes(validated.status)) {
      throw new HttpError(
        400,
        `Invalid status transition from '${ticket.status}' to '${validated.status}'`
      );
    }
  }

  const assignments = [];
  const params = [];
  for (const field of UPDATABLE_FIELDS) {
    if (field in validated) {
      params.push(validated[field]);
      assignments.push(`${field} = $${params.length}`);
    }
  }
  params.push(id);

  await pool.query(
    `UPDATE tickets SET ${assignments.join(", ")} WHERE id = $${params.length}`,
    params
  );

  return getTicketById(id);
}

async function assignTicket(user, id, technicianId) {
  assertValidTicketId(id);

  const ticket = await getTicket(user, id);
  if (!ticket) {
    throw new HttpError(404, "Ticket not found");
  }

  if (user.role === "technician") {
    if (
      technicianId !== undefined &&
      technicianId !== null &&
      technicianId !== "" &&
      Number(technicianId) !== user.id
    ) {
      throw new HttpError(
        403,
        "Technicians can only claim tickets for themselves"
      );
    }

    if (ticket.assigned_to !== null || ticket.status !== "open") {
      throw new HttpError(
        400,
        "Only an unassigned open ticket can be claimed"
      );
    }

    await pool.query(
      "UPDATE tickets SET assigned_to = $1, status = 'in_progress' WHERE id = $2",
      [user.id, id]
    );

    return getTicketById(id);
  }

  if (user.role === "admin") {
    if (
      technicianId === undefined ||
      technicianId === null ||
      technicianId === "" ||
      !Number.isInteger(Number(technicianId)) ||
      Number(technicianId) < 1
    ) {
      throw new HttpError(400, "technicianId is required");
    }

    const targetId = Number(technicianId);
    const { rows } = await pool.query("SELECT id, role FROM users WHERE id = $1", [
      targetId,
    ]);

    if (rows.length === 0 || rows[0].role !== "technician") {
      throw new HttpError(400, "technicianId must refer to a technician");
    }

    await pool.query("UPDATE tickets SET assigned_to = $1 WHERE id = $2", [
      targetId,
      id,
    ]);

    return getTicketById(id);
  }

  throw new HttpError(403, "Only technicians and admins can assign tickets");
}

async function deleteTicket(user, id) {
  assertValidTicketId(id);

  if (user.role !== "admin") {
    throw new HttpError(403, "Forbidden");
  }

  const ticket = await getTicketById(id);
  if (!ticket) {
    throw new HttpError(404, "Ticket not found");
  }

  await pool.query("DELETE FROM tickets WHERE id = $1", [id]);
  return true;
}

module.exports = {
  HttpError,
  TICKET_STATUSES,
  TICKET_PRIORITIES,
  ALLOWED_TRANSITIONS,
  buildVisibilityCondition,
  getTicketById,
  listTickets,
  getTicket,
  createTicket,
  updateTicket,
  assignTicket,
  deleteTicket,
};
