"use client";

import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Loader2,
  CheckCircle2,
  XCircle,
  Cloud,
  Globe,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";

interface ConnectorProvider {
  type: string;
  displayName: string;
  icon: string;
  configFields: Array<{
    key: string;
    label: string;
    type: "text" | "password" | "select" | "number";
    required: boolean;
    placeholder?: string;
    options?: string[];
  }>;
  credentialFields: Array<{
    key: string;
    label: string;
    type: "text" | "password";
    required: boolean;
    placeholder?: string;
  }>;
}

interface TestResult {
  success: boolean;
  message: string;
  latencyMs?: number;
}

const PROVIDERS: ConnectorProvider[] = [
  {
    type: "s3",
    displayName: "Amazon S3",
    icon: "cloud",
    configFields: [
      { key: "bucket", label: "Bucket Name", type: "text", required: true, placeholder: "my-data-bucket" },
      { key: "region", label: "Region", type: "text", required: true, placeholder: "us-east-1" },
      { key: "prefix", label: "Path Prefix", type: "text", required: false, placeholder: "data/exports/" },
    ],
    credentialFields: [
      { key: "accessKeyId", label: "Access Key ID", type: "text", required: true, placeholder: "AKIA..." },
      { key: "secretAccessKey", label: "Secret Access Key", type: "password", required: true },
    ],
  },
  {
    type: "http",
    displayName: "HTTP / URL",
    icon: "globe",
    configFields: [
      { key: "url", label: "File URL", type: "text", required: true, placeholder: "https://example.com/data.csv" },
    ],
    credentialFields: [
      { key: "token", label: "Bearer Token (optional)", type: "password", required: false },
      { key: "username", label: "Username (optional)", type: "text", required: false },
      { key: "password", label: "Password (optional)", type: "password", required: false },
    ],
  },
];

const iconMap: Record<string, typeof Cloud> = {
  cloud: Cloud,
  globe: Globe,
};

interface ConnectorSetupProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete?: (connectorId: string) => void;
}

export function ConnectorSetup({
  open,
  onOpenChange,
  onComplete,
}: ConnectorSetupProps) {
  const [step, setStep] = useState(1);
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [connectorName, setConnectorName] = useState("");

  const provider = PROVIDERS.find((p) => p.type === selectedType);

  const reset = useCallback(() => {
    setStep(1);
    setSelectedType(null);
    setSettings({});
    setCredentials({});
    setTestResult(null);
    setConnectorName("");
  }, []);

  const handleTest = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/connectors/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: selectedType,
          settings,
          credentials,
        }),
      });
      const result = await res.json();
      setTestResult(result);
    } catch {
      setTestResult({ success: false, message: "Test request failed" });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: selectedType,
          name: connectorName || provider?.displayName,
          settings,
          credentials,
          autoSync: false,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setTestResult({ success: false, message: err.error ?? "Failed to save connector" });
        return;
      }

      const { id } = await res.json();

      await fetch(`/api/connectors/${id}/sync`, { method: "POST" });

      onComplete?.(id);
      onOpenChange(false);
      reset();
    } catch {
      setTestResult({ success: false, message: "Network error while saving connector" });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {step === 1 && "Choose Connector Type"}
            {step === 2 && `Configure ${provider?.displayName}`}
            {step === 3 && "Credentials"}
            {step === 4 && "Test & Confirm"}
          </DialogTitle>
        </DialogHeader>

        <div className="flex gap-1 py-2">
          {[1, 2, 3, 4].map((s) => (
            <div
              key={s}
              className={`h-1 flex-1 rounded-full ${
                s <= step ? "bg-primary" : "bg-secondary"
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="grid grid-cols-2 gap-3">
            {PROVIDERS.map((p) => {
              const Icon = iconMap[p.icon] || Cloud;
              return (
                <Card
                  key={p.type}
                  className={`cursor-pointer transition-all ${
                    selectedType === p.type
                      ? "border-primary ring-2 ring-primary/20"
                      : "hover:border-primary/50"
                  }`}
                  onClick={() => setSelectedType(p.type)}
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-center gap-3">
                      <div className="rounded-lg bg-secondary p-2">
                        <Icon className="h-5 w-5" />
                      </div>
                      <CardTitle className="text-sm">
                        {p.displayName}
                      </CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <CardDescription className="text-xs">
                      {p.configFields.length} settings,{" "}
                      {p.credentialFields.length} credentials
                    </CardDescription>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {step === 2 && provider && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Connector Name</Label>
              <Input
                value={connectorName}
                onChange={(e) => setConnectorName(e.target.value)}
                placeholder={provider.displayName}
              />
            </div>
            {provider.configFields.map((field) => (
              <div key={field.key} className="space-y-2">
                <Label>
                  {field.label}
                  {field.required && (
                    <span className="text-destructive"> *</span>
                  )}
                </Label>
                {field.type === "select" && field.options ? (
                  <Select
                    value={settings[field.key] || ""}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        [field.key]: e.target.value,
                      }))
                    }
                  >
                    <option value="">Select...</option>
                    {field.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input
                    type={field.type === "password" ? "password" : "text"}
                    value={settings[field.key] || ""}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        [field.key]: e.target.value,
                      }))
                    }
                    placeholder={field.placeholder}
                  />
                )}
              </div>
            ))}
          </div>
        )}

        {step === 3 && provider && (
          <div className="space-y-4">
            {provider.credentialFields.map((field) => (
              <div key={field.key} className="space-y-2">
                <Label>
                  {field.label}
                  {field.required && (
                    <span className="text-destructive"> *</span>
                  )}
                </Label>
                <Input
                  type={field.type === "password" ? "password" : "text"}
                  value={credentials[field.key] || ""}
                  onChange={(e) =>
                    setCredentials((c) => ({
                      ...c,
                      [field.key]: e.target.value,
                    }))
                  }
                  placeholder={field.placeholder}
                />
              </div>
            ))}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div className="rounded-lg border border-border p-4">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Type</span>
                  <span className="font-medium">
                    {provider?.displayName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Name</span>
                  <span className="font-medium">
                    {connectorName || provider?.displayName}
                  </span>
                </div>
                {Object.entries(settings)
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span className="text-muted-foreground">{k}</span>
                      <span className="font-medium">{v}</span>
                    </div>
                  ))}
              </div>
            </div>

            <Button
              variant="outline"
              onClick={handleTest}
              disabled={isTesting}
              className="w-full"
            >
              {isTesting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : testResult?.success ? (
                <CheckCircle2 className="h-4 w-4 text-green-600" />
              ) : testResult ? (
                <XCircle className="h-4 w-4 text-destructive" />
              ) : null}
              Test Connection
            </Button>

            {testResult && (
              <div
                className={`rounded-md p-3 text-sm ${
                  testResult.success
                    ? "bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200"
                    : "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200"
                }`}
              >
                {testResult.message}
                {testResult.latencyMs && (
                  <span className="ml-2 opacity-60">
                    ({testResult.latencyMs}ms)
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-between pt-2">
          {step > 1 ? (
            <Button variant="outline" onClick={() => setStep(step - 1)}>
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          ) : (
            <div />
          )}

          {step < 4 ? (
            <Button
              onClick={() => setStep(step + 1)}
              disabled={step === 1 && !selectedType}
            >
              Next
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              onClick={handleSave}
              disabled={isSaving || (testResult !== null && !testResult.success)}
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save & Sync Now
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
