const express = require("express");

const { HttpError } = require("../utils/http-error");
const { requireAuth, requireRole } = require("../middleware/auth");
const ticketsService = require("../services/tickets");
const commentsService = require("../services/comments");

const router = express.Router();

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function parseTicketId(req) {
  const raw = req.params.id;
  if (!/^\d+$/.test(raw)) {
    throw new HttpError(400, "id must be a positive integer");
  }
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) {
    throw new HttpError(400, "id must be a positive integer");
  }
  return id;
}

router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { status, priority, page, limit } = req.query;
    const result = await ticketsService.listTickets(req.user, {
      status,
      priority,
      page,
      limit,
    });
    return res.status(200).json(result);
  })
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const { title, description, priority } = req.body || {};
    const ticket = await ticketsService.createTicket(req.user, {
      title,
      description,
      priority,
    });
    return res.status(201).json({ ticket });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = parseTicketId(req);
    const ticket = await ticketsService.getTicket(req.user, id);
    if (!ticket) {
      throw new HttpError(404, "Ticket not found");
    }
    return res.status(200).json({ ticket });
  })
);

router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = parseTicketId(req);
    const ticket = await ticketsService.updateTicket(req.user, id, req.body || {});
    return res.status(200).json({ ticket });
  })
);

router.post(
  "/:id/assign",
  asyncHandler(async (req, res) => {
    const id = parseTicketId(req);
    const { technicianId } = req.body || {};
    const ticket = await ticketsService.assignTicket(req.user, id, technicianId);
    return res.status(200).json({ ticket });
  })
);

router.get(
  "/:id/comments",
  asyncHandler(async (req, res) => {
    const id = parseTicketId(req);
    const comments = await commentsService.listComments(req.user, id);
    return res.status(200).json({ comments });
  })
);

router.post(
  "/:id/comments",
  asyncHandler(async (req, res) => {
    const id = parseTicketId(req);
    const { body } = req.body || {};
    const comment = await commentsService.createComment(req.user, id, { body });
    return res.status(201).json({ comment });
  })
);

router.delete(
  "/:id",
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const id = parseTicketId(req);
    await ticketsService.deleteTicket(req.user, id);
    return res.status(204).send();
  })
);

module.exports = router;
