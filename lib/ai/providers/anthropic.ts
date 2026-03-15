import Anthropic from "@anthropic-ai/sdk";
import type { AIProvider, ChatParams, ChatDelta, CanonicalTool, ChatMessage } from "../types";

function mapToolsToAnthropic(tools: CanonicalTool[]): Anthropic.Tool[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: {
      ...t.input_schema,
      type: "object" as const,
    },
  }));
}

function mapMessages(messages: ChatMessage[]): Anthropic.MessageParam[] {
  const mapped: Anthropic.MessageParam[] = [];

  for (const msg of messages) {
    if (msg.role === "user") {
      mapped.push({ role: "user", content: msg.content as string });
    } else if (msg.role === "assistant") {
      mapped.push({
        role: "assistant",
        content: typeof msg.content === "string"
          ? msg.content
          : msg.content as Anthropic.ContentBlock[],
      });
    } else if (msg.role === "tool") {
      mapped.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: msg.tool_use_id!,
            content: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content),
          },
        ],
      });
    }
  }

  return mapped;
}

export const anthropicProvider: AIProvider = {
  id: "anthropic",
  displayName: "Anthropic",
  models: [
    { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4" },
    { id: "claude-haiku-4-20250414", label: "Claude Haiku 4" },
  ],

  async *chat(params: ChatParams): AsyncIterable<ChatDelta> {
    const client = new Anthropic();

    const createParams: Anthropic.MessageCreateParams = {
      model: params.model,
      max_tokens: params.maxTokens ?? 4096,
      system: params.system,
      messages: mapMessages(params.messages),
      stream: true,
    };

    if (params.tools.length > 0) {
      createParams.tools = mapToolsToAnthropic(params.tools);
    }

    if (params.outputSchema) {
      (createParams as unknown as Record<string, unknown>).output_config = {
        format: {
          type: "json_schema",
          schema: params.outputSchema,
        },
      };
    }

    try {
      const stream = await client.messages.create(createParams);

      let currentToolId: string | undefined;
      let currentToolName: string | undefined;
      let inputBuffer = "";

      for await (const event of stream as AsyncIterable<Anthropic.MessageStreamEvent>) {
        switch (event.type) {
          case "content_block_start": {
            const block = event.content_block;
            if (block.type === "tool_use") {
              currentToolId = block.id;
              currentToolName = block.name;
              inputBuffer = "";
              yield {
                type: "tool_use_start",
                toolUseId: block.id,
                toolName: block.name,
              };
            }
            break;
          }

          case "content_block_delta": {
            const delta = event.delta;
            if (delta.type === "text_delta") {
              yield { type: "text", text: delta.text };
            } else if (delta.type === "input_json_delta") {
              inputBuffer += delta.partial_json;
              yield {
                type: "tool_use_delta",
                toolUseId: currentToolId,
                text: delta.partial_json,
              };
            }
            break;
          }

          case "content_block_stop": {
            if (currentToolName) {
              let parsed: Record<string, unknown> | string;
              try {
                parsed = JSON.parse(inputBuffer) as Record<string, unknown>;
              } catch {
                parsed = inputBuffer;
              }
              yield {
                type: "tool_use_end",
                toolUseId: currentToolId,
                toolName: currentToolName,
                toolInput: typeof parsed === "string" ? { raw: parsed } : parsed,
              };
              currentToolId = undefined;
              currentToolName = undefined;
              inputBuffer = "";
            }
            break;
          }

          case "message_stop": {
            yield { type: "done" };
            break;
          }
        }
      }
    } catch (err) {
      yield {
        type: "error",
        error: err instanceof Error ? err.message : "Anthropic stream failed",
      };
    }
  },
};
