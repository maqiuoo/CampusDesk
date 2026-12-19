import { current } from "@/server/auth";
import { redirect } from "next/navigation";
import { slug } from "@/shared/schema";
import { z } from "zod";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ org: string }>;
}) {
  const id = z.uuid().parse((await params).id),
    org = slug.parse((await searchParams).org);
  if (!(await current()))
    redirect("/login?next=" + encodeURIComponent("/r/" + id + "?org=" + org));
  redirect("/" + org + "/reservations?resource=" + id);
}
