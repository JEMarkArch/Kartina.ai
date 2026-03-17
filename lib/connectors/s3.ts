import type {
  ConnectorProvider,
  DecryptedCredentials,
  RemoteFile,
  TestResult,
} from "./types";

async function getS3Client(
  settings: Record<string, unknown>,
  credentials: DecryptedCredentials
) {
  const {
    S3Client,
  } = await import("@aws-sdk/client-s3");

  return new S3Client({
    region: (settings.region as string) || "us-east-1",
    credentials: {
      accessKeyId: credentials.accessKeyId,
      secretAccessKey: credentials.secretAccessKey,
    },
    ...(settings.endpoint
      ? { endpoint: settings.endpoint as string, forcePathStyle: true }
      : {}),
  });
}

export const S3ConnectorProvider: ConnectorProvider = {
  type: "s3",
  displayName: "Amazon S3",
  icon: "cloud",
  category: "file",
  configFields: [
    {
      key: "bucket",
      label: "Bucket Name",
      type: "text",
      required: true,
      placeholder: "my-data-bucket",
    },
    {
      key: "region",
      label: "Region",
      type: "text",
      required: true,
      placeholder: "us-east-1",
    },
    {
      key: "prefix",
      label: "Path Prefix",
      type: "text",
      required: false,
      placeholder: "data/exports/",
    },
    {
      key: "endpoint",
      label: "Custom Endpoint (S3-compatible)",
      type: "text",
      required: false,
      placeholder: "https://s3.custom.com",
    },
  ],
  credentialFields: [
    {
      key: "accessKeyId",
      label: "Access Key ID",
      type: "text",
      required: true,
      placeholder: "AKIA...",
    },
    {
      key: "secretAccessKey",
      label: "Secret Access Key",
      type: "password",
      required: true,
    },
  ],

  async testConnection(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials
  ): Promise<TestResult> {
    const start = Date.now();
    try {
      const client = await getS3Client(settings, credentials);
      const { HeadBucketCommand } = await import("@aws-sdk/client-s3");
      await client.send(
        new HeadBucketCommand({ Bucket: settings.bucket as string })
      );
      return {
        success: true,
        message: `Connected to bucket "${settings.bucket}"`,
        latencyMs: Date.now() - start,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Connection failed";
      return { success: false, message, latencyMs: Date.now() - start };
    }
  },

  async listFiles(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    path?: string
  ): Promise<RemoteFile[]> {
    try {
      const client = await getS3Client(settings, credentials);
      const { ListObjectsV2Command } = await import("@aws-sdk/client-s3");
      const prefix = path || (settings.prefix as string) || "";

      const response = await client.send(
        new ListObjectsV2Command({
          Bucket: settings.bucket as string,
          Prefix: prefix,
          MaxKeys: 100,
        })
      );

      return (response.Contents || []).map((obj) => ({
        name: obj.Key?.split("/").pop() || obj.Key || "",
        path: obj.Key || "",
        size: obj.Size || 0,
        lastModified: obj.LastModified?.toISOString() || "",
      }));
    } catch {
      return [];
    }
  },

  async downloadFile(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    filePath: string
  ): Promise<Buffer> {
    const client = await getS3Client(settings, credentials);
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");

    const response = await client.send(
      new GetObjectCommand({
        Bucket: settings.bucket as string,
        Key: filePath,
      })
    );

    const stream = response.Body;
    if (!stream) throw new Error("Empty response body from S3");

    const chunks: Uint8Array[] = [];
    const reader = stream.transformToWebStream().getReader();
    let done = false;
    while (!done) {
      const result = await reader.read();
      done = result.done;
      if (result.value) chunks.push(result.value);
    }

    return Buffer.concat(chunks);
  },
};
