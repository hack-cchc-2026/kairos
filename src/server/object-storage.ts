import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { z } from "zod";
import { Problem } from "./files";

const required = z.string().trim().min(1);
const size = z
  .int()
  .positive()
  .max(20 * 1024 * 1024);
const settings = z.object({
  OBJECT_STORAGE_PROVIDER: z.literal("s3"),
  BUCKET: required,
  REGION: required,
  ENDPOINT: z.url({ protocol: /^https$/ }),
  ACCESS_KEY_ID: required,
  SECRET_ACCESS_KEY: required,
});

const unavailable = (
  code: "ORIGINAL_READ" | "ORIGINAL_WRITE" | "ORIGINAL_CONFIG",
) =>
  new Problem(503, "El almacenamiento de originales no está disponible.", code);

export function objectStorage() {
  if (!process.env.OBJECT_STORAGE_PROVIDER) return null;
  const parsed = settings.safeParse(process.env);
  if (!parsed.success) throw unavailable("ORIGINAL_CONFIG");
  const {
    BUCKET: Bucket,
    REGION,
    ENDPOINT,
    ACCESS_KEY_ID,
    SECRET_ACCESS_KEY,
  } = parsed.data;
  const client = new S3Client({
    region: REGION,
    endpoint: ENDPOINT,
    forcePathStyle: false,
    requestChecksumCalculation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: ACCESS_KEY_ID,
      secretAccessKey: SECRET_ACCESS_KEY,
    },
  });
  async function get(Key: string, signal: AbortSignal) {
    try {
      const { Body, ContentLength } = await client.send(
        new GetObjectCommand({ Bucket, Key }),
        { abortSignal: signal },
      );
      if (!Body) throw unavailable("ORIGINAL_READ");
      if (!size.safeParse(ContentLength).success) {
        if ("destroy" in Body) Body.destroy();
        throw unavailable("ORIGINAL_READ");
      }
      return await Body.transformToByteArray();
    } catch {
      throw unavailable("ORIGINAL_READ");
    }
  }
  async function put(Key: string, Body: Uint8Array, signal: AbortSignal) {
    try {
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key,
          Body,
          IfNoneMatch: "*",
          ContentType: "application/octet-stream",
        }),
        { abortSignal: signal },
      );
    } catch (error) {
      if (!(
        error instanceof S3ServiceException &&
        error.$metadata.httpStatusCode === 412
      ))
        throw unavailable("ORIGINAL_WRITE");
      const existing = await get(Key, signal);
      if (!Buffer.from(existing).equals(Body))
        throw unavailable("ORIGINAL_WRITE");
    }
  }
  return { put, get };
}
