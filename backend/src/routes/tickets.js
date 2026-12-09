const express = require("express");

const { HttpError } = require("../utils/http-error");
const { requireAuth, requireRole } = require("../middleware/auth");
const ticketsService = require("../services/tickets");
const commentsService = require("../services/comments");
const notificationsService = require("../services/notifications");

const router = express.Router();

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

async function notifySafely(recipientIdsOrFactory, payload, actorId) {
  try {
    const recipientIds =
      typeof recipientIdsOrFactory === "function"
        ? await recipientIdsOrFactory()
        : recipientIdsOrFactory;
    await notificationsService.notifyUsers(recipientIds, payload, actorId);
  } catch (err) {
    console.error("Failed to send notification:", err);
  }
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
    await notifySafely(
      () => notificationsService.staffIds(),
      {
        type: "ticket_created",
        ticketId: ticket.id,
        message: `New ticket: ${ticket.title}`,
      },
      req.user.id
    );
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
    const previousTicket = await ticketsService.getTicket(req.user, id);
    const ticket = await ticketsService.updateTicket(req.user, id, req.body || {});
    if (previousTicket && ticket.status !== previousTicket.status) {
      await notifySafely(
        notificationsService.ticketRecipientIds(ticket),
        {
          type: "ticket_status_changed",
          ticketId: ticket.id,
          message: `Ticket status changed from ${previousTicket.status} to ${ticket.status}`,
        },
        req.user.id
      );
    }
    return res.status(200).json({ ticket });
  })
);

router.post(
  "/:id/assign",
  asyncHandler(async (req, res) => {
    const id = parseTicketId(req);
    const { technicianId } = req.body || {};
    const ticket = await ticketsService.assignTicket(req.user, id, technicianId);
    await notifySafely(
      notificationsService.ticketRecipientIds(ticket),
      {
        type: "ticket_assigned",
        ticketId: ticket.id,
        message: `Ticket assigned to ${ticket.assigned_to_name}`,
      },
      req.user.id
    );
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
    try {
      const ticket = await ticketsService.getTicket(req.user, id);
      if (ticket) {
        await notifySafely(
          notificationsService.ticketRecipientIds(ticket),
          {
            type: "ticket_comment",
            ticketId: ticket.id,
            message: `New comment on ticket ${ticket.id}: ${ticket.title}`,
          },
          req.user.id
        );
      }
    } catch (err) {
      console.error("Failed to send notification:", err);
    }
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
