"use client";

import { useState, useEffect, useCallback, useRef, memo } from "react";
import { useClient } from "@/components/providers/ClientProvider";
import ConversationSidebar from "@/components/chat/ConversationSidebar";
import MessageList from "@/components/chat/MessageList";
import ChatInput from "@/components/chat/ChatInput";
import type { Message, Conversation } from "@/components/chat/ChatLayout";
import { MessageSquare, PanelLeft, PanelLeftClose } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCanvasStore } from "./useCanvasStore";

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
  onCollapsedChange?: (collapsed: boolean) => void;
}

export default memo(function DashboardChat({
  dashboardId,
  datasetId,
  userId,
  scope,
  sourceId,
  onFilterUpdate,
  onCollapsedChange,
}: DashboardChatProps) {
  const { currentClient } = useClient();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const sendingRef = useRef(false);
  const onFilterUpdateRef = useRef(onFilterUpdate);
  onFilterUpdateRef.current = onFilterUpdate;

  const addWidget = useCanvasStore((s) => s.addWidget);

  const fetchConversations = useCallback(async () => {
    const res = await fetch(`/api/conversations?dashboardId=${dashboardId}`);
    if (!res.ok) return;
    const json = await res.json();
    if (json.conversations) setConversations(json.conversations);
  }, [dashboardId]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  const fetchMessages = useCallback(async (convId: string) => {
    const res = await fetch(`/api/messages?conversationId=${convId}`);
    if (!res.ok) return;
    const json = await res.json();
    if (json.messages) setMessages(json.messages);
  }, []);

  useEffect(() => {
    if (activeConversationId && !sendingRef.current) {
      fetchMessages(activeConversationId);
    }
  }, [activeConversationId, fetchMessages]);

  const handleNewConversation = useCallback(async () => {
    setActiveConversationId(null);
    setMessages([]);
  }, []);

  const handleSelectConversation = useCallback(
    (id: string) => {
      if (id === activeConversationId) return;
      setActiveConversationId(id);
      setMessages([]);
    },
    [activeConversationId]
  );

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      await fetch(`/api/conversations?id=${id}`, { method: "DELETE" });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        setActiveConversationId(null);
        setMessages([]);
      }
    },
    [activeConversationId]
  );

  const handleRenameConversation = useCallback(
    async (id: string, title: string) => {
      await fetch("/api/conversations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, title }),
      });
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title } : c))
      );
    },
    []
  );

  const handleTogglePin = useCallback(async (id: string) => {
    const conv = conversations.find((c) => c.id === id);
    if (!conv) return;
    const newPinned = !conv.pinned;
    await fetch("/api/conversations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, pinned: newPinned }),
    });
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, pinned: newPinned } : c))
    );
  }, [conversations]);

  const handleSend = useCallback(
    async (message: string) => {
      if (!message.trim() || isStreaming) return;
      sendingRef.current = true;

      let convId = activeConversationId;
      if (!convId) {
        const res = await fetch("/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            datasetId: scope === "datalake" ? undefined : datasetId,
            datalake: scope === "datalake",
            dashboardId,
          }),
        });
        if (!res.ok) {
          sendingRef.current = false;
          return;
        }
        const json = await res.json();
        if (!json.conversation) {
          sendingRef.current = false;
          return;
        }
        convId = json.conversation.id;
        setActiveConversationId(convId);
        setConversations((prev) => [json.conversation, ...prev]);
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
              } else if (event.type === "dashboard_created") {
                fetchConversations();
              } else if (event.type === "dashboard_edited") {
                if (event.widget && event.action === "add") {
                  addWidget(event.widget);
                }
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
                if (!conversations.find((c) => c.title) && convId) {
                  fetchConversations();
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
    [activeConversationId, isStreaming, dashboardId, datasetId, userId, scope, sourceId, conversations, fetchConversations, addWidget]
  );

  const toggleCollapse = useCallback((val: boolean) => {
    setCollapsed(val);
    onCollapsedChange?.(val);
  }, [onCollapsedChange]);

  if (collapsed) {
    return (
      <div className="flex h-full w-12 flex-col items-center border-r bg-background py-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => toggleCollapse(false)}
          title="Open chat"
        >
          <MessageSquare className="h-5 w-5" />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-full">
      <ConversationSidebar
        conversations={conversations}
        activeId={activeConversationId}
        onSelect={handleSelectConversation}
        onNew={handleNewConversation}
        onDelete={handleDeleteConversation}
        onRename={handleRenameConversation}
        onTogglePin={handleTogglePin}
        isCollapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((c) => !c)}
      />

      <div className="flex flex-1 flex-col">
        <div className="flex items-center gap-2 border-b px-3 py-2">
          {sidebarCollapsed && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setSidebarCollapsed(false)}
              title="Show history"
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </Button>
          )}
          <MessageSquare className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium">Dashboard Chat</span>
          <div className="flex-1" />
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => toggleCollapse(true)}
            title="Collapse chat"
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </Button>
        </div>
        <MessageList messages={messages} isStreaming={isStreaming} />
        <ChatInput onSend={handleSend} isStreaming={isStreaming} disabled={false} />
      </div>
    </div>
  );
});
