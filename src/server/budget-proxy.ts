import { z } from "zod";
import { current } from "@/server/auth";
import { ensure, Problem } from "@/server/domain/rules";
import { respond } from "@/server/http";
import { exportInput, transferInput } from "@/shared/exports";
import { slug } from "@/shared/schema";

type Args = { params: Promise<{ org: string; path?: string[] }> };

export function budgetProxy(resource: "exports" | "transfers") {
  return function proxy(req: Request, { params }: Args) {
    return respond(req, async (read, requestId) => {
      const user = await current();
      ensure(user, "login", 401);
      const { org, path = [] } = await params;
      slug.parse(org);
      const post = req.method === "POST";
      let suffix = "";
      if (path.length) {
        ensure(!post && path.length === 2, "missing", 404);
        const action = z.enum(["events", "file"]).parse(path[1]);
        suffix = "/" + z.uuid().parse(path[0]) + "/" + action;
      }

      const token = process.env.EXPORTS_TOKEN;
      ensure(token, "unavailable", 503);
      const url = new URL(
        "/v1/" + org + "/" + resource + suffix,
        process.env.EXPORTS_URL ?? "http://127.0.0.1:8080",
      );
      url.search = new URL(req.url).search;
      const headers = new Headers({
        Authorization: "Bearer " + token,
        "X-Campus-User": user.id,
        "X-Request-Id": requestId,
      });
      let body: string | undefined;
      if (post) {
        headers.set("Content-Type", "application/json");
        headers.set(
          "Idempotency-Key",
          z.uuid().parse(req.headers.get("Idempotency-Key")),
        );
        const request = await read();
        const schema = resource === "exports" ? exportInput : transferInput;
        body = JSON.stringify(schema.parse(await request.json()));
      }
      try {
        const upstream = await fetch(url, {
          method: req.method,
          headers,
          body,
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.any([
            req.signal,
            AbortSignal.timeout(path[1] === "events" ? 30000 : 10000),
          ]),
        });
        const responseHeaders = new Headers();
        for (const name of [
          "Content-Type",
          "Content-Disposition",
          "X-Accel-Buffering",
        ]) {
          const value = upstream.headers.get(name);
          if (value) responseHeaders.set(name, value);
        }
        return new Response(upstream.body, {
          status: upstream.status,
          headers: responseHeaders,
        });
      } catch {
        throw new Problem("unavailable", 503);
      }
    });
  };
}
