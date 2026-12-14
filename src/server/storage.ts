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
import { ensure } from "./domain/rules";
import { lock, type Context } from "./repositories/db";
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
  try {
    await s3.send(new HeadBucketCommand({ Bucket }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket }));
  }
}
function key(orgId: string, memberId: string, id: string) {
  return { Bucket, Key: [orgId, memberId, id + ".pdf"].join("/") };
}
export async function upload(c: Context, pdf: string, remaining = 1) {
  const data = Buffer.from(pdf, "base64");
  ensure(
    data.length <= 3145728 &&
      data.subarray(0, 5).toString() === "%PDF-" &&
      data.subarray(-1024).includes("%%EOF"),
    "invalid",
    400,
  );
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
  try {
    await s3.send(new HeadObjectCommand(key(c.orgId, c.me.id, id)));
  } catch {
    ensure(false, "missing", 404);
  }
}
export async function download(c: Context, memberId: string, id: string) {
  const url = await getSignedUrl(
    s3,
    new GetObjectCommand(key(c.orgId, memberId, id)),
    { expiresIn: 60 },
  );
  const result = await fetch(url);
  ensure(result.ok, "missing", 404);
  return new Response(result.body, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="document.pdf"',
    },
  });
}
