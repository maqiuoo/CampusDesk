import { current } from "@/server/auth";
import { workspace } from "@/server/services/api";
import { directory } from "@/server/repositories/db";
import { Problem } from "@/server/domain/rules";
import { redirect, notFound } from "next/navigation";
import { Desk } from "@/features/desk";
import {
  HydrationBoundary,
  QueryClient,
  dehydrate,
} from "@tanstack/react-query";
export const metadata = { robots: { index: false, follow: false } };
export default async function Page({
  params,
}: {
  params: Promise<{ org: string; page: string[] }>;
}) {
  const { org, page } = await params;
  const user = await current();
  if (!user) redirect("/login");
  const [groups, data] = await Promise.all([
    directory(user.id),
    workspace(org, user.id).catch((e) => {
      if (e instanceof Problem) notFound();
      throw e;
    }),
  ]);
  if (
    !page[0] ||
    ![
      "dashboard",
      "requests",
      "resources",
      "reservations",
      "meetings",
      "reports",
      "deadlines",
      "members",
      "settings",
      "audit",
      "notices",
      "budget",
    ].includes(page[0]) ||
    (!data.admin && ["audit", "settings"].includes(page[0]))
  )
    notFound();
  const client = new QueryClient();
  client.setQueryData(["workspace", org], JSON.parse(JSON.stringify(data)));
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <Desk
        org={org}
        page={page[0]}
        id={page[1]}
        groups={groups.map((g) => g.orgId)}
      />
    </HydrationBoundary>
  );
}
