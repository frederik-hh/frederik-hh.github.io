#!/usr/bin/env node
/**
 * Write .env with a scrypt hash of the dev password and a session secret.
 *
 *   node tools/init-env.js "<password>"
 *   node tools/init-env.js "<password>" --force
 *
 * The plain password is not saved anywhere. .env is git-ignored.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const password = process.argv[2];
const force = process.argv.includes("--force");
const envPath = path.join(__dirname, "..", ".env");

if (!password) {
  console.error('Usage: node tools/init-env.js "<password>" [--force]');
  process.exit(1);
}

if (password.length < 8) {
  console.error("Use a password with at least 8 characters.");
  process.exit(1);
}

if (fs.existsSync(envPath) && !force) {
  console.error(".env already exists. Add --force to replace it.");
  process.exit(1);
}

const salt = crypto.randomBytes(16);
const hash = crypto.scryptSync(password, salt, 64).toString("hex");
const secret = crypto.randomBytes(32).toString("hex");
const user = process.env.DEV_USER || "Frederik Birlin";

const env = [
  "# Private dev login. Do not commit this file.",
  `DEV_USER=${user}`,
  `DEV_PASSWORD_HASH=scrypt$${salt.toString("hex")}$${hash}`,
  `SESSION_SECRET=${secret}`,
  "PORT=8787",
  ""
].join("\n");

fs.writeFileSync(envPath, env, { mode: 0o600 });

console.log(".env written.");
console.log(`User: ${user}`);
console.log("Password: not saved in plain text.");
