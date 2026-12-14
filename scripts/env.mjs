import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
if (!existsSync(".env"))
  writeFileSync(
    ".env",
    readFileSync(".env.example", "utf8").replace(
      /^(BETTER_AUTH_SECRET|CRON_SECRET)=$/gm,
      (_, key) => key + "=" + randomBytes(32).toString("hex"),
    ),
    { mode: 0o600 },
  );
