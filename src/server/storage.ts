import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import { ensure, found } from "./domain/rules";
import { lock, type Context } from "./repositories/db";
const databaseStorage = process.env.PDF_STORAGE === "postgres";
const Bucket = process.env.S3_BUCKET;
const s3 = new S3Client({
  region: process.env.S3_REGION,
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: !!process.env.S3_ENDPOINT,
  requestChecksumCalculation: "WHEN_REQUIRED",
  credentials: process.env.S3_KEY
    ? {
        accessKeyId: process.env.S3_KEY,
        secretAccessKey: process.env.S3_SECRET!,
      }
    : undefined,
});
export async function initBucket() {
  if (databaseStorage) return;
  try {
    await s3.send(new HeadBucketCommand({ Bucket }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket }));
  }
}
function key(orgId: string, memberId: string, id: string) {
  return { Bucket, Key: [orgId, memberId, id + ".pdf"].join("/") };
}
export async function upload(
  c: Context,
  pdf: string,
  remaining = 1,
  remainingBytes = 0,
) {
  const data = Buffer.from(pdf, "base64");
  ensure(
    data.length <= 3145728 &&
      data.subarray(0, 5).toString() === "%PDF-" &&
      data.subarray(-1024).includes("%%EOF"),
    "invalid",
    400,
  );
  if (databaseStorage) {
    // Keep the demo's shared database small even across concurrent uploads.
    await lock(c.tx, "attachments:" + c.orgId);
    const [usage] = await c.tx.$queryRaw<{ files: number; bytes: bigint }[]>`
      SELECT (count(*) FILTER (WHERE "memberId" = ${c.me.id}))::int AS files,
             coalesce(sum(octet_length(data)), 0) AS bytes
      FROM "Attachment" WHERE "orgId" = ${c.orgId}`;
    ensure(usage, "storage", 503);
    ensure(usage.files + remaining <= 100, "storageQuota", 409);
    ensure(
      Number(usage.bytes) + Math.max(data.length, remainingBytes) <=
        32 * 1024 * 1024,
      "groupStorageQuota",
      409,
    );
    return c.tx.attachment.create({
      data: { orgId: c.orgId, memberId: c.me.id, data },
      select: { id: true },
    });
  }
  await lock(c.tx, "uploads:" + c.me.id);
  const files = await s3.send(
    new ListObjectsV2Command({
      Bucket,
      Prefix: c.orgId + "/" + c.me.id + "/",
      MaxKeys: 100,
    }),
  );
  ensure(
    !files.IsTruncated && (files.Contents?.length ?? 0) + remaining <= 100,
    "storageQuota",
    409,
  );
  const id = randomUUID();
  const url = await getSignedUrl(
    s3,
    new PutObjectCommand({
      ...key(c.orgId, c.me.id, id),
      ContentType: "application/pdf",
    }),
    { expiresIn: 60 },
  );
  const result = await fetch(url, {
    method: "PUT",
    body: data,
    headers: { "Content-Type": "application/pdf" },
  });
  ensure(result.ok, "storage", 503);
  return { id };
}
export async function checkFile(c: Context, id: string) {
  if (databaseStorage) {
    found(
      await c.tx.attachment.findFirst({
        where: { id, orgId: c.orgId, memberId: c.me.id },
        select: { id: true },
      }),
    );
    return;
  }
  try {
    await s3.send(new HeadObjectCommand(key(c.orgId, c.me.id, id)));
  } catch {
    ensure(false, "missing", 404);
  }
}
export async function download(c: Context, memberId: string, id: string) {
  const headers = {
    "Content-Type": "application/pdf",
    "Content-Disposition": 'attachment; filename="document.pdf"',
  };
  if (databaseStorage) {
    const file = found(
      await c.tx.attachment.findFirst({
        where: { id, orgId: c.orgId, memberId },
        select: { data: true },
      }),
    );
    return new Response(new Uint8Array(file.data), { headers });
  }
  const url = await getSignedUrl(
    s3,
    new GetObjectCommand(key(c.orgId, memberId, id)),
    { expiresIn: 60 },
  );
  const result = await fetch(url);
  ensure(result.ok, "missing", 404);
  return new Response(result.body, { headers });
}
