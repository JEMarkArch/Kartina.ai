export interface TestResult {
  success: boolean;
  message: string;
  latencyMs?: number;
}

export interface RemoteFile {
  name: string;
  path: string;
  size: number;
  lastModified: string;
  mimeType?: string;
}

export interface ConnectorConfig {
  id: string;
  type: string;
  name: string;
  settings: Record<string, unknown>;
  credentialsEncrypted: string;
  autoSync: boolean;
  syncSchedule?: string;
  lastSyncAt?: string;
  status: "active" | "error" | "disabled";
  createdBy: string;
}

export interface DecryptedCredentials {
  [key: string]: string;
}

export interface ConnectorProvider {
  type: string;
  displayName: string;
  icon: string;
  category: "file" | "spreadsheet" | "database";
  configFields: Array<{
    key: string;
    label: string;
    type: "text" | "password" | "select" | "number";
    required: boolean;
    placeholder?: string;
    options?: string[];
  }>;
  credentialFields: Array<{
    key: string;
    label: string;
    type: "text" | "password";
    required: boolean;
    placeholder?: string;
  }>;
  testConnection: (
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials
  ) => Promise<TestResult>;
  listFiles: (
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    path?: string
  ) => Promise<RemoteFile[]>;
  downloadFile: (
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    filePath: string
  ) => Promise<Buffer>;
  fetchRows?: (
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    query: string
  ) => Promise<{ headers: string[]; rows: unknown[][] }>;
}
