"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

interface PresenceUser {
  userId: string;
  email: string;
  name?: string;
  color: string;
}

interface PresenceAvatarsProps {
  channelName: string;
}

const PRESENCE_COLORS = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
];

function pickColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash << 5) - hash + userId.charCodeAt(i);
    hash |= 0;
  }
  return PRESENCE_COLORS[Math.abs(hash) % PRESENCE_COLORS.length];
}

function getInitials(user: PresenceUser): string {
  if (user.name) {
    return user.name
      .split(" ")
      .map((p) => p[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  }
  return (user.email ?? "?").slice(0, 2).toUpperCase();
}

export default function PresenceAvatars({ channelName }: PresenceAvatarsProps) {
  const [users, setUsers] = useState<PresenceUser[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let disposed = false;

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user || disposed) return;

      channel = supabase.channel(channelName);

      channel
        .on("presence", { event: "sync" }, () => {
          if (disposed) return;
          const state = channel!.presenceState<{
            userId: string;
            email: string;
            name?: string;
          }>();
          const present: PresenceUser[] = [];
          const seen = new Set<string>();

          for (const presences of Object.values(state)) {
            for (const p of presences) {
              if (p.userId !== user.id && !seen.has(p.userId)) {
                seen.add(p.userId);
                present.push({
                  userId: p.userId,
                  email: p.email,
                  name: p.name,
                  color: pickColor(p.userId),
                });
              }
            }
          }

          setUsers(present);
        })
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED" && !disposed) {
            await channel!.track({
              userId: user.id,
              email: user.email,
              online_at: new Date().toISOString(),
            });
          }
        });
    });

    return () => {
      disposed = true;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [channelName]);

  if (users.length === 0) return null;

  return (
    <div className="flex items-center -space-x-2">
      {users.slice(0, 5).map((u) => (
        <div
          key={u.userId}
          className="relative"
          onMouseEnter={() => setHoveredId(u.userId)}
          onMouseLeave={() => setHoveredId(null)}
        >
          <div
            className="flex h-8 w-8 items-center justify-center rounded-full border-2 bg-background text-xs font-medium"
            style={{ borderColor: u.color }}
          >
            {getInitials(u)}
          </div>

          {hoveredId === u.userId && (
            <div className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-popover px-2 py-1 text-xs shadow-md">
              {u.name ?? u.email}
            </div>
          )}
        </div>
      ))}

      {users.length > 5 && (
        <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-muted-foreground/40 bg-muted text-xs font-medium">
          +{users.length - 5}
        </div>
      )}
    </div>
  );
}
