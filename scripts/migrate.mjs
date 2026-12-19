import "dotenv/config";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
const url = process.env.ADMIN_URL;
if (!url) throw Error("ADMIN_URL");
execFileSync("prisma", ["migrate", "deploy"], {
  env: { ...process.env, DATABASE_URL: url },
  stdio: "inherit",
});
if (
  url === "postgresql://postgres:local@127.0.0.1:5432/campus" ||
  url === "postgresql://postgres:local@db:5432/campus"
) {
  const admin = new PrismaClient({ datasourceUrl: url });
  await admin.$executeRaw`ALTER ROLE campus_app PASSWORD 'campus_local'`;
  await admin.$disconnect();
}
