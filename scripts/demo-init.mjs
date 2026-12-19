import { randomBytes } from "node:crypto";
import { existsSync, renameSync, writeFileSync } from "node:fs";

// Keep the signing key across restarts. Seeded accounts use it for demo login.
const keys = "/demo/web.env";
if (!existsSync(keys)) {
  const entries = ["BETTER_AUTH_SECRET", "CRON_SECRET", "EXPORTS_TOKEN"].map(
    (name) => name + "=" + randomBytes(32).toString("hex"),
  );
  writeFileSync(keys + ".tmp", entries.join("\n") + "\n", { mode: 0o600 });
  renameSync(keys + ".tmp", keys);
}
process.loadEnvFile(keys);
// The non-root Go container only needs the report token.
const token = "/demo/exports";
writeFileSync(token + ".tmp", process.env.EXPORTS_TOKEN, { mode: 0o644 });
renameSync(token + ".tmp", token);
