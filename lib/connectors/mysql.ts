import type {
  ConnectorProvider,
  DecryptedCredentials,
  TestResult,
} from "./types";

interface MysqlFieldInfo {
  name: string;
}

interface MysqlConnection {
  execute: (
    sql: string
  ) => Promise<[Record<string, unknown>[], MysqlFieldInfo[]]>;
  end: () => Promise<void>;
}

interface MysqlModule {
  createConnection: (opts: Record<string, unknown>) => Promise<MysqlConnection>;
}

async function createConnection(
  settings: Record<string, unknown>,
  credentials: DecryptedCredentials
): Promise<MysqlConnection> {
  const mysql = (await import("mysql2/promise")) as unknown as MysqlModule;

  return mysql.createConnection({
    host: settings.host as string,
    port: Number(settings.port) || 3306,
    database: settings.database as string,
    user: credentials.user,
    password: credentials.password,
  });
}

export const MysqlConnectorProvider: ConnectorProvider = {
  type: "mysql",
  displayName: "MySQL",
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
      placeholder: "3306",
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
      placeholder: "root",
    },
    {
      key: "password",
      label: "Password",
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
      const conn = await createConnection(settings, credentials);
      await conn.execute("SELECT 1");
      await conn.end();

      return {
        success: true,
        message: `Connected to MySQL at ${settings.host}:${settings.port}`,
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
    const conn = await createConnection(settings, credentials);
    try {
      const [resultRows, fields] = await conn.execute(query);
      const headers = fields.map((f) => f.name);
      const rows = resultRows.map((row) =>
        headers.map((h) => row[h])
      );
      return { headers, rows };
    } finally {
      await conn.end();
    }
  },
};
