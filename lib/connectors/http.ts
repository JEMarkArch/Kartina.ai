import type {
  ConnectorProvider,
  DecryptedCredentials,
  RemoteFile,
  TestResult,
} from "./types";

function buildHeaders(
  credentials: DecryptedCredentials
): Record<string, string> {
  const headers: Record<string, string> = {};

  if (credentials.authType === "bearer" && credentials.token) {
    headers["Authorization"] = `Bearer ${credentials.token}`;
  } else if (
    credentials.authType === "basic" &&
    credentials.username &&
    credentials.password
  ) {
    const encoded = Buffer.from(
      `${credentials.username}:${credentials.password}`
    ).toString("base64");
    headers["Authorization"] = `Basic ${encoded}`;
  }

  return headers;
}

export const HttpConnectorProvider: ConnectorProvider = {
  type: "http",
  displayName: "HTTP / URL",
  icon: "globe",
  category: "file",
  configFields: [
    {
      key: "url",
      label: "File URL",
      type: "text",
      required: true,
      placeholder: "https://example.com/data.csv",
    },
    {
      key: "method",
      label: "HTTP Method",
      type: "select",
      required: false,
      options: ["GET", "POST"],
    },
  ],
  credentialFields: [
    {
      key: "authType",
      label: "Auth Type",
      type: "select" as "text",
      required: false,
      placeholder: "none",
    },
    {
      key: "token",
      label: "Bearer Token",
      type: "password",
      required: false,
      placeholder: "Token (if using bearer auth)",
    },
    {
      key: "username",
      label: "Username",
      type: "text",
      required: false,
      placeholder: "Username (if using basic auth)",
    },
    {
      key: "password",
      label: "Password",
      type: "password",
      required: false,
      placeholder: "Password (if using basic auth)",
    },
  ],

  async testConnection(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials
  ): Promise<TestResult> {
    const start = Date.now();
    try {
      const url = settings.url as string;
      if (!url) throw new Error("URL is required");

      const headers = buildHeaders(credentials);
      const response = await fetch(url, { method: "HEAD", headers });

      if (!response.ok) {
        return {
          success: false,
          message: `HTTP ${response.status}: ${response.statusText}`,
          latencyMs: Date.now() - start,
        };
      }

      return {
        success: true,
        message: `Reachable (${response.status})`,
        latencyMs: Date.now() - start,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Connection failed";
      return { success: false, message, latencyMs: Date.now() - start };
    }
  },

  async listFiles(
    settings: Record<string, unknown>,
    _credentials: DecryptedCredentials
  ): Promise<RemoteFile[]> {
    const url = settings.url as string;
    if (!url) return [];

    const filename = url.split("/").pop() || "file";
    return [
      {
        name: filename,
        path: url,
        size: 0,
        lastModified: new Date().toISOString(),
      },
    ];
  },

  async downloadFile(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    filePath: string
  ): Promise<Buffer> {
    const url = filePath || (settings.url as string);
    if (!url) throw new Error("No URL provided");

    const headers = buildHeaders(credentials);
    const method = (settings.method as string) || "GET";

    const response = await fetch(url, { method, headers });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  },
};
