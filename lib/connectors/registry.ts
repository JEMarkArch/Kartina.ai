import type { ConnectorProvider } from "./types";
import { S3ConnectorProvider } from "./s3";
import { HttpConnectorProvider } from "./http";
import { GCSConnectorProvider } from "./gcs";
import { AzureBlobConnectorProvider } from "./azure";
import { SFTPConnectorProvider } from "./sftp";
import { GoogleSheetsConnectorProvider } from "./google-sheets";
import { DatabricksConnectorProvider } from "./databricks";
import { SnowflakeConnectorProvider } from "./snowflake";
import { BigQueryConnectorProvider } from "./bigquery";
import { PostgresConnectorProvider } from "./postgres";
import { MysqlConnectorProvider } from "./mysql";

const providers = new Map<string, ConnectorProvider>([
  ["s3", S3ConnectorProvider],
  ["http", HttpConnectorProvider],
  ["gcs", GCSConnectorProvider],
  ["azure_blob", AzureBlobConnectorProvider],
  ["sftp", SFTPConnectorProvider],
  ["google_sheets", GoogleSheetsConnectorProvider],
  ["databricks", DatabricksConnectorProvider],
  ["snowflake", SnowflakeConnectorProvider],
  ["bigquery", BigQueryConnectorProvider],
  ["postgres", PostgresConnectorProvider],
  ["mysql", MysqlConnectorProvider],
]);

export function getConnectorProvider(
  type: string
): ConnectorProvider | undefined {
  return providers.get(type);
}

export function getAllProviders(): ConnectorProvider[] {
  return Array.from(providers.values());
}

export function getProviderTypes(): string[] {
  return Array.from(providers.keys());
}
