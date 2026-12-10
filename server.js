#!/usr/bin/env node
/**
 * Static portfolio server with a private dev dashboard.
 *
 * No dependencies. Node 18 or newer.
 *
 *   npm start                    start on http://127.0.0.1:8787
 *   node tools/init-env.js "pw"  write .env with a new password hash
 *
 * The user name and the password hash live only in .env on this machine.
 * They are never sent to a browser and never written into a page.
 */
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = __dirname;
const DATA_FILE = path.join(ROOT, "data", "dashboard.json");

const SESSION_COOKIE = "opal_sid";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 6;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000;
const MAX_BODY_BYTES = 8 * 1024;

/* --------------------------------------------------------------------------
   Config
   -------------------------------------------------------------------------- */
function loadEnv(file) {
  let raw;

  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    return;
  }

  raw.split(/\r?\n/).forEach((line) => {
    const text = line.trim();
    if (!text || text.startsWith("#")) return;

    const at = text.indexOf("=");
    if (at < 1) return;

    const key = text.slice(0, at).trim();
    let value = text.slice(at + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    // An empty variable in the shell must not hide the value in .env.
    if (!process.env[key]) {
      process.env[key] = value;
    }
  });
}

loadEnv(path.join(ROOT, ".env"));

const PORT = Number(process.env.PORT) || 8787;
const HOST = (process.env.HOST || "").trim() || "127.0.0.1";
const DEV_USER = (process.env.DEV_USER || "").trim();
const DEV_PASSWORD_HASH = (process.env.DEV_PASSWORD_HASH || "").trim();
const SESSION_SECRET = (process.env.SESSION_SECRET || "").trim();

const hasLogin = Boolean(DEV_USER && DEV_PASSWORD_HASH) && DEV_PASSWORD_HASH.startsWith("scrypt$");

/* --------------------------------------------------------------------------
   Sessions and attempt limits (memory only)
   -------------------------------------------------------------------------- */
const sessions = new Map();
const attempts = new Map();

function newSessionId() {
  const random = crypto.randomBytes(32).toString("hex");
  return crypto.createHmac("sha256", SESSION_SECRET || "no-secret").update(random).digest("hex");
}

function createSession() {
  const id = newSessionId();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  sessions.set(id, { user: DEV_USER, expiresAt });
  return { id, expiresAt };
}

function getSession(req) {
  const cookies = parseCookies(req);
  const id = cookies[SESSION_COOKIE];
  if (!id) return null;

  const session = sessions.get(id);
  if (!session) return null;

  if (session.expiresAt < Date.now()) {
    sessions.delete(id);
    return null;
  }

  return { id, ...session };
}

function endSession(req, res) {
  const session = getSession(req);
  if (session) sessions.delete(session.id);
  res.setHeader("Set-Cookie", cookie("", 0));
}

function parseCookies(req) {
  const header = req.headers.cookie;
  const out = {};

  if (!header) return out;

  header.split(";").forEach((part) => {
    const at = part.indexOf("=");
    if (at < 1) return;
    out[part.slice(0, at).trim()] = decodeURIComponent(part.slice(at + 1).trim());
  });

  return out;
}

function cookie(value, maxAgeSeconds, secure) {
  const parts = [
    `${SESSION_COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${maxAgeSeconds}`
  ];

  if (secure) parts.push("Secure");

  return parts.join("; ");
}

function isSecure(req) {
  return Boolean(req.socket.encrypted) || req.headers["x-forwarded-proto"] === "https";
}

/* --------------------------------------------------------------------------
   Password check
   -------------------------------------------------------------------------- */
function verifyPassword(password) {
  const parts = DEV_PASSWORD_HASH.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;

  const expected = Buffer.from(parts[2], "hex");
  if (!parts[1] || expected.length === 0) return false;

  let actual;

  try {
    actual = crypto.scryptSync(password, Buffer.from(parts[1], "hex"), expected.length);
  } catch {
    return false;
  }

  return crypto.timingSafeEqual(actual, expected);
}

function sameText(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  const size = Math.max(left.length, right.length);
  const paddedLeft = Buffer.alloc(size);
  const paddedRight = Buffer.alloc(size);

  left.copy(paddedLeft);
  right.copy(paddedRight);

  return crypto.timingSafeEqual(paddedLeft, paddedRight) && left.length === right.length;
}

function tooManyAttempts(ip) {
  const record = attempts.get(ip);
  if (!record) return false;

  if (record.resetAt < Date.now()) {
    attempts.delete(ip);
    return false;
  }

  return record.count >= MAX_ATTEMPTS;
}

function noteFailedAttempt(ip) {
  const now = Date.now();
  const record = attempts.get(ip);

  if (!record || record.resetAt < now) {
    attempts.set(ip, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS });
    return;
  }

  record.count += 1;
}

/* --------------------------------------------------------------------------
   Helpers
   -------------------------------------------------------------------------- */
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8"
};

const BLOCKED_DIRS = ["data", "tools", "node_modules", ".git", ".freebuff", ".cloud-attachments"];
const BLOCKED_FILES = [
  "server.js",
  ".env",
  ".env.example",
  "package.json",
  "package-lock.json",
  "README.md",
  ".gitignore"
];

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
    "X-Content-Type-Options": "nosniff"
  });
  res.end(body);
}

function redirect(res, location) {
  res.writeHead(302, { Location: location, "Cache-Control": "no-store" });
  res.end();
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    req.on("data", (chunk) => {
      size += chunk.length;

      if (size > MAX_BODY_BYTES) {
        reject(new Error("too large"));
        req.destroy();
        return;
      }

      chunks.push(chunk);
    });

    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text) return resolve({});

      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error("bad json"));
      }
    });

    req.on("error", reject);
  });
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;

  let host;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }

  return host === req.headers.host;
}

async function readProjects() {
  const raw = await fsp.readFile(DATA_FILE, "utf8");
  const data = JSON.parse(raw);

  if (!data || !Array.isArray(data.projects)) {
    throw new Error("bad data file");
  }

  return data;
}

async function writeProjects(data) {
  const tmp = `${DATA_FILE}.${process.pid}.tmp`;
  await fsp.mkdir(path.dirname(DATA_FILE), { recursive: true });
  await fsp.writeFile(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  await fsp.rename(tmp, DATA_FILE);
}

async function serveFile(req, res, relative, options) {
  const settings = options || {};
  const target = path.join(ROOT, relative);
  const resolved = path.resolve(target);

  if (!resolved.startsWith(path.resolve(ROOT) + path.sep)) {
    return sendJson(res, 404, { error: "Not found" });
  }

  let stat;

  try {
    stat = await fsp.stat(resolved);
  } catch {
    return sendJson(res, 404, { error: "Not found" });
  }

  if (!stat.isFile()) {
    return sendJson(res, 404, { error: "Not found" });
  }

  const extension = path.extname(resolved).toLowerCase();
  const type = MIME[extension] || "application/octet-stream";

  // Pages, styles and scripts always come fresh, so an edit shows at once.
  const noCache = settings.noStore || [".html", ".css", ".js"].includes(extension);

  res.writeHead(200, {
    "Content-Type": type,
    "Content-Length": stat.size,
    "Cache-Control": noCache ? "no-store" : "public, max-age=3600",
    "X-Content-Type-Options": "nosniff"
  });

  if (req.method === "HEAD") {
    return res.end();
  }

  fs.createReadStream(resolved)
    .on("error", () => res.destroy())
    .pipe(res);
}

/* --------------------------------------------------------------------------
   API
   -------------------------------------------------------------------------- */
async function handleApi(req, res, url) {
  const route = url.pathname;

  if (route === "/api/session" && req.method === "GET") {
    const session = getSession(req);
    return sendJson(res, 200, {
      signedIn: Boolean(session),
      user: session ? session.user : null,
      serverReady: hasLogin
    });
  }

  if (route === "/api/login" && req.method === "POST") {
    if (!sameOrigin(req)) return sendJson(res, 403, { error: "Bad origin." });

    const ip = req.socket.remoteAddress || "unknown";

    if (tooManyAttempts(ip)) {
      return sendJson(res, 429, { error: "Too many tries. Wait ten minutes." });
    }

    if (!hasLogin) {
      return sendJson(res, 503, {
        error: "No login is set up on this server. Run: node tools/init-env.js \"<password>\""
      });
    }

    let body;

    try {
      body = await readBody(req);
    } catch {
      return sendJson(res, 400, { error: "Bad request." });
    }

    const user = String(body.username || "").trim();
    const password = String(body.password || "");

    const userOk = sameText(user, DEV_USER);
    const passOk = verifyPassword(password);
    const ok = userOk && passOk && password.length > 0;

    if (!ok) {
      noteFailedAttempt(ip);
      attempts.set(ip, attempts.get(ip) || { count: 0, resetAt: Date.now() });
      return sendJson(res, 401, { error: "Wrong user or password." });
    }

    attempts.delete(ip);
    const session = createSession();

    res.setHeader(
      "Set-Cookie",
      cookie(session.id, Math.floor(SESSION_TTL_MS / 1000), isSecure(req))
    );

    return sendJson(res, 200, { signedIn: true, user: session.user });
  }

  if (route === "/api/logout" && req.method === "POST") {
    if (!sameOrigin(req)) return sendJson(res, 403, { error: "Bad origin." });
    endSession(req, res);
    return sendJson(res, 200, { signedIn: false });
  }

  const session = getSession(req);

  if (!session) {
    return sendJson(res, 401, { error: "Sign in first." });
  }

  if (route === "/api/projects" && req.method === "GET") {
    try {
      const data = await readProjects();
      return sendJson(res, 200, { projects: data.projects });
    } catch {
      return sendJson(res, 500, { error: "Cannot read project data." });
    }
  }

  const match = route.match(/^\/api\/projects\/([A-Za-z0-9_-]{1,40})$/);

  if (match && (req.method === "PATCH" || req.method === "PUT")) {
    if (!sameOrigin(req)) return sendJson(res, 403, { error: "Bad origin." });

    let body;

    try {
      body = await readBody(req);
    } catch {
      return sendJson(res, 400, { error: "Bad request." });
    }

    const status = String(body.status || "").trim();
    const note = String(body.note || "");

    if (status.length > 40) return sendJson(res, 400, { error: "Status is too long." });
    if (note.length > 2000) return sendJson(res, 400, { error: "Note is longer than 2000 characters." });

    try {
      const data = await readProjects();
      const project = data.projects.find((item) => item.id === match[1]);

      if (!project) return sendJson(res, 404, { error: "No such project." });

      if (status) project.status = status;
      project.note = note;
      project.updatedAt = new Date().toISOString();

      await writeProjects(data);

      return sendJson(res, 200, { project });
    } catch {
      return sendJson(res, 500, { error: "Cannot save project data." });
    }
  }

  return sendJson(res, 404, { error: "Not found" });
}

/* --------------------------------------------------------------------------
   Request handler
   -------------------------------------------------------------------------- */
async function handle(req, res) {
  let url;

  try {
    url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  } catch {
    return sendJson(res, 400, { error: "Bad request." });
  }

  const pathname = decodeURIComponent(url.pathname);

  if (req.method !== "GET" && req.method !== "HEAD" && !pathname.startsWith("/api/")) {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  if (pathname.startsWith("/api/")) {
    return handleApi(req, res, url);
  }

  const session = getSession(req);

  if (pathname === "/dashboard" || pathname === "/dashboard.html") {
    if (!session) return redirect(res, "/login.html");
    return serveFile(req, res, "dashboard.html", { noStore: true });
  }

  if (pathname === "/login" || pathname === "/login.html") {
    if (session) return redirect(res, "/dashboard");
    return serveFile(req, res, "login.html", { noStore: true });
  }

  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const parts = relative.split("/").map((part) => part.toLowerCase());

  if (BLOCKED_DIRS.some((dir) => parts.includes(dir)) || BLOCKED_FILES.includes(parts.join("/"))) {
    return sendJson(res, 404, { error: "Not found" });
  }

  if (relative.includes("\0")) {
    return sendJson(res, 404, { error: "Not found" });
  }

  return serveFile(req, res, relative);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) {
      sendJson(res, 500, { error: "Server error." });
    } else {
      res.destroy();
    }
  });
});

// Drop expired sessions now and then.
setInterval(() => {
  const now = Date.now();

  sessions.forEach((session, id) => {
    if (session.expiresAt < now) sessions.delete(id);
  });

  attempts.forEach((record, ip) => {
    if (record.resetAt < now) attempts.delete(ip);
  });
}, 10 * 60 * 1000).unref();

server.listen(PORT, HOST, () => {
  console.log(`Portfolio:      http://${HOST}:${PORT}`);
  console.log(`Dev dashboard:  http://${HOST}:${PORT}/login.html`);

  if (!hasLogin) {
    console.log("");
    console.log("No login is set up yet. Run:");
    console.log('  node tools/init-env.js "<your password>"');
  } else if (!SESSION_SECRET) {
    console.log("");
    console.log("Warning: SESSION_SECRET is missing in .env. Run tools/init-env.js again.");
  }
});
