import type {
  ConnectorProvider,
  DecryptedCredentials,
  TestResult,
} from "./types";

interface DatabricksStatementResponse {
  status?: { state?: string; error?: { message?: string } };
  manifest?: { schema?: { columns?: Array<{ name: string }> } };
  result?: { data_array?: unknown[][] };
  statement_id?: string;
}

async function executeStatement(
  host: string,
  httpPath: string,
  token: string,
  query: string,
  catalog?: string,
  schema?: string
): Promise<DatabricksStatementResponse> {
  const url = `https://${host}/api/2.0/sql/statements`;

  const body: Record<string, unknown> = {
    statement: query,
    warehouse_id: httpPath.split("/").pop(),
    wait_timeout: "30s",
  };

  if (catalog) body.catalog = catalog;
  if (schema) body.schema = schema;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Databricks API error (${response.status}): ${text}`);
  }

  return response.json() as Promise<DatabricksStatementResponse>;
}

export const DatabricksConnectorProvider: ConnectorProvider = {
  type: "databricks",
  displayName: "Databricks",
  icon: "database",
  category: "database",
  configFields: [
    {
      key: "host",
      label: "Host",
      type: "text",
      required: true,
      placeholder: "workspace-id.cloud.databricks.com",
    },
    {
      key: "httpPath",
      label: "HTTP Path",
      type: "text",
      required: true,
      placeholder: "/sql/1.0/warehouses/...",
    },
    {
      key: "catalog",
      label: "Catalog",
      type: "text",
      required: false,
      placeholder: "main",
    },
    {
      key: "schema",
      label: "Schema",
      type: "text",
      required: false,
      placeholder: "default",
    },
  ],
  credentialFields: [
    {
      key: "token",
      label: "Access Token",
      type: "password",
      required: true,
      placeholder: "Databricks personal access token",
    },
  ],

  async testConnection(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials
  ): Promise<TestResult> {
    const start = Date.now();
    try {
      const result = await executeStatement(
        settings.host as string,
        settings.httpPath as string,
        credentials.token,
        "SELECT 1",
        settings.catalog as string | undefined,
        settings.schema as string | undefined
      );

      if (result.status?.state === "FAILED") {
        throw new Error(
          result.status.error?.message || "Statement execution failed"
        );
      }

      return {
        success: true,
        message: "Connected to Databricks SQL warehouse",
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
    const result = await executeStatement(
      settings.host as string,
      settings.httpPath as string,
      credentials.token,
      query,
      settings.catalog as string | undefined,
      settings.schema as string | undefined
    );

    if (result.status?.state === "FAILED") {
      throw new Error(
        result.status.error?.message || "Query execution failed"
      );
    }

    const headers =
      result.manifest?.schema?.columns?.map((c) => c.name) || [];
    const rows = result.result?.data_array || [];

    return { headers, rows };
  },
};
