"use client";

import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Plus,
  Pencil,
  Trash2,
  Loader2,
  Send,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Webhook {
  id: string;
  name: string;
  url: string;
  events: string[];
  is_active: boolean;
  last_triggered_at: string | null;
  created_at: string;
  secret?: string;
}

interface Delivery {
  id: string;
  event: string;
  response_code: number | null;
  status: string;
  attempts: number;
  created_at: string;
}

const AVAILABLE_EVENTS = [
  "dataset.created",
  "dataset.updated",
  "dataset.deleted",
  "dashboard.created",
  "dashboard.updated",
  "dashboard.shared",
  "source.uploaded",
  "source.synced",
  "query.executed",
];

export default function WebhooksSettingsPage() {
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Webhook | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState<Record<string, Delivery[]>>({});

  const [formName, setFormName] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formEvents, setFormEvents] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);

  const fetchWebhooks = useCallback(async () => {
    try {
      const res = await fetch("/api/webhooks");
      if (res.ok) {
        const data = await res.json();
        setWebhooks(data.webhooks ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWebhooks();
  }, [fetchWebhooks]);

  function openCreate() {
    setEditing(null);
    setFormName("");
    setFormUrl("");
    setFormEvents([]);
    setNewSecret(null);
    setDialogOpen(true);
  }

  function openEdit(wh: Webhook) {
    setEditing(wh);
    setFormName(wh.name);
    setFormUrl(wh.url);
    setFormEvents(wh.events);
    setNewSecret(null);
    setDialogOpen(true);
  }

  async function handleSave() {
    setSaving(true);
    try {
      if (editing) {
        const res = await fetch("/api/webhooks", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editing.id,
            name: formName,
            url: formUrl,
            events: formEvents,
          }),
        });
        if (res.ok) {
          setDialogOpen(false);
          fetchWebhooks();
        }
      } else {
        const res = await fetch("/api/webhooks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: formName,
            url: formUrl,
            events: formEvents,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setNewSecret(data.webhook?.secret ?? null);
          fetchWebhooks();
        }
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await fetch("/api/webhooks", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      fetchWebhooks();
    } catch {
      // network error — silently ignore
    }
  }

  async function handleToggle(wh: Webhook) {
    try {
      await fetch("/api/webhooks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: wh.id, is_active: !wh.is_active }),
      });
      fetchWebhooks();
    } catch {
      // network error — silently ignore
    }
  }

  async function handleTest(wh: Webhook) {
    setTesting(wh.id);
    try {
      await fetch(wh.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "webhook.test",
          data: { message: "Test delivery from Dashboard tool" },
          timestamp: new Date().toISOString(),
        }),
      });
    } catch {
      /* best-effort test */
    } finally {
      setTesting(null);
    }
  }

  async function toggleDeliveries(whId: string) {
    if (expandedId === whId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(whId);
    if (!deliveries[whId]) {
      const res = await fetch(`/api/webhooks?deliveries=${whId}`);
      if (res.ok) {
        const data = await res.json();
        setDeliveries((prev) => ({ ...prev, [whId]: data.deliveries ?? [] }));
      }
    }
  }

  function toggleEvent(event: string) {
    setFormEvents((prev) =>
      prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]
    );
  }

  function copySecret() {
    if (newSecret) {
      navigator.clipboard.writeText(newSecret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Webhooks</h1>
          <p className="text-sm text-muted-foreground">
            Get notified when events happen in your workspace.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Create Webhook
        </Button>
      </div>

      {webhooks.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-12 text-center">
          <p className="text-muted-foreground">No webhooks configured yet.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {webhooks.map((wh) => (
            <div key={wh.id} className="rounded-lg border border-border">
              <div className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{wh.name}</span>
                    <Badge variant={wh.is_active ? "default" : "secondary"}>
                      {wh.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {wh.url}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {wh.events.map((e) => (
                      <Badge key={e} variant="outline" className="text-xs">
                        {e}
                      </Badge>
                    ))}
                  </div>
                  {wh.last_triggered_at && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Last triggered:{" "}
                      {new Date(wh.last_triggered_at).toLocaleString()}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleTest(wh)}
                    disabled={testing === wh.id}
                  >
                    {testing === wh.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Test
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleToggle(wh)}
                  >
                    {wh.is_active ? "Disable" : "Enable"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => openEdit(wh)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    onClick={() => handleDelete(wh.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => toggleDeliveries(wh.id)}
                className="flex w-full items-center gap-2 border-t border-border px-4 py-2 text-xs text-muted-foreground hover:bg-muted/50"
              >
                {expandedId === wh.id ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
                Delivery log
              </button>

              {expandedId === wh.id && (
                <div className="border-t border-border px-4 py-2">
                  {!deliveries[wh.id] || deliveries[wh.id].length === 0 ? (
                    <p className="py-2 text-xs text-muted-foreground">
                      No deliveries yet.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {deliveries[wh.id].map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center gap-3 text-xs"
                        >
                          <Badge
                            variant={
                              d.status === "success" ? "default" : "destructive"
                            }
                            className="text-[10px]"
                          >
                            {d.status}
                          </Badge>
                          <span>{d.event}</span>
                          <span className="text-muted-foreground">
                            {d.response_code ?? "—"}
                          </span>
                          <span className="text-muted-foreground">
                            attempts: {d.attempts}
                          </span>
                          <span className="ml-auto text-muted-foreground">
                            {new Date(d.created_at).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setNewSecret(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit Webhook" : "Create Webhook"}
            </DialogTitle>
          </DialogHeader>

          {newSecret ? (
            <div className="space-y-4">
              <p className="text-sm">
                Webhook created! Copy the signing secret below — it will only be
                shown once.
              </p>
              <div className="flex items-center gap-2 rounded-md border border-border bg-muted p-3">
                <code className="flex-1 break-all text-sm">{newSecret}</code>
                <Button variant="ghost" size="icon" onClick={copySecret}>
                  {copied ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>
              <Button
                className="w-full"
                onClick={() => {
                  setDialogOpen(false);
                  setNewSecret(null);
                }}
              >
                Done
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium">Name</label>
                <Input
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="My Webhook"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">URL</label>
                <Input
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  placeholder="https://example.com/webhook"
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium">Events</label>
                <div className="flex flex-wrap gap-2">
                  {AVAILABLE_EVENTS.map((event) => (
                    <button
                      key={event}
                      type="button"
                      onClick={() => toggleEvent(event)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs transition-colors",
                        formEvents.includes(event)
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border text-muted-foreground hover:border-primary/50"
                      )}
                    >
                      {event}
                    </button>
                  ))}
                </div>
              </div>
              <Button
                className="w-full"
                onClick={handleSave}
                disabled={
                  saving ||
                  !formName.trim() ||
                  !formUrl.trim() ||
                  formEvents.length === 0
                }
              >
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editing ? "Update" : "Create"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
