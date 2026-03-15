export interface JsonSchema {
  type: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  enum?: (string | number)[];
  description?: string;
  [key: string]: unknown;
}

export interface ContentBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
}

export interface CanonicalTool {
  name: string;
  description: string;
  input_schema: JsonSchema;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string | ContentBlock[];
  tool_use_id?: string;
  name?: string;
}

export interface ChatParams {
  model: string;
  system: string;
  messages: ChatMessage[];
  tools: CanonicalTool[];
  outputSchema?: JsonSchema;
  maxTokens?: number;
}

export interface ChatDelta {
  type: 'text' | 'tool_use_start' | 'tool_use_delta' | 'tool_use_end' | 'done' | 'error';
  text?: string;
  toolName?: string;
  toolInput?: Record<string, unknown>;
  toolUseId?: string;
  error?: string;
}

export interface AIProvider {
  id: string;
  displayName: string;
  models: { id: string; label: string }[];
  chat(params: ChatParams): AsyncIterable<ChatDelta>;
}
