import "dotenv/config";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { hash, verify, argon2id } from "argon2";
import { createHash, createHmac } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "./repositories/db";
import { ensure } from "./domain/rules";
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export const sign = (s: string) =>
  createHmac("sha256", z.string().min(32).parse(process.env.BETTER_AUTH_SECRET))
    .update(s)
    .digest("hex");
export const password = {
  hash: (p: string) => hash(p, { type: argon2id }),
  verify: ({ hash, password }: { hash: string; password: string }) =>
    verify(hash, password),
};
export function makeAuth(baseURL = process.env.BETTER_AUTH_URL) {
  return betterAuth({
    database: prismaAdapter(db, { provider: "postgresql" }),
    baseURL,
    emailAndPassword: {
      enabled: true,
      password,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    socialProviders:
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: process.env.GOOGLE_CLIENT_ID,
              clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {},
    advanced: {
      useSecureCookies: baseURL?.startsWith("https:"),
      defaultCookieAttributes: { sameSite: "lax", httpOnly: true },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: { "/sign-in/email": { window: 60, max: 10 } },
    },
  });
}
export function origin(h: Headers) {
  const host = h.get("x-forwarded-host")?.split(",")[0] || h.get("host");
  const configured = new URL(z.url().parse(process.env.BETTER_AUTH_URL));
  if (
    configured.hostname === "localhost" &&
    host &&
    /^[a-z0-9.-]+(:\d+)?$/i.test(host)
  )
    return (
      (host.startsWith("localhost:") || host.startsWith("127.0.0.1:")
        ? "http://"
        : "https://") + host
    );
  return configured.origin;
}
export async function current() {
  const h = await headers();
  return (await makeAuth(origin(h)).api.getSession({ headers: h }))?.user;
}
export async function limit(key: string, max: number) {
  const id = digest(key + Math.floor(Date.now() / 60000));
  const rate = await db.rate.upsert({
    where: { id },
    create: { id, count: 1, expires: new Date(Date.now() + 120000) },
    update: { count: { increment: 1 } },
  });
  ensure(rate.count <= max, "limited", 429);
}
