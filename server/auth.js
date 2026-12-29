const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { SESSION_DAYS } = require("./constants");
const { writeAudit } = require("./db");
const { httpError } = require("./http");

function hashPassword(password) {
  return bcrypt.hashSync(password, 10);
}

function verifyPassword(password, hash) {
  return bcrypt.compareSync(password, hash);
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    active: Boolean(row.active),
    createdAt: row.created_at,
  };
}

function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  db.prepare(
    "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)"
  ).run(token, userId, expires.toISOString());
  return token;
}

function destroySession(db, token) {
  if (!token) return;
  db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

function getUserByToken(db, token) {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token);

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    destroySession(db, token);
    return null;
  }
  if (!row.active) {
    destroySession(db, token);
    return null;
  }
  return row;
}

function extractToken(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  return null;
}

function authRequired(getDb) {
  return (req, res, next) => {
    const db = typeof getDb === "function" ? getDb() : getDb;
    const token = extractToken(req);
    const user = getUserByToken(db, token);
    if (!user) {
      return res.status(401).json({ error: "Connexion requise." });
    }
    req.user = user;
    req.token = token;
    next();
  };
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "Droits insuffisants." });
    }
    next();
  };
}

function login(db, username, password) {
  const user = db
    .prepare("SELECT * FROM users WHERE username = ? COLLATE NOCASE")
    .get(String(username || "").trim());

  if (!user || !verifyPassword(String(password || ""), user.password_hash)) {
    throw httpError(401, "Identifiant ou mot de passe incorrect.");
  }
  if (!user.active) {
    throw httpError(403, "Ce compte est désactivé.");
  }

  const token = createSession(db, user.id);
  writeAudit(db, user.id, "connexion", { username: user.username });
  return { token, user: publicUser(user) };
}

function countUsers(db) {
  return db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
}

module.exports = {
  hashPassword,
  verifyPassword,
  publicUser,
  createSession,
  destroySession,
  getUserByToken,
  extractToken,
  authRequired,
  requireRoles,
  login,
  countUsers,
};
