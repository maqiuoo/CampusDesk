import { makeAuth, origin, limit } from "@/server/auth";
import { respond } from "@/server/http";
import { ensure } from "@/server/domain/rules";
export function GET(req: Request) {
  return makeAuth(origin(req.headers)).handler(req);
}
export function POST(req: Request) {
  return respond(req, async (readRequest) => {
    const path = new URL(req.url).pathname;
    ensure(
      [
        "/api/auth/sign-in/email",
        "/api/auth/sign-up/email",
        "/api/auth/sign-out",
        "/api/auth/sign-in/social",
      ].includes(path),
    );
    const request = await readRequest();
    if (path.endsWith("email")) {
      const { email } = await request.clone().json();
      ensure(
        typeof email === "string" &&
          !email.toLowerCase().trim().endsWith("@demo.invalid"),
        "invalid",
        400,
      );
      await limit("login" + email.toLowerCase(), 10);
    }
    return makeAuth(origin(request.headers)).handler(request);
  });
}
