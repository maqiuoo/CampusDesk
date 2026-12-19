import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const origin =
  process.env.CAMPUSDESK_ORIGIN ||
  "http://localhost:" + (process.env.CAMPUSDESK_PORT || "3000");
const api = "/api/v1/" + (process.env.CAMPUSDESK_ORG || "sakura-lab") + "/";

async function login(account) {
  const headers = { origin, "Content-Type": "application/json" };
  const response = await fetch(origin + "/api/demo", {
    method: "POST",
    headers,
    body: JSON.stringify({ account }),
  });
  assert.equal(response.status, 200, "Demo login: " + account);
  const cookie = response.headers
    .getSetCookie()
    .map((v) => v.split(";")[0])
    .join("; ");
  return async (path, body, expected = 200) => {
    const result = await fetch(origin + api + path, {
      method: body ? "POST" : "GET",
      headers: { ...headers, cookie, "Idempotency-Key": randomUUID() },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(35000),
    });
    assert.equal(result.status, expected, account + " " + path);
    return result;
  };
}

const owner = await login("owner");
const { org, budgets, forms, requests } = await (
  await owner("workspace")
).json();
const restart = process.argv.includes("--after-restart");
const cloud = process.argv.includes("--cloud");
if (cloud) {
  const sample = "%PDF-1.4\n%%EOF";
  const title = "Cloud attachment check";
  let request = requests.find((item) => item.title === title);
  if (!restart) {
    const member = await login("member");
    const pdf = Buffer.from(sample).toString("base64");
    const batch = { pdf, remaining: 12, remainingBytes: 32 * 1024 * 1024 };
    const rejected = await member(
      "files",
      { ...batch, remainingBytes: batch.remainingBytes + 1 },
      409,
    );
    assert.equal((await rejected.json()).code, "groupStorageQuota");
    // The rejected batch must leave the full 32 MiB available.
    const { id: file } = await (await member("files", batch)).json();
    const fromId = budgets.find((item) => item.name === "備品・消耗品費").id;
    const toId = budgets.find((item) => item.name === "旅費").id;
    const purchase = {
      file,
      title,
      body: "研究用",
      amount: 3000,
      budgetId: fromId,
      formId: forms.find((item) => item.kind === "purchase").id,
    };
    await owner("requests", purchase, 404);
    const { id } = await (await member("requests", purchase)).json();
    request = { id, file };
    await owner("decisions", { id, action: "approve", step: 0 });
    await owner("transfers", { fromId, toId, amount: 50000, reason: "出張" });
  }
  assert.ok(request?.file, "Expected an attached PDF");
  const attachment = await owner(`files?id=${request.id}&file=${request.file}`);
  assert.equal(await attachment.text(), sample);
  console.log("PDF contents verified.");
}
const reports = "exports";
let job;
if (restart) {
  const history = await (await owner(reports)).json();
  job = history.find((item) => item.status === "ready");
  assert.ok(job, "Previous report should still be downloadable");
} else {
  job = await (await owner(reports, { year: org.year }, 202)).json();
  const events = await owner(`exports/${job.id}/events`);
  assert.match(events.headers.get("content-type"), /text\/event-stream/);
  assert.match(await events.text(), /"ready"/);
}
const file = `exports/${job.id}/file`;
const csv = await (await owner(file)).text();
assert.ok(csv.includes(budgets[0].id), "CSV should include the seeded budget");
if (cloud) assert.match(csv, /1450000,3000,0,1447000/);
const viewer = await login("viewer");
await viewer(file, undefined, 403);
console.log("Demo login, report download and viewer restriction passed.");
