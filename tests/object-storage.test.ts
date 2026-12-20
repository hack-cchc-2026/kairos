import { afterEach, expect, it, vi } from "vitest";
import { objectStorage } from "../src/server/object-storage";
const send = vi.hoisted(() => vi.fn());
vi.mock("@aws-sdk/client-s3", async (load) => ({
  ...(await load<typeof import("@aws-sdk/client-s3")>()),
  S3Client: class {
    send = send;
  },
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
function storage() {
  vi.stubEnv("OBJECT_STORAGE_PROVIDER", "s3");
  vi.stubEnv("ENDPOINT", "https://storage.example.invalid");
  vi.stubEnv("ACCESS_KEY_ID", "test");
  vi.stubEnv("SECRET_ACCESS_KEY", "test");
  vi.stubEnv("REGION", "iad");
  vi.stubEnv("BUCKET", "private");
  const store = objectStorage();
  if (!store) throw Error("missing store");
  return store;
}
it("supports text-only installs and refuses incomplete configuration", () => {
  vi.stubEnv("OBJECT_STORAGE_PROVIDER", "");
  expect(objectStorage()).toBeNull();
  vi.stubEnv("OBJECT_STORAGE_PROVIDER", "s3");
  vi.stubEnv("ENDPOINT", "");
  expect(objectStorage).toThrow(/almacenamiento/);
});
it("writes privately without overwrite and reads bounded bytes", async () => {
  const store = storage(),
    bytes = new Uint8Array([1, 2, 3]);
  const signal = AbortSignal.timeout(1000);
  await store.put("key", bytes, signal);
  expect(send.mock.calls[0][0].input).toMatchObject({
    Bucket: "private",
    Key: "key",
    IfNoneMatch: "*",
    Body: bytes,
  });
  send.mockResolvedValueOnce({
    ContentLength: 3,
    Body: { transformToByteArray: async () => bytes },
  });
  expect(await store.get("key", signal)).toEqual(bytes);
  send.mockResolvedValueOnce({
    ContentLength: 1e10,
    Body: { destroy: vi.fn() },
  });
  await expect(store.get("key", signal)).rejects.toThrow();
  send.mockRejectedValueOnce(new Error("secret"));
  await expect(store.put("key", bytes, signal)).rejects.toThrow(
    /almacenamiento/,
  );
});
it("accepts an existing key only when all original bytes match", async () => {
  const { S3ServiceException } = await import("@aws-sdk/client-s3");
  const conflict = new S3ServiceException({
    name: "PreconditionFailed",
    $fault: "client",
    $metadata: { httpStatusCode: 412 },
  });
  const existing = {
    ContentLength: 2,
    Body: { transformToByteArray: async () => new Uint8Array([1, 2]) },
  };
  const store = storage();
  for (const bytes of [
    [1, 2],
    [1, 3],
  ]) {
    send.mockRejectedValueOnce(conflict).mockResolvedValueOnce(existing);
    const write = store.put(
      "key",
      new Uint8Array(bytes),
      AbortSignal.timeout(2000),
    );
    if (bytes[1] === 2) await expect(write).resolves.toBeUndefined();
    else await expect(write).rejects.toMatchObject({ code: "ORIGINAL_WRITE" });
  }
});
