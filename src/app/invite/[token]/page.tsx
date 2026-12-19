import { Access } from "@/features/auth";
import { current } from "@/server/auth";
import { redirect } from "next/navigation";
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!(await current()))
    redirect("/login?next=" + encodeURIComponent("/invite/" + token));
  return <Access mode="invite" invite={token} />;
}
