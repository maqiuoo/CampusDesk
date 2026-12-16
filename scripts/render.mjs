import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const env = process.env;
const secret = () => randomBytes(32).toString("hex");

// Use a SQL-created login. Roles created in the Neon console inherit
// neon_superuser privileges, including the ability to bypass tenant policies.
async function initialize(adminURL) {
  const admin = new PrismaClient({ datasourceUrl: adminURL.href });
  try {
    await admin.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(42367501)`;
      await tx.$executeRaw`SELECT set_config('campus.password', ${env.APP_DB_PASSWORD}, true)`;
      await tx.$executeRaw`DO $$ BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'campus_app') THEN
          EXECUTE format('CREATE ROLE campus_app LOGIN PASSWORD %L', current_setting('campus.password'));
        ELSIF EXISTS (SELECT FROM pg_roles WHERE rolname = 'campus_app'
          AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb
               OR EXISTS (SELECT FROM pg_auth_members WHERE member = pg_roles.oid))) THEN
          RAISE EXCEPTION 'Expected an unprivileged campus_app role';
        END IF;
      END $$`;
    });
    execFileSync("node_modules/.bin/prisma", ["migrate", "deploy"], {
      env: { PATH: env.PATH, DATABASE_URL: adminURL.href },
      stdio: "inherit",
    });
    return await admin.organization.count({
      where: { orgId: { in: ["sakura-lab", "photo-club"] }, demo: true },
    });
  } finally {
    await admin.$disconnect();
  }
}

const children = new Set();
let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill("SIGTERM");
}
function start(command, args, config) {
  const child = spawn(command, args, { env: config, stdio: "inherit" });
  children.add(child);
  child.on("error", () => shutdown(1));
  child.on("exit", () => {
    children.delete(child);
    if (!stopping) {
      console.error(command, "exited unexpectedly");
      shutdown(1);
    }
  });
}

// Share the web process's Prisma pool and avoid a third application runtime.
async function schedule(token) {
  try {
    const result = await fetch("http://127.0.0.1:" + env.PORT + "/api/cron", {
      headers: { Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(55000),
    });
    await result.body?.cancel();
    if (!result.ok) console.error("Scheduled jobs failed", result.status);
  } catch {
    console.error("Scheduled jobs unavailable");
  }
  if (!stopping) setTimeout(schedule, 60000, token).unref();
}

async function main() {
  if (!(
    env.APP_DB_PASSWORD?.length >= 32 && env.BETTER_AUTH_SECRET?.length >= 32
  ))
    throw Error("Missing generated secrets");
  const db = new URL(env.ADMIN_URL);
  const origin = new URL(env.RENDER_EXTERNAL_URL);
  if (db.hostname.includes("-pooler.") || db.username === "campus_app")
    throw Error("Use a direct owner connection");
  // The Neon connection dialog also includes libpq-specific parameters.
  db.search = "";
  const remote = db.hostname !== "127.0.0.1";
  if (remote) {
    db.searchParams.set("sslmode", "require");
    db.searchParams.set("sslaccept", "strict");
  }
  const groups = await initialize(db);
  db.username = "campus_app";
  db.password = encodeURIComponent(env.APP_DB_PASSWORD);
  // pgx uses libpq's verify-full mode for certificate and hostname validation.
  const goURL = new URL(db);
  if (remote) goURL.search = "sslmode=verify-full";
  db.searchParams.set("connection_limit", "5");
  const token = secret();
  const web = {
    PATH: env.PATH,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    DEMO: "true",
    PDF_STORAGE: "postgres",
    DATABASE_URL: db.href,
    BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: origin.origin,
    EXPORTS_TOKEN: token,
    CRON_SECRET: secret(),
    HOSTNAME: "0.0.0.0",
    PORT: env.PORT,
    UV_THREADPOOL_SIZE: "2",
  };
  if (groups < 2) {
    console.log("Creating demo workspaces");
    execFileSync("node_modules/.bin/tsx", ["scripts/seed.ts"], {
      env: web,
      stdio: "inherit",
    });
  }
  process.on("SIGTERM", () => shutdown(0));
  process.on("SIGINT", () => shutdown(0));
  start("/usr/local/bin/reports", [], {
    DATABASE_URL: goURL.href,
    EXPORTS_TOKEN: token,
    REPORTS_HOST: "127.0.0.1",
    PORT: "8080",
    GOMEMLIMIT: "64MiB",
  });
  start(process.execPath, ["web/server.js"], web);
  setTimeout(schedule, 10000, web.CRON_SECRET).unref();
}

main().catch((error) => {
  console.error(
    "Render startup failed. Check generated secrets, direct ADMIN_URL and migrations.",
    error.code ?? error.name,
  );
  shutdown(1);
});
