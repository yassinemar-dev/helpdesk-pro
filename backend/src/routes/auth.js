const express = require("express");
const bcrypt = require("bcrypt");

const pool = require("../db");
const { signToken } = require("../utils/jwt");
const { setAuthCookie, clearAuthCookie } = require("../utils/cookie");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// Compared against when the email is unknown so login timing does not
// reveal whether an account exists.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(
  "dummy-password-that-never-matches",
  12
);

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body || {};

  if (typeof name !== "string" || name.trim() === "") {
    return res.status(400).json({ error: "Name is required" });
  }
  const trimmedName = name.trim();
  if (trimmedName.length > 100) {
    return res
      .status(400)
      .json({ error: "Name must be at most 100 characters" });
  }

  if (typeof email !== "string" || email.trim() === "") {
    return res.status(400).json({ error: "Email is required" });
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ error: "A valid email is required" });
  }

  if (typeof password !== "string" || password.length < 8) {
    return res
      .status(400)
      .json({ error: "Password must be at least 8 characters" });
  }
  if (password.length > 72) {
    return res
      .status(400)
      .json({ error: "Password must be at most 72 characters" });
  }

  const passwordHash = await bcrypt.hash(password, 12);

  let user;
  try {
    const { rows } = await pool.query(
      "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'user') RETURNING id, name, email, role",
      [trimmedName, normalizedEmail, passwordHash]
    );
    user = rows[0];
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "Email already registered" });
    }
    throw err;
  }

  setAuthCookie(res, signToken(user.id));
  return res.status(201).json({ user: toPublicUser(user) });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};

  const normalizedEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";
  const candidatePassword = typeof password === "string" ? password : "";

  const { rows } = await pool.query(
    "SELECT id, name, email, role, password_hash FROM users WHERE email = $1",
    [normalizedEmail]
  );
  const user = rows[0];

  const hashToCompare = user ? user.password_hash : DUMMY_PASSWORD_HASH;
  const passwordMatches = await bcrypt.compare(
    candidatePassword,
    hashToCompare
  );

  if (!user || !passwordMatches) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  setAuthCookie(res, signToken(user.id));
  return res.status(200).json({ user: toPublicUser(user) });
});

const logout = asyncHandler(async (_req, res) => {
  clearAuthCookie(res);
  return res.status(204).send();
});

const me = asyncHandler(async (req, res) => {
  return res.status(200).json({ user: toPublicUser(req.user) });
});

router.post("/register", register);
router.post("/login", login);
router.post("/logout", logout);
router.get("/me", requireAuth, me);

module.exports = router;
