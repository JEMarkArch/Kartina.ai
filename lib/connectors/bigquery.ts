import type {
  ConnectorProvider,
  DecryptedCredentials,
  TestResult,
} from "./types";

interface BigQueryClient {
  query: (opts: {
    query: string;
  }) => Promise<[Record<string, unknown>[], unknown]>;
}

interface BigQueryModule {
  BigQuery: new (opts: {
    projectId: string;
    credentials: Record<string, unknown>;
  }) => BigQueryClient;
}

function buildClient(
  settings: Record<string, unknown>,
  credentials: DecryptedCredentials
): Promise<BigQueryClient> {
  return import("@google-cloud/bigquery").then((mod: unknown) => {
    const { BigQuery } = mod as BigQueryModule;
    const serviceAccount = JSON.parse(credentials.serviceAccountJson);
    return new BigQuery({
      projectId: settings.projectId as string,
      credentials: serviceAccount,
    });
  });
}

export const BigQueryConnectorProvider: ConnectorProvider = {
  type: "bigquery",
  displayName: "Google BigQuery",
  icon: "database",
  category: "database",
  configFields: [
    {
      key: "projectId",
      label: "Project ID",
      type: "text",
      required: true,
      placeholder: "my-gcp-project",
    },
    {
      key: "datasetId",
      label: "Dataset ID",
      type: "text",
      required: false,
      placeholder: "my_dataset",
    },
  ],
  credentialFields: [
    {
      key: "serviceAccountJson",
      label: "Service Account JSON",
      type: "password",
      required: true,
      placeholder: '{"type":"service_account",...}',
    },
  ],

  async testConnection(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials
  ): Promise<TestResult> {
    const start = Date.now();
    try {
      const client = await buildClient(settings, credentials);
      await client.query({ query: "SELECT 1" });

      return {
        success: true,
        message: `Connected to BigQuery project "${settings.projectId}"`,
        latencyMs: Date.now() - start,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Connection failed";
      return { success: false, message, latencyMs: Date.now() - start };
    }
  },

  async listFiles(): Promise<never[]> {
    return [];
  },

  async downloadFile(): Promise<Buffer> {
    throw new Error("Not supported for database connectors");
  },

  async fetchRows(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    query: string
  ): Promise<{ headers: string[]; rows: unknown[][] }> {
    const client = await buildClient(settings, credentials);
    const [resultRows] = await client.query({ query });

    const headers =
      resultRows.length > 0 ? Object.keys(resultRows[0]) : [];
    const rows = resultRows.map((row) =>
      headers.map((h) => row[h])
    );

    return { headers, rows };
  },
};
