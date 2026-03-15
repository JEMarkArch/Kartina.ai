"use client";

import { useState, useEffect, useCallback } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useTheme } from "@/components/shared/ThemeProvider";
import { Sun, Moon, Monitor, Eye, EyeOff, Trash2, Save } from "lucide-react";

type ProviderStatus = Record<string, boolean>;

function ThemeOption({
  value,
  label,
  icon: Icon,
  selected,
  onSelect,
}: {
  value: string;
  label: string;
  icon: React.ElementType;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex flex-col items-center gap-2 rounded-lg border-2 p-4 transition-colors ${
        selected
          ? "border-primary bg-primary/5"
          : "border-border hover:border-primary/40"
      }`}
    >
      <Icon className="h-6 w-6" />
      <span className="text-sm font-medium">{label}</span>
    </button>
  );
}

function ApiKeyRow({
  provider,
  label,
  connected,
  onSave,
  onDelete,
}: {
  provider: string;
  label: string;
  connected: boolean;
  onSave: (key: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleSave() {
    if (!value.trim()) return;
    setSaving(true);
    try {
      await onSave(value.trim());
      setValue("");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await onDelete();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Label className="text-base font-semibold">{label}</Label>
          {connected && <Badge variant="success">Connected</Badge>}
        </div>
        {connected && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleDelete}
            disabled={deleting}
            className="text-destructive hover:text-destructive"
          >
            <Trash2 className="mr-1 h-4 w-4" />
            {deleting ? "Removing…" : "Remove"}
          </Button>
        )}
      </div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Input
            type={visible ? "text" : "password"}
            placeholder={connected ? "••••••••••••••••" : `Enter ${label}`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <Button onClick={handleSave} disabled={saving || !value.trim()}>
          <Save className="mr-1 h-4 w-4" />
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border p-4">
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
          checked ? "bg-primary" : "bg-muted"
        }`}
      >
        <span
          className={`pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [providerStatus, setProviderStatus] = useState<ProviderStatus>({});
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [inAppNotifications, setInAppNotifications] = useState(true);
  const [loading, setLoading] = useState(true);

  const fetchKeyStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/settings/keys");
      if (res.ok) {
        const data = await res.json();
        setProviderStatus(data.providers ?? {});
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchKeyStatus();
  }, [fetchKeyStatus]);

  async function saveKey(provider: string, key: string) {
    const res = await fetch("/api/settings/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, key }),
    });
    if (!res.ok) throw new Error("Failed to save key");
    await fetchKeyStatus();
  }

  async function deleteKey(provider: string) {
    const res = await fetch("/api/settings/keys", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider }),
    });
    if (!res.ok) throw new Error("Failed to delete key");
    await fetchKeyStatus();
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-bold">Settings</h1>

      <Tabs defaultValue="general">
        <TabsList className="mb-6 w-full justify-start">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="api-keys">API Keys</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
        </TabsList>

        <TabsContent value="general">
          <Card>
            <CardHeader>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>Choose how the dashboard looks for you.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-4">
                <ThemeOption
                  value="light"
                  label="Light"
                  icon={Sun}
                  selected={theme === "light"}
                  onSelect={() => setTheme("light")}
                />
                <ThemeOption
                  value="dark"
                  label="Dark"
                  icon={Moon}
                  selected={theme === "dark"}
                  onSelect={() => setTheme("dark")}
                />
                <ThemeOption
                  value="system"
                  label="System"
                  icon={Monitor}
                  selected={theme === "system"}
                  onSelect={() => setTheme("system")}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="api-keys">
          <Card>
            <CardHeader>
              <CardTitle>API Keys</CardTitle>
              <CardDescription>
                Connect your own provider keys to use different AI models.
                Keys are encrypted at rest and never exposed after saving.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {loading ? (
                <p className="text-sm text-muted-foreground">Loading key status…</p>
              ) : (
                <>
                  <ApiKeyRow
                    provider="openai"
                    label="OpenAI API Key"
                    connected={!!providerStatus.openai}
                    onSave={(key) => saveKey("openai", key)}
                    onDelete={() => deleteKey("openai")}
                  />
                  <ApiKeyRow
                    provider="google"
                    label="Google AI API Key"
                    connected={!!providerStatus.google}
                    onSave={(key) => saveKey("google", key)}
                    onDelete={() => deleteKey("google")}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications">
          <Card>
            <CardHeader>
              <CardTitle>Notifications</CardTitle>
              <CardDescription>Manage how you receive updates.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <ToggleRow
                label="Email notifications"
                description="Receive email alerts for data freshness issues and sync failures."
                checked={emailNotifications}
                onChange={setEmailNotifications}
              />
              <ToggleRow
                label="In-app notifications"
                description="Show notification badges and toasts within the dashboard."
                checked={inAppNotifications}
                onChange={setInAppNotifications}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
