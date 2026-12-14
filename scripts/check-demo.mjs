import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const origin = "http://localhost:" + (process.env.CAMPUSDESK_PORT || "3000");
const api = "/api/v1/sakura-lab/";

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
const { org, budgets } = await (await owner("workspace")).json();
const reports = "exports";
let job;
if (process.argv.includes("--after-restart")) {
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
const viewer = await login("viewer");
await viewer(file, undefined, 403);
console.log("Demo login, report download and viewer restriction passed.");
