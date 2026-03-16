"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  Database,
  LayoutDashboard,
  BookOpen,
  Settings,
  LogOut,
  Moon,
  Sun,
  Menu,
  Layers,
  MessageSquare,
  ChevronDown,
  Plus,
  Building2,
  Check,
  Loader2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useTheme } from "@/components/shared/ThemeProvider";
import { NotificationBell } from "@/components/shared/NotificationBell";
import { useClient } from "@/components/providers/ClientProvider";
import { cn } from "@/lib/utils";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { useState } from "react";
import type { Permission } from "@/lib/permissions";

interface NavLink {
  label: string;
  href: string;
  icon: React.ElementType;
  permission?: Permission;
}

const allNavLinks: NavLink[] = [
  { label: "Chat", href: "/chat", icon: MessageSquare, permission: "chat" },
  { label: "Dashboards", href: "/dashboards", icon: LayoutDashboard, permission: "dashboards.readPublished" },
  { label: "Data Lake", href: "/datalake", icon: Layers, permission: "datasets.read" },
  { label: "Datasets", href: "/datasets", icon: Database, permission: "datasets.read" },
  { label: "Queries", href: "/queries", icon: BookOpen, permission: "queries.read" },
];

function getInitials(email: string | undefined): string {
  if (!email) return "?";
  const part = email.split("@")[0];
  return part.slice(0, 2).toUpperCase();
}

const roleBadgeColors: Record<string, string> = {
  admin: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
  editor: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  reviewer: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
  viewer: "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400",
};

export default function Navbar({ user }: { user: SupabaseUser }) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const supabase = createClient();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { clients, currentClient, role, switchClient, can } = useClient();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  const navLinks = allNavLinks.filter(
    (link) => !link.permission || can(link.permission)
  );

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/login");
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
        switchClient(data.workspace.id);
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 h-14 border-b bg-background/95 backdrop-blur">
      <div className="flex h-full items-center justify-between px-4">
        <div className="flex items-center gap-6">
          {/* Logo + Client Switcher */}
          <div className="flex items-center gap-1.5">
            <Link
              href="/"
              className="flex items-center gap-2 text-lg font-semibold tracking-tight"
            >
              <Image
                src="/logo.png"
                alt="Kartina"
                width={28}
                height={28}
                className="rounded-md invert dark:invert-0"
                priority
              />
              <span>Kartina.ai</span>
            </Link>

            {currentClient && (
              <>
                <span className="text-muted-foreground">/</span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      className="gap-1.5 px-2 font-semibold"
                    >
                      <Building2 className="h-4 w-4" />
                      {currentClient.name}
                      <ChevronDown className="h-3 w-3 text-muted-foreground" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-72">
                    {clients.map((c) => (
                      <DropdownMenuItem
                        key={c.id}
                        onClick={() => {
                          if (c.id !== currentClient.id) switchClient(c.id);
                        }}
                        className="flex items-center gap-2"
                      >
                        <Building2 className="h-4 w-4 shrink-0" />
                        <span className="flex-1 truncate">{c.name}</span>
                        <Badge
                          className={cn(
                            "text-[10px] px-1.5 py-0",
                            roleBadgeColors[c.role] ?? ""
                          )}
                        >
                          {c.role}
                        </Badge>
                        {c.id === currentClient.id && (
                          <Check className="h-4 w-4 shrink-0 text-primary" />
                        )}
                      </DropdownMenuItem>
                    ))}

                    <DropdownMenuSeparator />

                    {showCreate ? (
                      <div className="px-2 py-1.5">
                        <div className="flex gap-2">
                          <Input
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            placeholder="Client name"
                            className="h-8 text-sm"
                            onKeyDown={(e) =>
                              e.key === "Enter" && handleCreate()
                            }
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
                        Add new client
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>

          {/* Desktop nav links */}
          <nav className="hidden items-center gap-1 md:flex">
            {navLinks.map(({ label, href, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  pathname.startsWith(href)
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            ))}
          </nav>

          {/* Mobile menu */}
          <div className="relative md:hidden">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open menu"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            {mobileMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-hidden
                />
                <div className="absolute left-0 top-full z-50 mt-1 flex w-48 flex-col gap-1 rounded-md border border-border bg-popover p-1 shadow-md">
                  {navLinks.map(({ label, href, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                        pathname.startsWith(href)
                          ? "bg-accent text-accent-foreground"
                          : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      {label}
                    </Link>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <NotificationBell />
          <Button
            variant="ghost"
            size="icon"
            aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-5 w-5" />
            ) : (
              <Moon className="h-5 w-5" />
            )}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger>
              <span className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-primary/10 text-sm font-medium text-primary transition-colors hover:bg-primary/20">
                {getInitials(user.email)}
              </span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-2 py-1.5 text-sm text-muted-foreground">
                {user.email}
              </div>
              {can("settings") && (
                <DropdownMenuItem onClick={() => router.push("/settings")}>
                  <Settings className="mr-2 h-4 w-4" />
                  Settings
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleSignOut} destructive>
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
