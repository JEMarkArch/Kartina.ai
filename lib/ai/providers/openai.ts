import OpenAI from "openai";
import type { AIProvider, ChatParams, ChatDelta, CanonicalTool, ChatMessage, ContentBlock } from "../types";

function mapToolsToOpenAI(
  tools: CanonicalTool[]
): OpenAI.ChatCompletionTool[] {
  return tools.map((t) => ({
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.input_schema,
      strict: true,
    },
  }));
}

function mapMessages(
  system: string,
  messages: ChatMessage[]
): OpenAI.ChatCompletionMessageParam[] {
  const out: OpenAI.ChatCompletionMessageParam[] = [
    { role: "system", content: system },
  ];

  for (const msg of messages) {
    switch (msg.role) {
      case "user":
        out.push({
          role: "user",
          content: typeof msg.content === "string"
            ? msg.content
            : JSON.stringify(msg.content),
        });
        break;

      case "assistant": {
        const assistantMsg: OpenAI.ChatCompletionAssistantMessageParam = {
          role: "assistant",
        };
        if (typeof msg.content === "string") {
          assistantMsg.content = msg.content;
        } else if (Array.isArray(msg.content)) {
          const toolCalls: OpenAI.ChatCompletionMessageToolCall[] = [];
          let textContent = "";
          for (const block of msg.content as ContentBlock[]) {
            if (block.type === "text") {
              textContent += block.text;
            } else if (block.type === "tool_use") {
              toolCalls.push({
                id: block.id!,
                type: "function",
                function: {
                  name: block.name!,
                  arguments: JSON.stringify(block.input),
                },
              });
            }
          }
          if (textContent) assistantMsg.content = textContent;
          if (toolCalls.length > 0) assistantMsg.tool_calls = toolCalls;
        }
        out.push(assistantMsg);
        break;
      }

      case "tool":
        out.push({
          role: "tool",
          tool_call_id: msg.tool_use_id!,
          content: typeof msg.content === "string"
            ? msg.content
            : JSON.stringify(msg.content),
        });
        break;
    }
  }

  return out;
}

export const openaiProvider: AIProvider = {
  id: "openai",
  displayName: "OpenAI",
  models: [
    { id: "gpt-4o", label: "GPT-4o" },
    { id: "gpt-4-turbo", label: "GPT-4 Turbo" },
  ],

  async *chat(params: ChatParams): AsyncIterable<ChatDelta> {
    const client = new OpenAI();

    const createParams: OpenAI.ChatCompletionCreateParams = {
      model: params.model,
      max_tokens: params.maxTokens ?? 4096,
      messages: mapMessages(params.system, params.messages),
      stream: true,
    };

    if (params.tools.length > 0) {
      createParams.tools = mapToolsToOpenAI(params.tools);
    }

    if (params.outputSchema) {
      createParams.response_format = {
        type: "json_schema",
        json_schema: {
          name: "response",
          schema: params.outputSchema,
          strict: true,
        },
      };
    }

    try {
      const stream = await client.chat.completions.create(createParams);

      const toolCalls = new Map<
        number,
        { id: string; name: string; arguments: string }
      >();

      for await (const chunk of stream as AsyncIterable<OpenAI.ChatCompletionChunk>) {
        const choice = chunk.choices[0];
        if (!choice) continue;
        const delta = choice.delta;

        if (delta.content) {
          yield { type: "text", text: delta.content };
        }

        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const existing = toolCalls.get(tc.index);

            if (!existing) {
              const entry = {
                id: tc.id ?? "",
                name: tc.function?.name ?? "",
                arguments: tc.function?.arguments ?? "",
              };
              toolCalls.set(tc.index, entry);
              yield {
                type: "tool_use_start",
                toolUseId: entry.id,
                toolName: entry.name,
              };
            } else {
              if (tc.function?.arguments) {
                existing.arguments += tc.function.arguments;
                yield {
                  type: "tool_use_delta",
                  toolUseId: existing.id,
                  text: tc.function.arguments,
                };
              }
            }
          }
        }

        if (choice.finish_reason === "tool_calls" || choice.finish_reason === "stop") {
          for (const [idx, tc] of toolCalls) {
            let parsed: Record<string, unknown> | string;
            try {
              parsed = JSON.parse(tc.arguments) as Record<string, unknown>;
            } catch {
              parsed = tc.arguments;
            }
            yield {
              type: "tool_use_end",
              toolUseId: tc.id,
              toolName: tc.name,
              toolInput: typeof parsed === "string" ? { raw: parsed } : parsed,
            };
            toolCalls.delete(idx);
          }

          if (choice.finish_reason === "stop") {
            yield { type: "done" };
          }
        }
      }
    } catch (err) {
      yield {
        type: "error",
        error: err instanceof Error ? err.message : "OpenAI stream failed",
      };
    }
  },
};
