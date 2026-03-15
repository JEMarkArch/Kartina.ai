"use client";

import { useState, useEffect, useCallback, useRef, memo } from "react";
import { createClient } from "@/lib/supabase/client";
import ConversationSidebar from "./ConversationSidebar";
import MessageList from "./MessageList";
import ChatInput from "./ChatInput";
import ChatCanvasLayout, {
  type DragChartPayload,
} from "@/components/shared/ChatCanvasLayout";
import { Button } from "@/components/ui/button";
import { PanelLeft } from "lucide-react";

export type ChartPayload = DragChartPayload;

interface SchemaMeta {
  name: string;
  original_name: string;
  type: string;
  distinct_count: number;
  sample_values: unknown[];
}

interface DataSource {
  id: string;
  file_name: string;
  table_name: string;
  schema_meta: SchemaMeta[];
  row_count: number;
}

export interface Conversation {
  id: string;
  title: string | null;
  model_used: string;
  pinned: boolean;
  created_at: string;
  last_message_preview?: string;
}

export interface Message {
  id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string | Record<string, unknown>[];
  created_at: string;
}

interface ChatLayoutProps {
  dataset: {
    id: string;
    name: string;
    dataSources: DataSource[];
    columnLinks: Array<{ source: string; target: string; [key: string]: unknown }>;
    viewName: string;
  };
  userId: string;
  datalake?: boolean;
  sourceId?: string;
}

export default memo(function ChatLayout({ dataset, userId, datalake, sourceId }: ChatLayoutProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const sendingRef = useRef(false);

  const [canvasOpen, setCanvasOpen] = useState(false);
  const [pendingChart, setPendingChart] = useState<DragChartPayload | null>(null);

  const supabaseRef = useRef(createClient());

  const fetchConversations = useCallback(async () => {
    const sb = supabaseRef.current;
    let query = sb
      .from("conversations")
      .select("id, title, model_used, pinned, created_at")
      .eq("owner_id", userId)
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: false });

    if (datalake) {
      query = query.is("dataset_id", null);
    } else {
      query = query.eq("dataset_id", dataset.id);
    }

    const { data } = await query;
    if (data) {
      setConversations(data.map((c) => ({ ...c, pinned: c.pinned ?? false })));
    }
  }, [dataset.id, userId, datalake]);

  const fetchMessages = useCallback(
    async (conversationId: string) => {
      const { data } = await supabaseRef.current
        .from("messages")
        .select("id, role, content, created_at")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });

      if (data) {
        setMessages(data as Message[]);
      }
    },
    []
  );

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  useEffect(() => {
    if (sendingRef.current) return;
    if (activeConversationId) {
      fetchMessages(activeConversationId);
    } else {
      setMessages([]);
    }
  }, [activeConversationId, fetchMessages]);

  const handleNewConversation = async () => {
    try {
      const { data, error } = await supabaseRef.current
        .from("conversations")
        .insert({
          dataset_id: datalake ? null : dataset.id,
          owner_id: userId,
          title: null,
          model_used: "claude-sonnet-4-20250514",
          pinned: false,
        })
        .select("id, title, model_used, pinned, created_at")
        .single();

      if (data && !error) {
        setConversations((prev) => [{ ...data, pinned: false }, ...prev]);
        setActiveConversationId(data.id);
        setMessages([]);
      }
    } catch {
      // network error creating conversation
    }
  };

  const handleDeleteConversation = async (id: string) => {
    const { error } = await supabaseRef.current.from("conversations").delete().eq("id", id);
    if (!error) {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        setActiveConversationId(null);
        setMessages([]);
      }
    }
  };

  const handleRenameConversation = async (id: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const { error } = await supabaseRef.current
      .from("conversations")
      .update({ title: trimmed })
      .eq("id", id);
    if (!error) {
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: trimmed } : c))
      );
    }
  };

  const handleTogglePin = async (id: string) => {
    const conv = conversations.find((c) => c.id === id);
    if (!conv) return;
    const newPinned = !conv.pinned;
    const { error } = await supabaseRef.current
      .from("conversations")
      .update({ pinned: newPinned })
      .eq("id", id);
    if (!error) {
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, pinned: newPinned } : c))
      );
    }
  };

  const handleAddToDashboard = (chart: DragChartPayload) => {
    setPendingChart(chart);
    setCanvasOpen(true);
  };

  const handleSend = async (message: string) => {
    if (!message.trim() || isStreaming) return;

    sendingRef.current = true;
    let conversationId = activeConversationId;

    if (!conversationId) {
      const { data, error } = await supabaseRef.current
        .from("conversations")
        .insert({
          dataset_id: datalake ? null : dataset.id,
          owner_id: userId,
          title: null,
          model_used: "claude-sonnet-4-20250514",
          pinned: false,
        })
        .select("id, title, model_used, pinned, created_at")
        .single();

      if (error || !data) return;
      conversationId = data.id;
      setConversations((prev) => [{ ...data, pinned: false }, ...prev]);
      setActiveConversationId(data.id);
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
          conversationId,
          ...(datalake
            ? { datalake: true }
            : { datasetId: dataset.id }),
          ...(sourceId ? { sourceId } : {}),
          message,
        }),
      });

      if (!response.ok || !response.body) {
        setIsStreaming(false);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assistantContent: Array<Record<string, unknown>> = [];
      const indexToPos = new Map<number, number>();
      let renderDirty = false;
      let rafId: number | null = null;
      let gotComplete = false;

      const flushToState = () => {
        rafId = null;
        if (!renderDirty) return;
        renderDirty = false;
        const snapshot = [...assistantContent];
        setMessages((prev) => {
          const filtered = prev.filter((m) => m.id !== "streaming-assistant");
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
        if (rafId === null) {
          rafId = requestAnimationFrame(flushToState);
        }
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
              const pos = assistantContent.length;
              indexToPos.set(event.index, pos);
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
                  block.text = ((block.text as string) ?? "") + event.delta.text;
                } else if (event.delta.type === "input_json_delta") {
                  block.input_json =
                    ((block.input_json as string) ?? "") + event.delta.partial_json;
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
            } else if (event.type === "message_complete") {
              gotComplete = true;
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
            } else if (event.type === "title_generated" && event.title) {
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === conversationId
                    ? { ...c, title: event.title as string }
                    : c
                )
              );
            } else if (event.type === "error") {
              assistantContent.push({
                type: "text",
                text: `\n\nError: ${event.error ?? "Something went wrong"}`,
              });
              scheduleRender();
            }
          } catch {
            // skip malformed SSE events
          }
        }
      }

      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        flushToState();
      }

      if (!gotComplete && conversationId) {
        fetchMessages(conversationId);
      }
    } catch {
      // network error
    } finally {
      sendingRef.current = false;
      setIsStreaming(false);
      if (conversationId) {
        fetchConversations();
      }
    }
  };

  return (
    <ChatCanvasLayout
      canvasOpen={canvasOpen}
      onCanvasClose={() => {
        setCanvasOpen(false);
        setPendingChart(null);
      }}
      userId={userId}
      datasetId={dataset.id}
      pendingChart={pendingChart}
      onChartAdded={() => setPendingChart(null)}
    >
      <div className="flex h-full overflow-hidden">
        <ConversationSidebar
          conversations={conversations}
          activeId={activeConversationId}
          onSelect={setActiveConversationId}
          onNew={handleNewConversation}
          onDelete={handleDeleteConversation}
          onRename={handleRenameConversation}
          onTogglePin={handleTogglePin}
          isCollapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed((c) => !c)}
        />

        <div className="flex flex-1 flex-col">
          {sidebarCollapsed && (
            <div className="flex items-center border-b px-2 py-1">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSidebarCollapsed(false)}
                className="h-8 w-8"
              >
                <PanelLeft className="h-4 w-4" />
              </Button>
            </div>
          )}

          <MessageList
            messages={messages}
            isStreaming={isStreaming}
            onAddToDashboard={handleAddToDashboard}
          />

          <ChatInput
            onSend={handleSend}
            isStreaming={isStreaming}
            disabled={false}
          />
        </div>
      </div>
    </ChatCanvasLayout>
  );
});
