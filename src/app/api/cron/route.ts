import { jobs } from "@/server/services/jobs";
import { respond } from "@/server/http";
import { ensure } from "@/server/domain/rules";
export function GET(req: Request) {
  return respond(req, async () => {
    ensure(
      process.env.CRON_SECRET &&
        req.headers.get("authorization") ===
          "Bearer " + process.env.CRON_SECRET,
    );
    return jobs();
  });
}
