import { Access } from "@/features/auth";
import { current } from "@/server/auth";
import { redirect } from "next/navigation";
export default async function Page() {
  if (!(await current())) redirect("/login");
  return <Access mode="new" />;
}
