import { makeAuth, sign, origin } from "@/server/auth";
import { ensure } from "@/server/domain/rules";
import { respond } from "@/server/http";
import { z } from "zod";
export function POST(req: Request) {
  return respond(req, async (readRequest) => {
    ensure(process.env.DEMO === "true", "missing", 404);
    const { account } = z
      .object({ account: z.enum(["owner", "member", "viewer", "inspector"]) })
      .parse(await (await readRequest()).json());
    const email = account + "@demo.invalid";
    const result = await makeAuth(origin(req.headers)).api.signInEmail({
      body: { email, password: sign(email) },
      asResponse: true,
    });
    ensure(result.ok, "login", 401);
    const response = Response.json({ ok: true });
    for (const cookie of result.headers.getSetCookie())
      response.headers.append("Set-Cookie", cookie);
    return response;
  });
}
