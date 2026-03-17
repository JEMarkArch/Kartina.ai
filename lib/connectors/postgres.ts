import type {
  ConnectorProvider,
  DecryptedCredentials,
  TestResult,
} from "./types";

interface PgQueryResult {
  fields: Array<{ name: string }>;
  rows: Record<string, unknown>[];
}

interface PgClient {
  connect: () => Promise<void>;
  query: (text: string) => Promise<PgQueryResult>;
  end: () => Promise<void>;
}

interface PgModule {
  default: { Client: new (opts: Record<string, unknown>) => PgClient };
}

async function createClient(
  settings: Record<string, unknown>,
  credentials: DecryptedCredentials
): Promise<PgClient> {
  const mod = (await import("pg")) as unknown as PgModule;
  const { Client } = mod.default;

  const ssl =
    credentials.ssl === "true" ? { rejectUnauthorized: false } : false;

  const client = new Client({
    host: settings.host as string,
    port: Number(settings.port) || 5432,
    database: settings.database as string,
    user: credentials.user,
    password: credentials.password,
    ssl,
  });

  await client.connect();
  return client;
}

export const PostgresConnectorProvider: ConnectorProvider = {
  type: "postgres",
  displayName: "PostgreSQL",
  icon: "database",
  category: "database",
  configFields: [
    {
      key: "host",
      label: "Host",
      type: "text",
      required: true,
      placeholder: "localhost",
    },
    {
      key: "port",
      label: "Port",
      type: "number",
      required: true,
      placeholder: "5432",
    },
    {
      key: "database",
      label: "Database",
      type: "text",
      required: true,
      placeholder: "my_database",
    },
  ],
  credentialFields: [
    {
      key: "user",
      label: "User",
      type: "text",
      required: true,
      placeholder: "postgres",
    },
    {
      key: "password",
      label: "Password",
      type: "password",
      required: true,
    },
    {
      key: "ssl",
      label: "SSL",
      type: "text",
      required: false,
      placeholder: "true or false",
    },
  ],

  async testConnection(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials
  ): Promise<TestResult> {
    const start = Date.now();
    try {
      const client = await createClient(settings, credentials);
      await client.query("SELECT 1");
      await client.end();

      return {
        success: true,
        message: `Connected to PostgreSQL at ${settings.host}:${settings.port}`,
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
    const client = await createClient(settings, credentials);
    try {
      const result = await client.query(query);
      const headers = result.fields.map((f) => f.name);
      const rows = result.rows.map((row) =>
        headers.map((h) => row[h])
      );
      return { headers, rows };
    } finally {
      await client.end();
    }
  },
};
