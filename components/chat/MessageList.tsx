"use client";

import { useEffect, useRef, memo } from "react";
import UserMessage from "./UserMessage";
import AssistantMessage from "./AssistantMessage";
import type { Message, ChartPayload, TablePayload } from "./ChatLayout";

interface MessageListProps {
  messages: Message[];
  isStreaming: boolean;
  onAddToDashboard?: (chart: ChartPayload) => void;
  onAddTableToDashboard?: (table: TablePayload) => void;
}

function TypingIndicator() {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
        AI
      </div>
      <div className="flex items-center gap-1 rounded-lg bg-muted px-4 py-3">
        <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/40 [animation-delay:0ms]" />
        <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/40 [animation-delay:150ms]" />
        <span className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground/40 [animation-delay:300ms]" />
      </div>
    </div>
  );
}

export default memo(function MessageList({
  messages,
  isStreaming,
  onAddToDashboard,
  onAddTableToDashboard,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  const showTyping =
    isStreaming &&
    messages.length > 0 &&
    messages[messages.length - 1].role === "user";

  return (
    <div className="flex-1 overflow-y-auto">
      {messages.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground">
          <p className="text-lg font-medium">Start a conversation</p>
          <p className="text-sm">
            Ask questions about your data to get insights, SQL queries, and charts.
          </p>
        </div>
      ) : (
        <div className="mx-auto max-w-3xl space-y-1 py-4">
          {messages.map((msg) =>
            msg.role === "user" ? (
              <UserMessage
                key={msg.id}
                content={typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content)}
              />
            ) : msg.role === "assistant" ? (
              <AssistantMessage
                key={msg.id}
                content={
                  typeof msg.content === "string"
                    ? msg.content
                    : (msg.content as { type: string; text?: string }[])
                }
                onAddToDashboard={onAddToDashboard}
                onAddTableToDashboard={onAddTableToDashboard}
              />
            ) : null
          )}
          {showTyping && <TypingIndicator />}
          <div ref={bottomRef} />
        </div>
      )}
    </div>
  );
});
