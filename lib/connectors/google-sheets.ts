import crypto from "crypto";
import type {
  ConnectorProvider,
  DecryptedCredentials,
  RemoteFile,
  TestResult,
} from "./types";

function base64url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input) : input;
  return buf.toString("base64url");
}

async function getAccessToken(credentials: DecryptedCredentials): Promise<string> {
  const serviceAccount = JSON.parse(credentials.serviceAccountJson);
  const now = Math.floor(Date.now() / 1000);

  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );

  const signatureInput = `${header}.${payload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signatureInput);
  const signature = signer.sign(serviceAccount.private_key, "base64url");

  const jwt = `${signatureInput}.${signature}`;

  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${encodeURIComponent(jwt)}`,
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Token exchange failed (${resp.status}): ${body}`);
  }

  const data = (await resp.json()) as { access_token: string };
  return data.access_token;
}

interface SheetProperties {
  title: string;
  sheetId: number;
  gridProperties?: { rowCount: number; columnCount: number };
}

interface SpreadsheetMetadata {
  spreadsheetId: string;
  properties: { title: string };
  sheets: Array<{ properties: SheetProperties }>;
}

async function getSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetMetadata> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Sheets API error (${resp.status}): ${body}`);
  }

  return (await resp.json()) as SpreadsheetMetadata;
}

async function getSheetValues(
  spreadsheetId: string,
  sheetName: string,
  accessToken: string
): Promise<string[][]> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(sheetName)}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Sheets API error (${resp.status}): ${body}`);
  }

  const data = (await resp.json()) as { values?: string[][] };
  return data.values ?? [];
}

function valuesToCsv(values: string[][]): string {
  return values
    .map((row) =>
      row
        .map((cell) => {
          const str = String(cell ?? "");
          if (str.includes(",") || str.includes('"') || str.includes("\n")) {
            return `"${str.replace(/"/g, '""')}"`;
          }
          return str;
        })
        .join(",")
    )
    .join("\n");
}

export const GoogleSheetsConnectorProvider: ConnectorProvider = {
  type: "google_sheets",
  displayName: "Google Sheets",
  icon: "sheet",
  category: "spreadsheet",
  configFields: [
    {
      key: "spreadsheetId",
      label: "Spreadsheet ID",
      type: "text",
      required: true,
      placeholder: "The spreadsheet ID from the URL",
    },
    {
      key: "sheetName",
      label: "Sheet Name",
      type: "text",
      required: false,
      placeholder: "Specific sheet name (default: first sheet)",
    },
  ],
  credentialFields: [
    {
      key: "serviceAccountJson",
      label: "Service Account JSON Key",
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
      const accessToken = await getAccessToken(credentials);
      const meta = await getSpreadsheetMetadata(
        settings.spreadsheetId as string,
        accessToken
      );
      const sheetCount = meta.sheets.length;
      return {
        success: true,
        message: `Connected to "${meta.properties.title}" (${sheetCount} sheet${sheetCount === 1 ? "" : "s"})`,
        latencyMs: Date.now() - start,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Connection failed";
      return { success: false, message, latencyMs: Date.now() - start };
    }
  },

  async listFiles(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials
  ): Promise<RemoteFile[]> {
    try {
      const accessToken = await getAccessToken(credentials);
      const meta = await getSpreadsheetMetadata(
        settings.spreadsheetId as string,
        accessToken
      );

      return meta.sheets.map((sheet) => {
        const props = sheet.properties;
        const rows = props.gridProperties?.rowCount ?? 0;
        const cols = props.gridProperties?.columnCount ?? 0;
        return {
          name: props.title,
          path: props.title,
          size: rows * cols,
          lastModified: new Date().toISOString(),
          mimeType: "application/vnd.google-apps.spreadsheet",
        };
      });
    } catch {
      return [];
    }
  },

  async downloadFile(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    filePath: string
  ): Promise<Buffer> {
    const accessToken = await getAccessToken(credentials);
    const sheetName = filePath || (settings.sheetName as string) || "";

    let targetSheet = sheetName;
    if (!targetSheet) {
      const meta = await getSpreadsheetMetadata(
        settings.spreadsheetId as string,
        accessToken
      );
      targetSheet = meta.sheets[0]?.properties.title ?? "Sheet1";
    }

    const values = await getSheetValues(
      settings.spreadsheetId as string,
      targetSheet,
      accessToken
    );

    return Buffer.from(valuesToCsv(values), "utf-8");
  },

  async fetchRows(
    settings: Record<string, unknown>,
    credentials: DecryptedCredentials,
    query: string
  ): Promise<{ headers: string[]; rows: unknown[][] }> {
    const accessToken = await getAccessToken(credentials);
    const sheetName =
      query || (settings.sheetName as string) || "";

    let targetSheet = sheetName;
    if (!targetSheet) {
      const meta = await getSpreadsheetMetadata(
        settings.spreadsheetId as string,
        accessToken
      );
      targetSheet = meta.sheets[0]?.properties.title ?? "Sheet1";
    }

    const values = await getSheetValues(
      settings.spreadsheetId as string,
      targetSheet,
      accessToken
    );

    if (values.length === 0) {
      return { headers: [], rows: [] };
    }

    const [headerRow, ...dataRows] = values;
    return {
      headers: headerRow.map(String),
      rows: dataRows,
    };
  },
};
