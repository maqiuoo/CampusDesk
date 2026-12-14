import { openDB } from "idb";
import type { Input } from "@/shared/schema";
export type Item = {
  scope: string;
  org: string;
  key: string;
  created: number;
  attempts: number;
  error?: string;
} & (
  | { op: "attendance"; payload: Input<"attendance"> }
  | { op: "reports"; payload: Input<"reports"> }
);
function store() {
  return openDB("campus", 1, {
    upgrade(db) {
      db.createObjectStore("outbox", { keyPath: "key" });
    },
  });
}
export async function enqueue(item: Item) {
  await (await store()).put("outbox", item);
}
export async function discard(key: string) {
  await (await store()).delete("outbox", key);
}
export async function queue(scope: string) {
  const items: Item[] = await (await store()).getAll("outbox");
  return items
    .filter((i) => i.scope === scope)
    .sort((a, b) => a.created - b.created);
}
export async function replay(scope: string) {
  for (const item of await queue(scope)) {
    if (item.error) break;
    try {
      const response = await fetch("/api/v1/" + item.org + "/" + item.op, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": item.key,
          "X-Member": scope.split("/")[1]!,
        },
        body: JSON.stringify(item.payload),
      });
      if (response.ok) {
        await discard(item.key);
        continue;
      }
      if (response.status < 500 && response.status !== 429) {
        await enqueue({
          ...item,
          error: (await response.json()).code || "state",
        });
        break;
      }
    } catch {}
    await enqueue({ ...item, attempts: item.attempts + 1 });
    return Math.min(60000, 1000 * 2 ** item.attempts);
  }
}
export async function clearOffline() {
  if ("indexedDB" in window) await (await store()).clear("outbox");
  if ("caches" in window)
    await Promise.all(
      (await caches.keys())
        .filter((k) => k.startsWith("campus"))
        .map((k) => caches.delete(k)),
    );
}
