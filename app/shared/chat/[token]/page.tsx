import { createAdminClient } from "@/lib/supabase/admin";
import UserMessage from "@/components/chat/UserMessage";
import AssistantMessage from "@/components/chat/AssistantMessage";
import Link from "next/link";

interface Props {
  params: Promise<{ token: string }>;
}

export default async function SharedChatPage({ params }: Props) {
  const { token } = await params;
  const admin = createAdminClient();

  const { data: conversation } = await admin
    .from("conversations")
    .select("id, title")
    .eq("share_token", token)
    .single() as unknown as { data: { id: string; title: string | null } | null };

  if (!conversation) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
        <h1 className="text-xl font-semibold">Conversation not found or is no longer shared</h1>
        <p className="text-muted-foreground">
          The link may have expired or the owner has stopped sharing this conversation.
        </p>
      </div>
    );
  }

  const { data: messages } = await admin
    .from("messages")
    .select("id, role, content, created_at")
    .eq("conversation_id", conversation.id)
    .order("created_at", { ascending: true }) as unknown as {
      data: { id: string; role: string | null; content: string | Record<string, unknown>[]; created_at: string }[] | null;
    };

  const displayMessages = (messages ?? []).filter(
    (m): m is typeof m & { role: string } => m.role === "user" || m.role === "assistant"
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border bg-background px-4 py-3">
        <h1 className="text-lg font-semibold">
          {conversation.title ?? "Shared conversation"}
        </h1>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-1 py-4">
          {displayMessages.map((msg) =>
            msg.role === "user" ? (
              <UserMessage
                key={msg.id}
                content={
                  typeof msg.content === "string"
                    ? msg.content
                    : JSON.stringify(msg.content)
                }
              />
            ) : msg.role === "assistant" ? (
              <AssistantMessage
                key={msg.id}
                content={
                  typeof msg.content === "string"
                    ? msg.content
                    : (msg.content as { type: string; text?: string }[])
                }
              />
            ) : null
          )}
        </div>
      </main>

      <footer className="border-t border-border px-4 py-2 text-center text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Built with Kartina.ai
        </Link>
      </footer>
    </div>
  );
}
