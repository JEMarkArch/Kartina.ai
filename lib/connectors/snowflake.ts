import type {
  ConnectorProvider,
  DecryptedCredentials,
  TestResult,
} from "./types";

interface SnowflakeRow {
  [key: string]: unknown;
}

interface SnowflakeStatement {
  execute: () => void;
}

interface SnowflakeConnection {
  connect: (cb: (err: Error | undefined) => void) => void;
  execute: (opts: {
    sqlText: string;
    complete: (
      err: Error | undefined,
      stmt: SnowflakeStatement,
      rows: SnowflakeRow[] | undefined
    ) => void;
  }) => void;
  destroy: (cb: (err: Error | undefined) => void) => void;
}

interface SnowflakeSdk {
  createConnection: (opts: Record<string, unknown>) => SnowflakeConnection;
}

async function getConnection(
  settings: Record<string, unknown>,
  credentials: DecryptedCredentials
): Promise<{ conn: SnowflakeConnection; sdk: SnowflakeSdk }> {
  const sdk = (await import("snowflake-sdk")) as unknown as SnowflakeSdk;

  const conn = sdk.createConnection({
    account: settings.account as string,
    username: credentials.username,
    password: credentials.password,
    warehouse: settings.warehouse as string,
    database: settings.database as string,
    schema: (settings.schema as string) || "PUBLIC",
  });

  await new Promise<void>((resolve, reject) => {
    conn.connect((err) => (err ? reject(err) : resolve()));
  });

  return { conn, sdk };
}

function executeQuery(
  conn: SnowflakeConnection,
  query: string
): Promise<SnowflakeRow[]> {
  return new Promise((resolve, reject) => {
    conn.execute({
      sqlText: query,
      complete: (err, _stmt, rows) => {
        if (err) return reject(err);
        resolve(rows || []);
      },
    });
  });
}

function destroyConnection(conn: SnowflakeConnection): Promise<void> {
  return new Promise((resolve) => {
    conn.destroy(() => resolve());
  });
}

export const SnowflakeConnectorProvider: ConnectorProvider = {
  type: "snowflake",
  displayName: "Snowflake",
  icon: "snowflake",
  category: "database",
  configFields: [
    {
      key: "account",
      label: "Account Identifier",
      type: "text",
      required: true,
      placeholder: "xy12345.us-east-1",
    },
    {
      key: "warehouse",
      label: "Warehouse",
      type: "text",
      required: true,
      placeholder: "COMPUTE_WH",
    },
    {
      key: "database",
      label: "Database",
      type: "text",
      required: true,
      placeholder: "MY_DATABASE",
    },
    {
      key: "schema",
      label: "Schema",
      type: "text",
      required: false,
      placeholder: "PUBLIC",
    },
  ],
  credentialFields: [
    {
      key: "username",
      label: "Username",
      type: "text",
      required: true,
      placeholder: "my_user",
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
      const { conn } = await getConnection(settings, credentials);
      await executeQuery(conn, "SELECT 1");
      await destroyConnection(conn);

      return {
        success: true,
        message: `Connected to Snowflake account "${settings.account}"`,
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
    const { conn } = await getConnection(settings, credentials);
    try {
      const resultRows = await executeQuery(conn, query);
      const headers =
        resultRows.length > 0 ? Object.keys(resultRows[0]) : [];
      const rows = resultRows.map((row) =>
        headers.map((h) => row[h])
      );
      return { headers, rows };
    } finally {
      await destroyConnection(conn);
    }
  },
};
