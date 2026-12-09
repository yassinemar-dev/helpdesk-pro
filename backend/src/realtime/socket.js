const { Server } = require("socket.io");
const cookie = require("cookie");

const pool = require("../db");
const { verifyToken } = require("../utils/jwt");

let io = null;

async function socketAuth(socket, next) {
  try {
    const cookieHeader = socket.handshake.headers.cookie;
    if (!cookieHeader) {
      throw new Error("Unauthorized");
    }

    const parseCookie =
      typeof cookie.parseCookie === "function"
        ? cookie.parseCookie
        : cookie.parse;
    const cookies = parseCookie(cookieHeader);
    const token = cookies.token;
    if (!token) {
      throw new Error("Unauthorized");
    }

    const payload = verifyToken(token);

    const { rows } = await pool.query(
      "SELECT id, name, email, role FROM users WHERE id = $1",
      [payload.sub]
    );

    if (rows.length === 0) {
      throw new Error("Unauthorized");
    }

    socket.data.user = rows[0];
    return next();
  } catch (err) {
    return next(new Error("Unauthorized"));
  }
}

function initSocket(httpServer) {
  if (io) {
    return io;
  }

  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || "http://localhost:3000",
      credentials: true,
    },
  });

  io.use(socketAuth);

  io.on("connection", (socket) => {
    const userId = socket.data.user.id;
    socket.join(`user:${userId}`);
    console.log(`Socket connected: user ${userId}`);

    socket.on("disconnect", () => {
      console.log(`Socket disconnected: user ${userId}`);
    });
  });

  return io;
}

function getIo() {
  return io;
}

module.exports = { initSocket, getIo };
