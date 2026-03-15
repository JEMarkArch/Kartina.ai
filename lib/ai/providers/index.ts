import { anthropicProvider } from "./anthropic";
import { openaiProvider } from "./openai";
import { googleProvider } from "./google";
import type { AIProvider } from "../types";

const providers: AIProvider[] = [
  anthropicProvider,
  openaiProvider,
  googleProvider,
];

const providerMap = new Map(providers.map((p) => [p.id, p]));

const modelToProvider = new Map<string, AIProvider>();
for (const provider of providers) {
  for (const model of provider.models) {
    modelToProvider.set(model.id, provider);
  }
}

export function getProvider(providerId: string): AIProvider {
  const provider = providerMap.get(providerId);
  if (!provider) {
    throw new Error(`Unknown provider: ${providerId}`);
  }
  return provider;
}

export function getAllProviders(): AIProvider[] {
  return providers;
}

export function getProviderForModel(modelId: string): AIProvider {
  const provider = modelToProvider.get(modelId);
  if (!provider) {
    throw new Error(`No provider found for model: ${modelId}`);
  }
  return provider;
}
