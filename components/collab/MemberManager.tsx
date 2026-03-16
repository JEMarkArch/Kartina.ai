"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Trash2, Loader2 } from "lucide-react";
import InviteFlow from "./InviteFlow";
import type { ClientRole } from "@/lib/permissions";

interface Member {
  id: string;
  user_id: string;
  email: string;
  name?: string;
  role: ClientRole;
  avatar_url?: string;
}

interface MemberManagerProps {
  workspaceId: string;
  members: Member[];
  currentUserRole: ClientRole;
}

function getInitials(member: Member): string {
  if (member.name) {
    return member.name
      .split(" ")
      .map((p) => p[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  }
  return (member.email ?? "?").slice(0, 2).toUpperCase();
}

const roleColors: Record<string, string> = {
  admin: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
  editor: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  reviewer:
    "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
  viewer: "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400",
};

export default function MemberManager({
  workspaceId,
  members: initialMembers,
  currentUserRole,
}: MemberManagerProps) {
  const [members, setMembers] = useState<Member[]>(initialMembers);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const isAdmin = currentUserRole === "admin";

  async function handleRoleChange(memberId: string, newRole: string) {
    setUpdatingId(memberId);
    try {
      const res = await fetch("/api/workspaces", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_role",
          workspaceId,
          memberId,
          role: newRole,
        }),
      });
      if (res.ok) {
        setMembers((prev) =>
          prev.map((m) =>
            m.id === memberId ? { ...m, role: newRole as ClientRole } : m
          )
        );
      }
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleRemove(memberId: string) {
    setRemovingId(memberId);
    try {
      const res = await fetch("/api/workspaces", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "remove_member",
          workspaceId,
          memberId,
        }),
      });
      if (res.ok) {
        setMembers((prev) => prev.filter((m) => m.id !== memberId));
      }
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        {members.map((member) => (
          <div
            key={member.id}
            className="flex items-center gap-3 rounded-lg border border-border p-3"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-medium text-primary">
              {member.avatar_url ? (
                <img
                  src={member.avatar_url}
                  alt=""
                  className="h-9 w-9 rounded-full object-cover"
                />
              ) : (
                getInitials(member)
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {member.name ?? member.email}
              </p>
              {member.name && (
                <p className="truncate text-xs text-muted-foreground">
                  {member.email}
                </p>
              )}
            </div>

            {isAdmin && member.role !== "admin" ? (
              <Select
                value={member.role}
                onChange={(e) => handleRoleChange(member.id, e.target.value)}
                disabled={updatingId === member.id}
                className="h-8 w-28"
              >
                <option value="admin">Admin</option>
                <option value="editor">Editor</option>
                <option value="reviewer">Reviewer</option>
                <option value="viewer">Viewer</option>
              </Select>
            ) : (
              <Badge className={roleColors[member.role] ?? ""}>
                {member.role}
              </Badge>
            )}

            {isAdmin && member.role !== "admin" && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-destructive hover:text-destructive"
                onClick={() => handleRemove(member.id)}
                disabled={removingId === member.id}
              >
                {removingId === member.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
              </Button>
            )}
          </div>
        ))}
      </div>

      {isAdmin && (
        <div className="border-t border-border pt-4">
          <h3 className="mb-3 text-sm font-semibold">Invite Members</h3>
          <InviteFlow
            workspaceId={workspaceId}
            onInvite={() => window.location.reload()}
          />
        </div>
      )}
    </div>
  );
}
