"use client";

import { useState, useEffect, useCallback, useRef, memo } from "react";
import { createClient } from "@/lib/supabase/client";
import MessageList from "@/components/chat/MessageList";
import ChatInput from "@/components/chat/ChatInput";
import type { Message } from "@/components/chat/ChatLayout";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";

interface DashboardChatProps {
  dashboardId: string;
  datasetId: string | null;
  userId: string;
  scope?: string;
  sourceId?: string | null;
  onFilterUpdate?: (filter: {
    column: string;
    operator: string;
    value: unknown;
  }) => void;
}

export default memo(function DashboardChat({
  dashboardId,
  datasetId,
  userId,
  scope,
  sourceId,
  onFilterUpdate,
}: DashboardChatProps) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const sendingRef = useRef(false);
  const supabaseRef = useRef(createClient());
  const onFilterUpdateRef = useRef(onFilterUpdate);
  onFilterUpdateRef.current = onFilterUpdate;

  useEffect(() => {
    async function loadOrCreate() {
      const { data: existing } = await supabaseRef.current
        .from("conversations")
        .select("id")
        .eq("owner_id", userId)
        .eq("dataset_id", datasetId)
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (existing) {
        setConversationId(existing.id);
      }
    }
    if (datasetId) loadOrCreate();
  }, [datasetId, userId]);

  useEffect(() => {
    if (!conversationId || sendingRef.current) return;
    supabaseRef.current
      .from("messages")
      .select("id, role, content, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .then(({ data }) => {
        if (data) setMessages(data as Message[]);
      });
  }, [conversationId]);

  const handleSend = useCallback(
    async (message: string) => {
      if (!message.trim() || isStreaming) return;
      sendingRef.current = true;

      let convId = conversationId;
      if (!convId) {
        const { data, error } = await supabaseRef.current
          .from("conversations")
          .insert({
            dataset_id: datasetId,
            owner_id: userId,
            title: null,
            model_used: "claude-sonnet-4-20250514",
            pinned: false,
          })
          .select("id")
          .single();
        if (error || !data) {
          sendingRef.current = false;
          return;
        }
        convId = data.id;
        setConversationId(data.id);
      }

      const userMessage: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content: message,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMessage]);
      setIsStreaming(true);

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId: convId,
            dashboardId,
            ...(scope === "datalake"
              ? { datalake: true }
              : { datasetId }),
            ...(sourceId ? { sourceId } : {}),
            message,
          }),
        });

        if (!response.ok || !response.body) {
          setIsStreaming(false);
          sendingRef.current = false;
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let assistantContent: Array<Record<string, unknown>> = [];
        const indexToPos = new Map<number, number>();
        let renderDirty = false;
        let rafId: number | null = null;

        const flushToState = () => {
          rafId = null;
          if (!renderDirty) return;
          renderDirty = false;
          const snapshot = [...assistantContent];
          setMessages((prev) => {
            const filtered = prev.filter(
              (m) => m.id !== "streaming-assistant"
            );
            if (snapshot.length > 0) {
              return [
                ...filtered,
                {
                  id: "streaming-assistant",
                  role: "assistant" as const,
                  content: snapshot,
                  created_at: new Date().toISOString(),
                },
              ];
            }
            return filtered;
          });
        };

        const scheduleRender = () => {
          renderDirty = true;
          if (rafId === null) rafId = requestAnimationFrame(flushToState);
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const jsonStr = line.slice(6);
            if (jsonStr === "[DONE]") continue;
            try {
              const event = JSON.parse(jsonStr);
              if (event.type === "content_block_start") {
                indexToPos.set(event.index, assistantContent.length);
                assistantContent.push(event.content_block);
                scheduleRender();
              } else if (event.type === "content_block_delta") {
                const pos = indexToPos.get(event.index);
                const block =
                  pos !== undefined
                    ? assistantContent[pos]
                    : assistantContent[assistantContent.length - 1];
                if (block && event.delta) {
                  if (event.delta.type === "text_delta") {
                    block.text =
                      ((block.text as string) ?? "") + event.delta.text;
                  } else if (event.delta.type === "input_json_delta") {
                    block.input_json =
                      ((block.input_json as string) ?? "") +
                      event.delta.partial_json;
                  }
                }
                scheduleRender();
              } else if (event.type === "tool_result") {
                assistantContent.push({
                  type: "tool_result",
                  tool_use_id: event.tool_use_id,
                  tool_name: event.tool_name,
                  result: event.result,
                });
                scheduleRender();
              } else if (event.type === "filter_update" && onFilterUpdateRef.current) {
                onFilterUpdateRef.current(event);
              } else if (event.type === "message_complete") {
                if (rafId !== null) cancelAnimationFrame(rafId);
                if (event.message_id) {
                  const completeMsg: Message = {
                    id: event.message_id,
                    role: "assistant",
                    content: assistantContent,
                    created_at: new Date().toISOString(),
                  };
                  setMessages((prev) => {
                    const filtered = prev.filter(
                      (m) => m.id !== "streaming-assistant"
                    );
                    return [...filtered, completeMsg];
                  });
                  assistantContent = [];
                }
              }
            } catch {
              /* skip malformed events */
            }
          }
        }

        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          flushToState();
        }
      } catch {
        /* network error */
      } finally {
        sendingRef.current = false;
        setIsStreaming(false);
      }
    },
    [conversationId, isStreaming, dashboardId, datasetId, userId, scope, sourceId]
  );

  if (collapsed) {
    return (
      <div className="flex h-full flex-col items-center border-r bg-background py-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setCollapsed(false)}
          title="Open chat"
        >
          <MessageSquare className="h-5 w-5" />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <MessageSquare className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-medium">Dashboard Chat</span>
        <div className="flex-1" />
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={() => setCollapsed(true)}
        >
          <MessageSquare className="h-3.5 w-3.5" />
        </Button>
      </div>
      <MessageList messages={messages} isStreaming={isStreaming} />
      <ChatInput onSend={handleSend} isStreaming={isStreaming} disabled={false} />
    </div>
  );
});
