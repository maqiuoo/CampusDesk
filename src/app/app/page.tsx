import { current } from "@/server/auth";
import { directory } from "@/server/repositories/db";
import { redirect } from "next/navigation";
export default async function Page() {
  const user = await current();
  if (!user) redirect("/login");
  const groups = await directory(user.id);
  redirect(groups[0] ? "/" + groups[0].orgId + "/dashboard" : "/new");
}
