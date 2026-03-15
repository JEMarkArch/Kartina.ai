import {
  GoogleGenerativeAI,
  type FunctionDeclaration,
  type Content,
  type Part,
  SchemaType,
  type GenerativeModel,
} from "@google/generative-ai";
import type { AIProvider, ChatParams, ChatDelta, CanonicalTool, ChatMessage, ContentBlock, JsonSchema } from "../types";

const JSON_SCHEMA_TYPE_MAP: Record<string, SchemaType> = {
  string: SchemaType.STRING,
  number: SchemaType.NUMBER,
  integer: SchemaType.INTEGER,
  boolean: SchemaType.BOOLEAN,
  array: SchemaType.ARRAY,
  object: SchemaType.OBJECT,
};

interface GeminiSchemaNode {
  type?: SchemaType | string;
  description?: string;
  enum?: string[];
  required?: string[];
  properties?: Record<string, GeminiSchemaNode>;
  items?: GeminiSchemaNode;
  [key: string]: unknown;
}

function convertSchemaToGemini(schema: JsonSchema | Record<string, unknown>): GeminiSchemaNode {
  if (!schema || typeof schema !== "object") return schema as GeminiSchemaNode;

  const result: GeminiSchemaNode = {};

  if (schema.type) {
    result.type = JSON_SCHEMA_TYPE_MAP[schema.type as string] ?? schema.type;
  }
  if (schema.description) result.description = schema.description as string;
  if (schema.enum) result.enum = schema.enum as string[];
  if (schema.required) result.required = schema.required as string[];

  if (schema.properties) {
    result.properties = {};
    for (const [key, val] of Object.entries(schema.properties as Record<string, unknown>)) {
      result.properties[key] = convertSchemaToGemini(val as Record<string, unknown>);
    }
  }

  if (schema.items) {
    result.items = convertSchemaToGemini(schema.items as Record<string, unknown>);
  }

  return result;
}

function mapToolsToGemini(tools: CanonicalTool[]): FunctionDeclaration[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: convertSchemaToGemini(t.input_schema) as FunctionDeclaration["parameters"],
  }));
}

function mapMessages(messages: ChatMessage[]): Content[] {
  const contents: Content[] = [];

  for (const msg of messages) {
    switch (msg.role) {
      case "user":
        contents.push({
          role: "user",
          parts: [
            {
              text: typeof msg.content === "string"
                ? msg.content
                : JSON.stringify(msg.content),
            },
          ],
        });
        break;

      case "assistant": {
        const parts: Part[] = [];
        if (typeof msg.content === "string") {
          parts.push({ text: msg.content });
        } else if (Array.isArray(msg.content)) {
          for (const block of msg.content as ContentBlock[]) {
            if (block.type === "text") {
              parts.push({ text: block.text ?? "" });
            } else if (block.type === "tool_use") {
              parts.push({
                functionCall: { name: block.name!, args: block.input as Record<string, string> },
              });
            }
          }
        }
        contents.push({ role: "model", parts });
        break;
      }

      case "tool":
        contents.push({
          role: "function",
          parts: [
            {
              functionResponse: {
                name: msg.name ?? "tool",
                response: typeof msg.content === "string"
                  ? JSON.parse(msg.content)
                  : msg.content as unknown as Record<string, unknown>,
              },
            },
          ],
        });
        break;
    }
  }

  return contents;
}

interface ModelConfig {
  model: string;
  tools?: { functionDeclarations: FunctionDeclaration[] }[];
  generationConfig?: Record<string, unknown>;
  systemInstruction?: string;
}

export const googleProvider: AIProvider = {
  id: "google",
  displayName: "Google",
  models: [
    { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
    { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
  ],

  async *chat(params: ChatParams): AsyncIterable<ChatDelta> {
    const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY ?? "");

    const modelConfig: ModelConfig = {
      model: params.model,
    };

    if (params.tools.length > 0) {
      modelConfig.tools = [
        { functionDeclarations: mapToolsToGemini(params.tools) },
      ];
    }

    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: params.maxTokens ?? 4096,
    };

    if (params.outputSchema) {
      generationConfig.responseMimeType = "application/json";
      generationConfig.responseSchema = convertSchemaToGemini(params.outputSchema);
    }

    modelConfig.generationConfig = generationConfig;
    if (params.system) {
      modelConfig.systemInstruction = params.system;
    }

    const model = genAI.getGenerativeModel(modelConfig);
    const contents = mapMessages(params.messages);

    try {
      const result = await model.generateContentStream({ contents });

      const emittedFunctionCalls = new Set<string>();

      for await (const chunk of result.stream) {
        const candidate = chunk.candidates?.[0];
        if (!candidate?.content?.parts) continue;

        for (const part of candidate.content.parts) {
          if (part.text) {
            yield { type: "text", text: part.text };
          }

          if (part.functionCall) {
            const callId = `gemini_${part.functionCall.name}_${Date.now()}`;

            if (!emittedFunctionCalls.has(part.functionCall.name)) {
              emittedFunctionCalls.add(part.functionCall.name);
              yield {
                type: "tool_use_start",
                toolUseId: callId,
                toolName: part.functionCall.name,
              };
              yield {
                type: "tool_use_end",
                toolUseId: callId,
                toolName: part.functionCall.name,
                toolInput: part.functionCall.args as Record<string, unknown>,
              };
            }
          }
        }

        if (candidate.finishReason === "STOP") {
          yield { type: "done" };
        }
      }
    } catch (err) {
      yield {
        type: "error",
        error: err instanceof Error ? err.message : "Gemini stream failed",
      };
    }
  },
};
