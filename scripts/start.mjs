import "dotenv/config";
import { cpSync } from "node:fs";
import { join } from "node:path";

for (const directory of ["public", ".next/static"]) {
  cpSync(directory, join(".next/standalone", directory), { recursive: true });
}
process.env.HOSTNAME = process.env.CAMPUS_HOST ?? "0.0.0.0";
await import("../.next/standalone/server.js");
