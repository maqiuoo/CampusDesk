import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { parse } from "dotenv";

const existing = existsSync(".env");
const source = readFileSync(existing ? ".env" : ".env.example", "utf8");
const values = parse(source);
let output = source;
for (const key of ["BETTER_AUTH_SECRET", "CRON_SECRET", "EXPORTS_TOKEN"]) {
  if (values[key]?.trim()) continue;
  const entry = key + "=" + randomBytes(32).toString("hex");
  if (values[key] === undefined) {
    output += "\n" + entry + "\n";
  } else {
    const blank = new RegExp(
      `^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=[ \\t]*(?:"[ \\t]*"|'[ \\t]*')?[ \\t]*(#.*)?$`,
      "gm",
    );
    output = output.replace(
      blank,
      (_, comment) => entry + (comment ? " " + comment : ""),
    );
  }
}
if (!existing || output !== source)
  writeFileSync(".env", output, { mode: 0o600 });
