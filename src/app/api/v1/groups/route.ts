import { createOrg, join } from "@/shared/schema";
import { current, limit } from "@/server/auth";
import { ensure } from "@/server/domain/rules";
import { respond } from "@/server/http";
import { accept, create } from "@/server/services/groups";
export function POST(req: Request) {
  return respond(req, async (readRequest) => {
    const user = await current();
    ensure(user, "login", 401);
    await limit(user.id, 15);
    const data = await (await readRequest()).json();
    return data.token
      ? accept(join.parse(data), user)
      : create(createOrg.parse(data), user);
  });
}
