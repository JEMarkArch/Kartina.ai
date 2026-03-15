"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronDown, Plus, User, Building2, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Workspace {
  id: string;
  name: string;
  slug: string;
  role: string;
}

interface WorkspaceSwitcherProps {
  currentWorkspaceId?: string;
  workspaces: Workspace[];
}

export default function WorkspaceSwitcher({
  currentWorkspaceId,
  workspaces,
}: WorkspaceSwitcherProps) {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  const current = workspaces.find((w) => w.id === currentWorkspaceId);
  const label = current?.name ?? "Personal";

  function switchWorkspace(workspaceId: string | null) {
    if (workspaceId) {
      localStorage.setItem("workspace_id", workspaceId);
    } else {
      localStorage.removeItem("workspace_id");
    }
    const url = new URL(window.location.href);
    if (workspaceId) {
      url.searchParams.set("workspace", workspaceId);
    } else {
      url.searchParams.delete("workspace");
    }
    router.push(url.pathname + url.search);
    router.refresh();
  }

  async function handleCreate() {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        setNewName("");
        setShowCreate(false);
        switchWorkspace(data.workspace.id);
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="gap-2 font-medium">
          {current ? (
            <Building2 className="h-4 w-4" />
          ) : (
            <User className="h-4 w-4" />
          )}
          {label}
          <ChevronDown className="h-3 w-3 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuItem
          onClick={() => switchWorkspace(null)}
          className={cn(!currentWorkspaceId && "bg-accent")}
        >
          <User className="mr-2 h-4 w-4" />
          Personal
        </DropdownMenuItem>

        {workspaces.map((ws) => (
          <DropdownMenuItem
            key={ws.id}
            onClick={() => switchWorkspace(ws.id)}
            className={cn(ws.id === currentWorkspaceId && "bg-accent")}
          >
            <Building2 className="mr-2 h-4 w-4" />
            <span className="flex-1 truncate">{ws.name}</span>
            <span className="text-xs text-muted-foreground">{ws.role}</span>
          </DropdownMenuItem>
        ))}

        <DropdownMenuSeparator />

        {showCreate ? (
          <div className="px-2 py-1.5">
            <div className="flex gap-2">
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Workspace name"
                className="h-8 text-sm"
                onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                autoFocus
              />
              <Button
                size="sm"
                className="h-8"
                onClick={handleCreate}
                disabled={creating || !newName.trim()}
              >
                {creating ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  "Add"
                )}
              </Button>
            </div>
          </div>
        ) : (
          <DropdownMenuItem onClick={() => setShowCreate(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Create Workspace
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
