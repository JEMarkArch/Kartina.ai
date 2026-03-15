"use client";

import { useState, useRef, useEffect, useMemo, memo } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Plus,
  PanelLeftClose,
  Trash2,
  Pin,
  PinOff,
  Pencil,
  Check,
  X,
  MoreHorizontal,
} from "lucide-react";
import type { Conversation } from "./ChatLayout";

interface ConversationSidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onTogglePin: (id: string) => void;
  isCollapsed: boolean;
  onToggle: () => void;
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function ConversationItem({
  conv,
  isActive,
  onSelect,
  onDelete,
  onRename,
  onTogglePin,
}: {
  conv: Conversation;
  isActive: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onRename: (title: string) => void;
  onTogglePin: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  useEffect(() => {
    if (!menuOpen) return;
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [menuOpen]);

  function startEdit() {
    setEditValue(conv.title || "");
    setEditing(true);
    setMenuOpen(false);
  }

  function confirmEdit() {
    const trimmed = editValue.trim();
    if (trimmed && trimmed !== conv.title) {
      onRename(trimmed);
    }
    setEditing(false);
  }

  function cancelEdit() {
    setEditing(false);
  }

  if (editing) {
    return (
      <div
        className={cn(
          "flex items-center gap-1 rounded-md px-2 py-1.5",
          isActive && "bg-accent"
        )}
      >
        <input
          ref={inputRef}
          type="text"
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") confirmEdit();
            if (e.key === "Escape") cancelEdit();
          }}
          onBlur={confirmEdit}
          className="min-w-0 flex-1 rounded border bg-background px-2 py-0.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
        />
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 shrink-0"
          onClick={confirmEdit}
        >
          <Check className="h-3 w-3" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 shrink-0"
          onMouseDown={(e) => {
            e.preventDefault();
            cancelEdit();
          }}
        >
          <X className="h-3 w-3" />
        </Button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "group relative flex items-center rounded-md transition-colors hover:bg-accent",
        isActive && "bg-accent"
      )}
    >
      <button
        onClick={onSelect}
        className="flex flex-1 flex-col items-start overflow-hidden px-3 py-2 text-left text-sm"
      >
        <span className="flex w-full items-center gap-1.5">
          {conv.pinned && (
            <Pin className="h-3 w-3 shrink-0 rotate-45 text-primary" />
          )}
          <span className="line-clamp-1 min-w-0 flex-1 font-medium">
            {conv.title || "New conversation"}
          </span>
        </span>
        <span className="text-xs text-muted-foreground">
          {formatDate(conv.created_at)}
        </span>
      </button>

      {/* Context menu trigger */}
      <div className="relative" ref={menuRef}>
        <Button
          variant="ghost"
          size="icon"
          className="mr-1 h-7 w-7 shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen(!menuOpen);
          }}
        >
          <MoreHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
        </Button>

        {menuOpen && (
          <div className="absolute right-0 top-full z-50 mt-1 w-40 overflow-hidden rounded-md border bg-popover p-1 shadow-md">
            <button
              onClick={() => startEdit()}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm transition-colors hover:bg-accent"
            >
              <Pencil className="h-3.5 w-3.5" />
              Rename
            </button>
            <button
              onClick={() => {
                onTogglePin();
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm transition-colors hover:bg-accent"
            >
              {conv.pinned ? (
                <>
                  <PinOff className="h-3.5 w-3.5" />
                  Unpin
                </>
              ) : (
                <>
                  <Pin className="h-3.5 w-3.5" />
                  Pin
                </>
              )}
            </button>
            <div className="my-1 h-px bg-border" />
            <button
              onClick={() => {
                onDelete();
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-destructive transition-colors hover:bg-accent"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(function ConversationSidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
  onRename,
  onTogglePin,
  isCollapsed,
  onToggle,
}: ConversationSidebarProps) {
  if (isCollapsed) return null;

  const pinned = useMemo(
    () => conversations.filter((c) => c.pinned),
    [conversations]
  );
  const unpinned = useMemo(
    () => conversations.filter((c) => !c.pinned),
    [conversations]
  );

  return (
    <div className="flex h-full w-[280px] flex-shrink-0 flex-col border-r bg-muted/30">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <Button
          onClick={onNew}
          size="sm"
          className="flex-1 justify-start gap-2"
          variant="ghost"
        >
          <Plus className="h-4 w-4" />
          New Conversation
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggle}
          className="h-8 w-8 flex-shrink-0"
        >
          <PanelLeftClose className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {conversations.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            No conversations yet
          </div>
        ) : (
          <>
            {/* Pinned section */}
            {pinned.length > 0 && (
              <div className="px-3 pt-3 pb-1">
                <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  <Pin className="h-3 w-3 rotate-45" />
                  Pinned
                </p>
                <div className="mt-1 flex flex-col gap-0.5">
                  {pinned.map((conv) => (
                    <ConversationItem
                      key={conv.id}
                      conv={conv}
                      isActive={conv.id === activeId}
                      onSelect={() => onSelect(conv.id)}
                      onDelete={() => onDelete(conv.id)}
                      onRename={(title) => onRename(conv.id, title)}
                      onTogglePin={() => onTogglePin(conv.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Recent section */}
            {unpinned.length > 0 && (
              <div className="px-3 pt-3 pb-1">
                {pinned.length > 0 && (
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Recent
                  </p>
                )}
                <div className="mt-1 flex flex-col gap-0.5">
                  {unpinned.map((conv) => (
                    <ConversationItem
                      key={conv.id}
                      conv={conv}
                      isActive={conv.id === activeId}
                      onSelect={() => onSelect(conv.id)}
                      onDelete={() => onDelete(conv.id)}
                      onRename={(title) => onRename(conv.id, title)}
                      onTogglePin={() => onTogglePin(conv.id)}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
});
