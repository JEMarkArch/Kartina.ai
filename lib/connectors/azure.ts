import type {
  ConnectorProvider,
  DecryptedCredentials,
  RemoteFile,
  TestResult,
} from "./types";

async function getAzureContainerClient(
  settings: Record<string, unknown>,
  credentials: DecryptedCredentials
) {
  const { BlobServiceClient } = await import("@azure/storage-blob");

  const blobService = BlobServiceClient.fromConnectionString(
    credentials.connectionString
  );
  return blobService.getContainerClient(settings.containerName as string);
}

export const AzureBlobConnectorProvider: ConnectorProvider = {
  type: "azure_blob",
  displayName: "Azure Blob Storage",
  icon: "cloud",
  category: "file",
  configFields: [
    {
      key: "containerName",
      label: "Container Name",
      type: "text",
      required: true,
      placeholder: "my-container",
    },
    {
      key: "accountName",
      label: "Storage Account Name",
      type: "text",
      required: true,
      placeholder: "mystorageaccount",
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
      key: "connectionString",
      label: "Connection String",
      type: "password",
      required: true,
      placeholder: "DefaultEndpointsProtocol=https;AccountName=...",
    },
  ],

  async testConnection(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials
  ): Promise<TestResult> {
    const start = Date.now();
    try {
      const containerClient = await getAzureContainerClient(
        settings,
        credentials
      );
      await containerClient.getProperties();
      return {
        success: true,
        message: `Connected to container "${settings.containerName}"`,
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
      const containerClient = await getAzureContainerClient(
        settings,
        credentials
      );
      const prefix = path || (settings.prefix as string) || "";

      const files: RemoteFile[] = [];
      let count = 0;
      for await (const blob of containerClient.listBlobsFlat({ prefix })) {
        if (count >= 100) break;
        files.push({
          name: blob.name.split("/").pop() || blob.name,
          path: blob.name,
          size: blob.properties.contentLength || 0,
          lastModified: blob.properties.lastModified?.toISOString() || "",
        });
        count++;
      }

      return files;
    } catch {
      return [];
    }
  },

  async downloadFile(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    filePath: string
  ): Promise<Buffer> {
    const containerClient = await getAzureContainerClient(
      settings,
      credentials
    );
    const blobClient = containerClient.getBlobClient(filePath);
    const response = await blobClient.download(0);

    const readableStream = response.readableStreamBody;
    if (!readableStream) throw new Error("Empty response body from Azure Blob");

    const chunks: Uint8Array[] = [];
    for await (const chunk of readableStream as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }

    return Buffer.concat(chunks);
  },
};
