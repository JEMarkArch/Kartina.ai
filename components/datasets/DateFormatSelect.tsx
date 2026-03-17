"use client";

import { useState, useCallback, useMemo } from "react";
import { Select } from "@/components/ui/select";
import { Loader2 } from "lucide-react";

const DISPLAY_FORMATS = [
  { value: "date_only", label: "Date Only" },
  { value: "date_time", label: "Date + Time" },
] as const;

const LOCALE_PRESETS = [
  { value: "us", label: "American", example: "MM/DD/YYYY" },
  { value: "eu", label: "European", example: "DD/MM/YYYY" },
  { value: "iso", label: "ISO 8601", example: "YYYY-MM-DD" },
  { value: "uk", label: "UK", example: "DD/MM/YYYY" },
] as const;

function formatSample(
  sampleValue: string | null,
  displayFormat: string,
  locale: string
): string {
  if (!sampleValue) return "";
  try {
    const date = new Date(sampleValue);
    if (isNaN(date.getTime())) return sampleValue;

    const localeMap: Record<string, string> = {
      us: "en-US",
      eu: "de-DE",
      iso: "sv-SE",
      uk: "en-GB",
    };
    const intlLocale = localeMap[locale] ?? "en-US";

    const opts: Intl.DateTimeFormatOptions =
      displayFormat === "date_time"
        ? {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          }
        : { year: "numeric", month: "2-digit", day: "2-digit" };

    return new Intl.DateTimeFormat(intlLocale, opts).format(date);
  } catch {
    return sampleValue;
  }
}

interface DateFormatSelectProps {
  datasetId: string;
  columnName: string;
  currentFormat: string | null;
  currentLocale: string | null;
  sampleValue: string | null;
  onUpdated: (format: string | null, locale: string | null) => void;
}

export function DateFormatSelect({
  datasetId,
  columnName,
  currentFormat,
  currentLocale,
  sampleValue,
  onUpdated,
}: DateFormatSelectProps) {
  const [saving, setSaving] = useState(false);
  const [format, setFormat] = useState(currentFormat ?? "date_only");
  const [locale, setLocale] = useState(currentLocale ?? "us");

  const preview = useMemo(
    () => formatSample(sampleValue, format, locale),
    [sampleValue, format, locale]
  );

  const save = useCallback(
    async (newFormat: string, newLocale: string) => {
      setSaving(true);
      try {
        const res = await fetch(`/api/datasets/${datasetId}/column-settings`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            columnName,
            displayFormat: newFormat,
            formatLocale: newLocale,
          }),
        });
        if (res.ok) {
          onUpdated(newFormat, newLocale);
        }
      } finally {
        setSaving(false);
      }
    },
    [datasetId, columnName, onUpdated]
  );

  return (
    <div className="flex items-center gap-2">
      <Select
        value={format}
        onChange={(e) => {
          setFormat(e.target.value);
          save(e.target.value, locale);
        }}
        className="h-7 w-28 text-xs"
        disabled={saving}
      >
        {DISPLAY_FORMATS.map((f) => (
          <option key={f.value} value={f.value}>
            {f.label}
          </option>
        ))}
      </Select>
      <Select
        value={locale}
        onChange={(e) => {
          setLocale(e.target.value);
          save(format, e.target.value);
        }}
        className="h-7 w-28 text-xs"
        disabled={saving}
      >
        {LOCALE_PRESETS.map((l) => (
          <option key={l.value} value={l.value}>
            {l.label}
          </option>
        ))}
      </Select>
      {saving && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
      {!saving && preview && (
        <span className="text-xs text-muted-foreground">{preview}</span>
      )}
    </div>
  );
}
