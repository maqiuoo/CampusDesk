import { Prisma } from "@prisma/client";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { Problem, ensure } from "./domain/rules";
import { origin } from "./auth";
const maxBytes = 4_400_000;
function guardHeaders(req: Request) {
  ensure(req.headers.get("origin") === origin(req.headers), "origin");
  ensure(
    req.headers.get("content-type")?.split(";")[0] === "application/json",
    "invalid",
    415,
  );
  ensure(Number(req.headers.get("content-length")) <= maxBytes, "size", 413);
}
async function readRequest(req: Request) {
  if (!req.body) return req;
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      void reader.cancel().catch(() => {});
      throw new Problem("size", 413);
    }
    chunks.push(value);
  }
  return new Request(req.url, {
    method: req.method,
    headers: req.headers,
    body: Buffer.concat(chunks),
  });
}
export async function respond(
  req: Request,
  fn: (read: () => Promise<Request>, requestId: string) => Promise<unknown>,
) {
  const requestId = randomUUID(),
    start = Date.now();
  let response: Response;
  try {
    if (req.method === "POST") guardHeaders(req);
    // Protected routes can reject signed-out requests before consuming the body.
    const result = await fn(() => readRequest(req), requestId);
    response = result instanceof Response ? result : Response.json(result);
  } catch (e) {
    let err: Problem;
    if (e instanceof Problem) err = e;
    else if (e instanceof z.ZodError || e instanceof SyntaxError)
      err = new Problem("invalid", 400);
    else if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2002"
    )
      err = new Problem("exists");
    else if (e instanceof Error && e.message.includes("no_overlap"))
      err = new Problem("overlap");
    else {
      console.error({
        requestId,
        error: e instanceof Error ? e.name : "unknown",
        code:
          e instanceof Prisma.PrismaClientKnownRequestError
            ? e.code
            : undefined,
      });
      err = new Problem("internal", 500);
    }
    response = Response.json(
      {
        type: "about:blank",
        title: err.code,
        status: err.status,
        code: err.code,
        requestId,
      },
      {
        status: err.status,
        headers: { "Content-Type": "application/problem+json" },
      },
    );
  }
  response.headers.set("X-Request-Id", requestId);
  response.headers.set("Cache-Control", "private, no-store");
  console.info(
    JSON.stringify({
      requestId,
      path: new URL(req.url).pathname.split("/").slice(0, 3).join("/"),
      duration: Date.now() - start,
      status: response.status,
    }),
  );
  return response;
}
