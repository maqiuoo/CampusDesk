import "dotenv/config";
import { db, context, lock, type Tx } from "../src/server/repositories/db";
import { PrismaClient } from "@prisma/client";
import { password, sign } from "../src/server/auth";
import { setup } from "../src/server/services/groups";
import { initBucket } from "../src/server/storage";
import { submit } from "../src/server/services/requests";
import { day } from "../src/server/domain/rules";
import { randomUUID } from "node:crypto";
const names = [
  "佐藤 美咲",
  "鈴木 颯太",
  "高橋 陽菜",
  "田中 蓮",
  "渡辺 明",
  "林 結衣",
  "小林 大和",
  "中村 葵",
  "井上 一郎",
  "加藤 望",
  "石川 愛",
  "伊藤 翔",
];
const reset = process.argv.includes("--refresh-demo");
if (reset && (!process.env.ADMIN_URL || process.env.DEMO !== "true"))
  throw Error("Demo refresh requires a demo environment");
const writer = reset
  ? new PrismaClient({ datasourceUrl: process.env.ADMIN_URL })
  : db;

async function prepare(tx: Tx, orgId: string) {
  await tx.$queryRaw`SELECT set_config('app.org_id',${orgId},true)`;
  await lock(tx, "seed:" + orgId);
  const org = await tx.organization.findUnique({ where: { orgId } });
  if (!org) return true;
  if (!org.demo) throw Error("Demo slug already in use");
  if (!reset || day(org.createdAt) === day()) return false;
  const where = { orgId };
  await tx.budgetExport.deleteMany({ where });
  await tx.budgetTransfer.deleteMany({ where });
  await tx.entry.deleteMany({ where });
  await tx.event.deleteMany({ where });
  await tx.application.deleteMany({ where });
  await tx.booking.deleteMany({ where });
  await tx.qualification.deleteMany({ where });
  await tx.resource.deleteMany({ where });
  await tx.budget.deleteMany({ where });
  await tx.form.deleteMany({ where });
  await tx.report.deleteMany({ where });
  await tx.meeting.deleteMany({ where });
  await tx.due.deleteMany({ where });
  await tx.notice.deleteMany({ where });
  await tx.audit.deleteMany({ where });
  await tx.aiRun.deleteMany({ where });
  await tx.replay.deleteMany({ where });
  await tx.invite.deleteMany({ where });
  await tx.assignment.deleteMany({ where });
  await tx.member.deleteMany({ where });
  await tx.organization.delete({ where: { orgId, demo: true } });
  return true;
}
async function seed() {
  await initBucket();
  for (const kind of ["lab", "circle"] as const) {
    const orgId = kind === "lab" ? "sakura-lab" : "photo-club";
    const users: import("@prisma/client").User[] = [];
    for (const [i, name] of names.entries()) {
      const email =
        (["owner", "member", "viewer", "inspector"][i] ?? kind + i) +
        "@demo.invalid";
      const id = randomUUID();
      const user = await db.user.upsert({
        where: { email },
        update: {},
        create: {
          id,
          name,
          email,
          emailVerified: true,
          accounts: {
            create: {
              id: randomUUID(),
              providerId: "credential",
              accountId: id,
              password: await password.hash(sign(email)),
            },
          },
        },
      });
      users.push(user);
    }
    await writer.$transaction(
      async (tx) => {
        if (!(await prepare(tx, orgId))) return;
        const { owner, org } = await setup(
          tx,
          {
            orgId,
            kind,
            name: kind === "lab" ? "桜坂情報研究室" : "写真サークル",
          },
          users[0]!,
          true,
        );
        const members = [owner];
        for (const [i, user] of users.entries()) {
          if (!i) continue;
          const m = await tx.member.create({
            data: {
              orgId,
              userId: user.id,
              name: user.name,
              role: i === 2 ? "Viewer" : "Member",
            },
          });
          members.push(m);
          if (i === 3 || i === 4)
            await tx.assignment.create({
              data: {
                orgId,
                memberId: m.id,
                from: new Date(),
                position: org.positions[i === 3 ? 2 : 1]!,
              },
            });
        }
        const budget = await tx.budget.create({
          data: {
            orgId,
            year: org.year,
            name: "備品・消耗品費",
            total: 1500000,
          },
        });
        await tx.budget.create({
          data: { orgId, year: org.year, name: "旅費", total: 100000 },
        });
        const resources =
          kind === "lab"
            ? [
                "ゼミ室 A",
                "電子顕微鏡",
                "会議室 B",
                "プロジェクター",
                "3Dプリンター",
              ]
            : ["部室", "カメラ α", "三脚", "暗室", "スタジオ"];
        const slot = Math.ceil(Date.now() / 900000) * 900000;
        for (const [i, name] of resources.entries()) {
          const r = await tx.resource.create({
            data: {
              orgId,
              name,
              place: "東棟 " + (i + 2) + "01",
              memberId: owner.id,
              training: i === 1,
              approval: i === 4,
              minutes: 180,
            },
          });
          if (i === 1)
            await tx.qualification.create({
              data: {
                orgId,
                resourceId: r.id,
                memberId: owner.id,
                until: new Date(slot + 31536000000),
              },
            });
          if (i < 4)
            await tx.booking.create({
              data: {
                orgId,
                resourceId: r.id,
                memberId: members[i === 2 ? 1 : i === 3 ? 3 : 0]!.id,
                start: new Date(slot + i * 3600000),
                end: new Date(slot + (i + 1) * 3600000),
                status: "confirmed",
              },
            });
        }
        const form = await tx.form.findFirstOrThrow({
          where: { orgId, kind: "purchase" },
        });
        const topics =
          kind === "lab"
            ? [
                "実験用センサーの購入",
                "学会ポスター印刷費",
                "研究用ノートPC",
                "外付けSSD 2TB",
                "ゼミ用参考書",
              ]
            : [
                "フィルムの購入",
                "展示パネル",
                "撮影用ライト",
                "写真展の印刷費",
                "カメラバッグ",
              ];
        for (let i = 0; i < 25; i++) {
          const user = users[[1, 3, 5, 6, 7][i % 5]!]!;
          const c = await context(tx, orgId, user.id);
          const { id } = await submit(c, {
            title: topics[i % 5]! + (i > 4 ? " #" + i : ""),
            body: "次回の活動で使用するため、購入を申請します。",
            amount: [34800, 8500, 520000, 23400, 6600][i % 5]!,
            values: {},
            budgetId: budget.id,
            formId: form.id,
            draft: false,
          });
          if (i >= 4) {
            await tx.application.update({
              where: { id },
              data: { status: "withdrawn" },
            });
            await tx.event.create({
              data: {
                orgId,
                memberId: c.me.id,
                action: "withdraw",
                note: "",
                requestId: id,
              },
            });
          }
        }
        await tx.notice.updateMany({ where: { orgId }, data: { seen: true } });
        for (let i = 0; i < 4; i++)
          await tx.meeting.create({
            data: {
              orgId,
              name: kind === "lab" ? "研究進捗ゼミ" : "写真部ミーティング",
              start: new Date(slot + 7200000 + i * 604800000),
              presenters: [members[i + 3]!.id, members[i + 4]!.id],
              absent: [],
            },
          });
        for (const [i, name] of [
          "週報の提出",
          "備品リストの更新",
          "活動報告書",
        ].entries()) {
          const date = day(new Date(slot + (i + 1) * 86400000));
          await tx.due.create({
            data: {
              orgId,
              year: org.year,
              name,
              date,
              base: date,
              offset: 0,
              unit: "days",
            },
          });
        }
      },
      { timeout: 25000 },
    );
  }
}
seed().finally(async () => {
  await db.$disconnect();
  if (reset) await writer.$disconnect();
});
