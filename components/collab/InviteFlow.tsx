"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Loader2, Send } from "lucide-react";
import type { ClientRole } from "@/lib/permissions";

interface InviteFlowProps {
  workspaceId: string;
  onInvite: () => void;
}

export default function InviteFlow({ workspaceId, onInvite }: InviteFlowProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ClientRole>("editor");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleInvite() {
    if (!email.trim()) return;
    setSending(true);
    setError(null);
    setSuccess(false);

    try {
      const res = await fetch("/api/workspaces", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "invite",
          workspaceId,
          email: email.trim(),
          role,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? "Failed to send invite");
        return;
      }

      setEmail("");
      setSuccess(true);
      onInvite();
      setTimeout(() => setSuccess(false), 3000);
    } catch {
      setError("Network error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          type="email"
          placeholder="colleague@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleInvite()}
          className="flex-1"
        />

        <Select
          value={role}
          onChange={(e) => setRole(e.target.value as ClientRole)}
          className="w-28"
        >
          <option value="admin">Admin</option>
          <option value="editor">Editor</option>
          <option value="reviewer">Reviewer</option>
          <option value="viewer">Viewer</option>
        </Select>

        <Button onClick={handleInvite} disabled={sending || !email.trim()}>
          {sending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          Send Invite
        </Button>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {success && (
        <p className="text-sm text-green-600 dark:text-green-400">
          Invite sent successfully!
        </p>
      )}
    </div>
  );
}
