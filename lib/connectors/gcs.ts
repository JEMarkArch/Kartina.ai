import type {
  ConnectorProvider,
  DecryptedCredentials,
  RemoteFile,
  TestResult,
} from "./types";

async function getGCSClient(credentials: DecryptedCredentials) {
  const { Storage } = await import("@google-cloud/storage");

  const serviceAccount = JSON.parse(credentials.serviceAccountJson);
  return new Storage({
    projectId: serviceAccount.project_id,
    credentials: serviceAccount,
  });
}

export const GCSConnectorProvider: ConnectorProvider = {
  type: "gcs",
  displayName: "Google Cloud Storage",
  icon: "cloud",
  category: "file",
  configFields: [
    {
      key: "bucket",
      label: "Bucket Name",
      type: "text",
      required: true,
      placeholder: "my-gcs-bucket",
    },
    {
      key: "prefix",
      label: "Path Prefix",
      type: "text",
      required: false,
      placeholder: "data/exports/",
    },
  ],
  credentialFields: [
    {
      key: "serviceAccountJson",
      label: "Service Account JSON",
      type: "password",
      required: true,
      placeholder: '{"type":"service_account","project_id":"..."}',
    },
  ],

  async testConnection(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials
  ): Promise<TestResult> {
    const start = Date.now();
    try {
      const storage = await getGCSClient(credentials);
      const bucket = storage.bucket(settings.bucket as string);
      await bucket.exists();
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
      const storage = await getGCSClient(credentials);
      const bucket = storage.bucket(settings.bucket as string);
      const prefix = path || (settings.prefix as string) || "";

      const [files] = await bucket.getFiles({
        prefix,
        maxResults: 100,
      });

      return files.map((file) => ({
        name: file.name.split("/").pop() || file.name,
        path: file.name,
        size: Number(file.metadata.size) || 0,
        lastModified:
          typeof file.metadata.updated === "string"
            ? file.metadata.updated
            : "",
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
    const storage = await getGCSClient(credentials);
    const bucket = storage.bucket(settings.bucket as string);
    const file = bucket.file(filePath);

    const [contents] = await file.download();
    return Buffer.from(contents);
  },
};
