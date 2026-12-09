const express = require("express");

const { HttpError } = require("../utils/http-error");
const { requireAuth } = require("../middleware/auth");
const notificationsService = require("../services/notifications");

const router = express.Router();

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function parseNotificationId(req) {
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
    const result = await notificationsService.listNotifications(req.user.id, {
      unreadOnly: req.query.unread,
      page: req.query.page,
      limit: req.query.limit,
    });
    return res.status(200).json(result);
  })
);

router.post(
  "/read-all",
  asyncHandler(async (req, res) => {
    await notificationsService.markAllRead(req.user.id);
    return res.status(204).send();
  })
);

router.post(
  "/:id/read",
  asyncHandler(async (req, res) => {
    const id = parseNotificationId(req);
    await notificationsService.markRead(req.user.id, id);
    return res.status(204).send();
  })
);

module.exports = router;
