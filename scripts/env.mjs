import { randomBytes } from "node:crypto";
import {
  appendFileSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from "node:fs";
if (!existsSync(".env"))
  writeFileSync(
    ".env",
    readFileSync(".env.example", "utf8").replace(
      /^(BETTER_AUTH_SECRET|CRON_SECRET|EXPORTS_TOKEN)=$/gm,
      (_, key) => key + "=" + randomBytes(32).toString("hex"),
    ),
    { mode: 0o600 },
  );
else if (!/^EXPORTS_TOKEN=/m.test(readFileSync(".env", "utf8"))) {
  appendFileSync(
    ".env",
    "\nEXPORTS_TOKEN=" + randomBytes(32).toString("hex") + "\n",
  );
}
