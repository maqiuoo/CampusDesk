import { z } from "zod";
import { slug, type Operation } from "@/shared/schema";
import { current, limit } from "@/server/auth";
import { ensure } from "@/server/domain/rules";
import { respond } from "@/server/http";
import { mutate, workspace } from "@/server/services/api";
import { read } from "@/server/services/read";
type Args = { params: Promise<{ org: string; op: string }> };
export function POST(req: Request, { params }: Args) {
  return respond(req, async (readRequest) => {
    const { org, op } = await params,
      user = await current();
    ensure(user, "login", 401);
    if (op === "invites") await limit(user.id + "invite", 10);
    return mutate(
      slug.parse(org),
      user.id,
      op as Operation,
      await (await readRequest()).json(),
      z.uuid().parse(req.headers.get("Idempotency-Key")),
      req.headers.get("X-Member"),
    );
  });
}
export function GET(req: Request, { params }: Args) {
  return respond(req, async () => {
    const { org, op } = await params,
      user = await current();
    ensure(user, "login", 401);
    slug.parse(org);
    return op === "workspace"
      ? workspace(org, user.id)
      : read(org, user.id, op, new URL(req.url).searchParams);
  });
}
