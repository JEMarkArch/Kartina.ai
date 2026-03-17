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
import {
  Loader2,
  CheckCircle2,
  XCircle,
  Cloud,
  Globe,
  Server,
  FileSpreadsheet,
  Database,
  Snowflake,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";

interface ConnectorProvider {
  type: string;
  displayName: string;
  icon: string;
  category: "file" | "spreadsheet" | "database";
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
    category: "file",
    configFields: [
      { key: "bucket", label: "Bucket Name", type: "text", required: true, placeholder: "my-data-bucket" },
      { key: "region", label: "Region", type: "text", required: true, placeholder: "us-east-1" },
      { key: "prefix", label: "Path Prefix", type: "text", required: false, placeholder: "data/exports/" },
      { key: "endpoint", label: "Custom Endpoint (S3-compatible)", type: "text", required: false, placeholder: "https://s3.custom.com" },
    ],
    credentialFields: [
      { key: "accessKeyId", label: "Access Key ID", type: "text", required: true, placeholder: "AKIA..." },
      { key: "secretAccessKey", label: "Secret Access Key", type: "password", required: true },
    ],
  },
  {
    type: "gcs",
    displayName: "Google Cloud Storage",
    icon: "cloud",
    category: "file",
    configFields: [
      { key: "bucket", label: "Bucket Name", type: "text", required: true, placeholder: "my-gcs-bucket" },
      { key: "prefix", label: "Path Prefix", type: "text", required: false, placeholder: "data/exports/" },
    ],
    credentialFields: [
      { key: "serviceAccountJson", label: "Service Account JSON", type: "password", required: true, placeholder: '{"type":"service_account","project_id":"..."}' },
    ],
  },
  {
    type: "azure_blob",
    displayName: "Azure Blob Storage",
    icon: "cloud",
    category: "file",
    configFields: [
      { key: "containerName", label: "Container Name", type: "text", required: true, placeholder: "my-container" },
      { key: "accountName", label: "Storage Account Name", type: "text", required: true, placeholder: "mystorageaccount" },
      { key: "prefix", label: "Path Prefix", type: "text", required: false, placeholder: "data/exports/" },
    ],
    credentialFields: [
      { key: "connectionString", label: "Connection String", type: "password", required: true, placeholder: "DefaultEndpointsProtocol=https;AccountName=..." },
    ],
  },
  {
    type: "http",
    displayName: "HTTP / URL",
    icon: "globe",
    category: "file",
    configFields: [
      { key: "url", label: "File URL", type: "text", required: true, placeholder: "https://example.com/data.csv" },
      { key: "method", label: "HTTP Method", type: "select", required: false, options: ["GET", "POST"] },
    ],
    credentialFields: [
      { key: "authType", label: "Auth Type", type: "text", required: false, placeholder: "none" },
      { key: "token", label: "Bearer Token", type: "password", required: false, placeholder: "Token (if using bearer auth)" },
      { key: "username", label: "Username", type: "text", required: false, placeholder: "Username (if using basic auth)" },
      { key: "password", label: "Password", type: "password", required: false, placeholder: "Password (if using basic auth)" },
    ],
  },
  {
    type: "sftp",
    displayName: "SFTP Server",
    icon: "server",
    category: "file",
    configFields: [
      { key: "host", label: "Host", type: "text", required: true, placeholder: "sftp.example.com" },
      { key: "port", label: "Port", type: "number", required: true, placeholder: "22" },
      { key: "remotePath", label: "Remote Path", type: "text", required: false, placeholder: "/home/user/data" },
    ],
    credentialFields: [
      { key: "username", label: "Username", type: "text", required: true, placeholder: "sftpuser" },
      { key: "password", label: "Password", type: "password", required: true, placeholder: "Enter password" },
      { key: "privateKey", label: "Private Key (PEM)", type: "password", required: false, placeholder: "-----BEGIN RSA PRIVATE KEY-----" },
    ],
  },
  {
    type: "google_sheets",
    displayName: "Google Sheets",
    icon: "sheet",
    category: "spreadsheet",
    configFields: [
      { key: "spreadsheetId", label: "Spreadsheet ID", type: "text", required: true, placeholder: "The spreadsheet ID from the URL" },
      { key: "sheetName", label: "Sheet Name", type: "text", required: false, placeholder: "Specific sheet name (default: first sheet)" },
    ],
    credentialFields: [
      { key: "serviceAccountJson", label: "Service Account JSON Key", type: "password", required: true, placeholder: '{"type":"service_account","project_id":"..."}' },
    ],
  },
  {
    type: "databricks",
    displayName: "Databricks",
    icon: "database",
    category: "database",
    configFields: [
      { key: "host", label: "Host", type: "text", required: true, placeholder: "workspace-id.cloud.databricks.com" },
      { key: "httpPath", label: "HTTP Path", type: "text", required: true, placeholder: "/sql/1.0/warehouses/..." },
      { key: "catalog", label: "Catalog", type: "text", required: false, placeholder: "main" },
      { key: "schema", label: "Schema", type: "text", required: false, placeholder: "default" },
    ],
    credentialFields: [
      { key: "token", label: "Access Token", type: "password", required: true, placeholder: "Databricks personal access token" },
    ],
  },
  {
    type: "snowflake",
    displayName: "Snowflake",
    icon: "snowflake",
    category: "database",
    configFields: [
      { key: "account", label: "Account Identifier", type: "text", required: true, placeholder: "xy12345.us-east-1" },
      { key: "warehouse", label: "Warehouse", type: "text", required: true, placeholder: "COMPUTE_WH" },
      { key: "database", label: "Database", type: "text", required: true, placeholder: "MY_DATABASE" },
      { key: "schema", label: "Schema", type: "text", required: false, placeholder: "PUBLIC" },
    ],
    credentialFields: [
      { key: "username", label: "Username", type: "text", required: true, placeholder: "my_user" },
      { key: "password", label: "Password", type: "password", required: true },
    ],
  },
  {
    type: "bigquery",
    displayName: "Google BigQuery",
    icon: "database",
    category: "database",
    configFields: [
      { key: "projectId", label: "Project ID", type: "text", required: true, placeholder: "my-gcp-project" },
      { key: "datasetId", label: "Dataset ID", type: "text", required: false, placeholder: "my_dataset" },
    ],
    credentialFields: [
      { key: "serviceAccountJson", label: "Service Account JSON", type: "password", required: true, placeholder: '{"type":"service_account",...}' },
    ],
  },
  {
    type: "postgres",
    displayName: "PostgreSQL",
    icon: "database",
    category: "database",
    configFields: [
      { key: "host", label: "Host", type: "text", required: true, placeholder: "localhost" },
      { key: "port", label: "Port", type: "number", required: true, placeholder: "5432" },
      { key: "database", label: "Database", type: "text", required: true, placeholder: "my_database" },
    ],
    credentialFields: [
      { key: "user", label: "User", type: "text", required: true, placeholder: "postgres" },
      { key: "password", label: "Password", type: "password", required: true },
      { key: "ssl", label: "SSL", type: "text", required: false, placeholder: "true or false" },
    ],
  },
  {
    type: "mysql",
    displayName: "MySQL",
    icon: "database",
    category: "database",
    configFields: [
      { key: "host", label: "Host", type: "text", required: true, placeholder: "localhost" },
      { key: "port", label: "Port", type: "number", required: true, placeholder: "3306" },
      { key: "database", label: "Database", type: "text", required: true, placeholder: "my_database" },
    ],
    credentialFields: [
      { key: "user", label: "User", type: "text", required: true, placeholder: "root" },
      { key: "password", label: "Password", type: "password", required: true },
    ],
  },
];

const iconMap: Record<string, typeof Cloud> = {
  cloud: Cloud,
  globe: Globe,
  server: Server,
  sheet: FileSpreadsheet,
  database: Database,
  snowflake: Snowflake,
};

const SYNC_PRESETS = [
  { label: "Hourly", value: "1h" },
  { label: "Every 6 hours", value: "6h" },
  { label: "Daily", value: "24h" },
  { label: "Weekly", value: "168h" },
  { label: "Monthly", value: "720h" },
] as const;

interface ConnectorSetupProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onComplete?: (connectorId: string) => void;
  inline?: boolean;
  datasetId?: string;
  datasetName?: string;
}

export function ConnectorSetup({
  open,
  onOpenChange,
  onComplete,
  inline = false,
  datasetId,
  datasetName: datasetNameProp,
}: ConnectorSetupProps) {
  const [step, setStep] = useState(1);
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [connectorName, setConnectorName] = useState("");
  const [autoSync, setAutoSync] = useState(false);
  const [syncSchedule, setSyncSchedule] = useState("24h");
  const [customHours, setCustomHours] = useState("");
  const [useCustom, setUseCustom] = useState(false);

  const provider = PROVIDERS.find((p) => p.type === selectedType);
  const totalSteps = 5;

  const reset = useCallback(() => {
    setStep(1);
    setSelectedType(null);
    setSettings({});
    setCredentials({});
    setTestResult(null);
    setConnectorName("");
    setAutoSync(false);
    setSyncSchedule("24h");
    setCustomHours("");
    setUseCustom(false);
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

  const resolvedSchedule = useCustom && customHours
    ? `${customHours}h`
    : syncSchedule;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const body: Record<string, unknown> = {
        type: selectedType,
        name: connectorName || provider?.displayName,
        settings,
        credentials,
        autoSync,
        syncSchedule: autoSync ? resolvedSchedule : undefined,
      };
      if (datasetId) {
        body.datasetId = datasetId;
      } else if (datasetNameProp) {
        body.datasetName = datasetNameProp;
      }

      const res = await fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setTestResult({ success: false, message: err.error ?? "Failed to save connector" });
        return;
      }

      const { id } = await res.json();

      await fetch(`/api/connectors/${id}/sync`, { method: "POST" });

      onComplete?.(id);
      if (!inline) {
        onOpenChange?.(false);
      }
      reset();
    } catch {
      setTestResult({ success: false, message: "Network error while saving connector" });
    } finally {
      setIsSaving(false);
    }
  };

  const content = (
    <>
      {!inline && (
        <DialogHeader>
          <DialogTitle>
            {step === 1 && "Choose Connector Type"}
            {step === 2 && `Configure ${provider?.displayName}`}
            {step === 3 && "Credentials"}
            {step === 4 && "Sync Schedule"}
            {step === 5 && "Test & Confirm"}
          </DialogTitle>
        </DialogHeader>
      )}

      {inline && (
        <h3 className="text-lg font-semibold">
          {step === 1 && "Choose Connector Type"}
          {step === 2 && `Configure ${provider?.displayName}`}
          {step === 3 && "Credentials"}
          {step === 4 && "Sync Schedule"}
          {step === 5 && "Test & Confirm"}
        </h3>
      )}

      <div className="flex gap-1 py-2">
        {Array.from({ length: totalSteps }, (_, i) => i + 1).map((s) => (
          <div
            key={s}
            className={`h-1 flex-1 rounded-full ${
              s <= step ? "bg-primary" : "bg-secondary"
            }`}
          />
        ))}
      </div>

      {step === 1 && (
        <div className="space-y-3">
          {datasetNameProp && (
            <p className="text-sm text-muted-foreground">
              Connecting to dataset: <strong>{datasetNameProp}</strong>
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                      {p.category}
                    </CardDescription>
                  </CardContent>
                </Card>
              );
            })}
          </div>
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
          <div className="space-y-3">
            <Label>Import Mode</Label>
            <div className="flex flex-col gap-2">
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input
                  type="radio"
                  name="syncMode"
                  checked={!autoSync}
                  onChange={() => setAutoSync(false)}
                  className="accent-primary"
                />
                <div>
                  <p className="text-sm font-medium">One-time import</p>
                  <p className="text-xs text-muted-foreground">
                    Import data once, no automatic updates
                  </p>
                </div>
              </label>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input
                  type="radio"
                  name="syncMode"
                  checked={autoSync}
                  onChange={() => setAutoSync(true)}
                  className="accent-primary"
                />
                <div>
                  <p className="text-sm font-medium">Recurring sync</p>
                  <p className="text-xs text-muted-foreground">
                    Automatically sync data on a schedule
                  </p>
                </div>
              </label>
            </div>
          </div>

          {autoSync && (
            <div className="space-y-3">
              <Label>Sync Frequency</Label>
              <div className="flex flex-wrap gap-2">
                {SYNC_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => {
                      setSyncSchedule(preset.value);
                      setUseCustom(false);
                    }}
                    className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
                      !useCustom && syncSchedule === preset.value
                        ? "border-primary bg-primary text-primary-foreground"
                        : "hover:border-primary/50"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setUseCustom(true)}
                  className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
                    useCustom
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:border-primary/50"
                  }`}
                >
                  Custom
                </button>
              </div>
              {useCustom && (
                <div className="flex items-center gap-2">
                  <Label className="shrink-0">Every</Label>
                  <Input
                    type="number"
                    min="1"
                    value={customHours}
                    onChange={(e) => setCustomHours(e.target.value)}
                    placeholder="12"
                    className="w-24"
                  />
                  <span className="text-sm text-muted-foreground">hours</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {step === 5 && (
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
              <div className="flex justify-between">
                <span className="text-muted-foreground">Sync</span>
                <span className="font-medium">
                  {autoSync ? `Every ${resolvedSchedule}` : "One-time import"}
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

        {step < totalSteps ? (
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
    </>
  );

  if (inline) {
    return <div className="space-y-4">{content}</div>;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">{content}</DialogContent>
    </Dialog>
  );
}
