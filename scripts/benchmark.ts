import "dotenv/config";
import { randomUUID } from "node:crypto";
import { request } from "@playwright/test";
import { db, tenant } from "../src/server/repositories/db";

async function benchmark() {
  const baseURL = process.env.BETTER_AUTH_URL!;
  if (
    new URL(baseURL).hostname !== "localhost" ||
    !new URL(process.env.DATABASE_URL!).pathname.startsWith("/restore_")
  ) {
    throw new Error(
      "Use a local restore_ database and its matching local server",
    );
  }
  const client = await request.newContext({
    baseURL,
    extraHTTPHeaders: { Origin: baseURL },
    failOnStatusCode: true,
  });
  const orgId = "load-" + randomUUID().slice(0, 8);
  try {
    await client.post("/api/auth/sign-up/email", {
      data: {
        name: "Test",
        email: orgId + "@example.invalid",
        password: randomUUID(),
      },
    });
    await client.post("/api/v1/groups", {
      data: { orgId, name: "Performance", kind: "lab" },
    });
    await tenant(orgId, async (tx) => {
      const { id: memberId } = await tx.member.findFirstOrThrow({
        where: { orgId },
      });
      const { id: formId } = await tx.form.findFirstOrThrow({
        where: { orgId, kind: "purchase" },
      });
      for (let batch = 0; batch < 10; batch++) {
        await tx.application.createMany({
          data: Array.from({ length: 1000 }, (_, i) => ({
            orgId,
            formId,
            memberId,
            version: 1,
            title: "備品 " + (batch * 1000 + i),
            body: "研究用",
            amount: 1000,
            values: {},
            fields: [],
            status: "withdrawn",
            steps: [],
            step: 0,
          })),
        });
      }
    });
    let cursor = "";
    const times: number[] = [];
    for (let i = 0; i < 105; i++) {
      const start = performance.now();
      const response = await client.get(
        "/api/v1/" + orgId + "/requests?limit=25" + cursor,
      );
      const result = await response.json();
      if (result.items.length !== 25 || !result.cursor)
        throw Error("Unexpected page");
      if (i >= 5) times.push(performance.now() - start);
      cursor = "&cursor=" + result.cursor;
      await response.dispose();
    }
    times.sort((a, b) => a - b);
    console.log({ requests: times.length, p50: times[49], p95: times[94] });
  } finally {
    await client.dispose();
    await db.$disconnect();
  }
}
void benchmark();
