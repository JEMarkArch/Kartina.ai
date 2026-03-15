import type { ConnectorProvider } from "./types";
import { S3ConnectorProvider } from "./s3";
import { HttpConnectorProvider } from "./http";

const providers = new Map<string, ConnectorProvider>([
  ["s3", S3ConnectorProvider],
  ["http", HttpConnectorProvider],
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
