import type {
  ConnectorProvider,
  DecryptedCredentials,
  RemoteFile,
  TestResult,
} from "./types";

async function getSFTPClient(
  settings: Record<string, unknown>,
  credentials: DecryptedCredentials
) {
  const SftpClient = (await import("ssh2-sftp-client")).default;
  const sftp = new SftpClient();

  const config: Record<string, unknown> = {
    host: settings.host as string,
    port: Number(settings.port) || 22,
    username: credentials.username,
  };

  if (credentials.privateKey) {
    config.privateKey = credentials.privateKey;
  } else {
    config.password = credentials.password;
  }

  await sftp.connect(config);
  return sftp;
}

export const SFTPConnectorProvider: ConnectorProvider = {
  type: "sftp",
  displayName: "SFTP Server",
  icon: "server",
  category: "file",
  configFields: [
    {
      key: "host",
      label: "Host",
      type: "text",
      required: true,
      placeholder: "sftp.example.com",
    },
    {
      key: "port",
      label: "Port",
      type: "number",
      required: true,
      placeholder: "22",
    },
    {
      key: "remotePath",
      label: "Remote Path",
      type: "text",
      required: false,
      placeholder: "/home/user/data",
    },
  ],
  credentialFields: [
    {
      key: "username",
      label: "Username",
      type: "text",
      required: true,
      placeholder: "sftpuser",
    },
    {
      key: "password",
      label: "Password",
      type: "password",
      required: true,
      placeholder: "Enter password",
    },
    {
      key: "privateKey",
      label: "Private Key (PEM)",
      type: "password",
      required: false,
      placeholder: "-----BEGIN RSA PRIVATE KEY-----",
    },
  ],

  async testConnection(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials
  ): Promise<TestResult> {
    const start = Date.now();
    let sftp: Awaited<ReturnType<typeof getSFTPClient>> | null = null;
    try {
      sftp = await getSFTPClient(settings, credentials);
      const remotePath = (settings.remotePath as string) || "/";
      await sftp.list(remotePath);
      return {
        success: true,
        message: `Connected to ${settings.host}:${settings.port}`,
        latencyMs: Date.now() - start,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Connection failed";
      return { success: false, message, latencyMs: Date.now() - start };
    } finally {
      if (sftp) await sftp.end();
    }
  },

  async listFiles(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    path?: string
  ): Promise<RemoteFile[]> {
    let sftp: Awaited<ReturnType<typeof getSFTPClient>> | null = null;
    try {
      sftp = await getSFTPClient(settings, credentials);
      const remotePath =
        path || (settings.remotePath as string) || "/";

      const listing = await sftp.list(remotePath);

      return listing
        .filter((item) => item.type !== "d")
        .slice(0, 100)
        .map((item) => ({
          name: item.name,
          path: `${remotePath.replace(/\/$/, "")}/${item.name}`,
          size: item.size,
          lastModified: new Date(item.modifyTime).toISOString(),
        }));
    } catch {
      return [];
    } finally {
      if (sftp) await sftp.end();
    }
  },

  async downloadFile(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    filePath: string
  ): Promise<Buffer> {
    let sftp: Awaited<ReturnType<typeof getSFTPClient>> | null = null;
    try {
      sftp = await getSFTPClient(settings, credentials);
      const buffer = await sftp.get(filePath);

      if (Buffer.isBuffer(buffer)) return buffer;
      if (typeof buffer === "string") return Buffer.from(buffer);
      throw new Error("Unexpected response type from SFTP download");
    } finally {
      if (sftp) await sftp.end();
    }
  },
};
