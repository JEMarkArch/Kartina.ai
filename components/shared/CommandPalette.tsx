"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { Database, LayoutDashboard, BookOpen, Settings } from "lucide-react";
import { cn } from "@/lib/utils";

const RECENT_KEY = "command-palette-recent";
const MAX_RECENT = 5;

const navItems = [
  { label: "Datasets", href: "/datasets", icon: Database },
  { label: "Dashboards", href: "/dashboards", icon: LayoutDashboard },
  { label: "Queries", href: "/queries", icon: BookOpen },
  { label: "Settings", href: "/settings", icon: Settings },
];

function getRecentItems(): { label: string; href: string }[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function addRecent(label: string, href: string) {
  const recent = getRecentItems().filter((r) => r.href !== href);
  recent.unshift({ label, href });
  const trimmed = recent.slice(0, MAX_RECENT);
  localStorage.setItem(RECENT_KEY, JSON.stringify(trimmed));
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [recent, setRecent] = useState<{ label: string; href: string }[]>([]);
  const router = useRouter();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  useEffect(() => {
    if (open) {
      setRecent(getRecentItems());
      setSearch("");
    }
  }, [open]);

  function handleSelect(label: string, href: string) {
    addRecent(label, href);
    router.push(href);
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="overflow-hidden p-0 [&>button]:right-3 [&>button]:top-3">
        <Command
          className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-input]]:h-12 [&_[cmdk-input]]:border-b [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-2 [&_[cmdk-list]]:pb-4"
          label="Command palette"
        >
          <Command.Input
            value={search}
            onValueChange={setSearch}
            placeholder="Search..."
            className="flex h-12 w-full bg-transparent px-4 outline-none placeholder:text-muted-foreground"
          />
          <Command.List className="max-h-[300px] overflow-y-auto p-2">
            <Command.Empty className="py-6 text-center text-sm text-muted-foreground">
              No results found.
            </Command.Empty>
            <Command.Group heading="Navigation">
              {navItems.map(({ label, href, icon: Icon }) => (
                <Command.Item
                  key={href}
                  value={label}
                  onSelect={() => handleSelect(label, href)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 outline-none",
                    "aria-selected:bg-accent aria-selected:text-accent-foreground"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </Command.Item>
              ))}
            </Command.Group>
            {recent.length > 0 && (
              <Command.Group heading="Recent">
                {recent.map(({ label, href }) => (
                  <Command.Item
                    key={href}
                    value={label}
                    onSelect={() => handleSelect(label, href)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 outline-none",
                      "aria-selected:bg-accent aria-selected:text-accent-foreground"
                    )}
                  >
                    {label}
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
