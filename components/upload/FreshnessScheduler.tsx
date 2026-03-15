"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Clock, CalendarDays } from "lucide-react";

type Frequency = "daily" | "weekly" | "monthly" | "custom";

interface Schedule {
  enabled: boolean;
  frequency: Frequency;
  customIntervalDays?: number;
  gracePeriodHours: number;
  nextDueAt?: string;
}

interface FreshnessSchedulerProps {
  dataSourceId: string;
  schedule?: Schedule;
}

function computeNextDue(frequency: Frequency, customDays?: number): Date {
  const now = new Date();
  const intervalMs =
    frequency === "daily"
      ? 86400000
      : frequency === "weekly"
        ? 604800000
        : frequency === "monthly"
          ? 2592000000
          : (customDays || 1) * 86400000;
  return new Date(now.getTime() + intervalMs);
}

export function FreshnessScheduler({
  dataSourceId,
  schedule: initialSchedule,
}: FreshnessSchedulerProps) {
  const [schedule, setSchedule] = useState<Schedule>(
    initialSchedule ?? {
      enabled: false,
      frequency: "weekly",
      gracePeriodHours: 24,
    }
  );
  const [isSaving, setIsSaving] = useState(false);

  const nextDue = schedule.enabled
    ? computeNextDue(schedule.frequency, schedule.customIntervalDays)
    : null;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await fetch("/api/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataSourceId,
          schedule: {
            ...schedule,
            nextDueAt: nextDue?.toISOString(),
          },
        }),
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4" />
            Freshness Schedule
          </CardTitle>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={schedule.enabled}
              onChange={(e) =>
                setSchedule((s) => ({ ...s, enabled: e.target.checked }))
              }
              className="accent-primary"
            />
            Enabled
          </label>
        </div>
      </CardHeader>

      {schedule.enabled && (
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Frequency</Label>
            <Select
              value={schedule.frequency}
              onChange={(e) =>
                setSchedule((s) => ({
                  ...s,
                  frequency: e.target.value as Frequency,
                }))
              }
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="custom">Custom</option>
            </Select>
          </div>

          {schedule.frequency === "custom" && (
            <div className="space-y-2">
              <Label>Interval (days)</Label>
              <Input
                type="number"
                min={1}
                value={schedule.customIntervalDays ?? ""}
                onChange={(e) =>
                  setSchedule((s) => ({
                    ...s,
                    customIntervalDays: parseInt(e.target.value) || undefined,
                  }))
                }
                className="w-32"
              />
            </div>
          )}

          <div className="space-y-2">
            <Label>Grace Period (hours)</Label>
            <Input
              type="number"
              min={0}
              value={schedule.gracePeriodHours}
              onChange={(e) =>
                setSchedule((s) => ({
                  ...s,
                  gracePeriodHours: parseInt(e.target.value) || 0,
                }))
              }
              className="w-32"
            />
          </div>

          {nextDue && (
            <div className="flex items-center gap-2 rounded-md bg-secondary p-3 text-sm">
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
              <span>
                Next due:{" "}
                <span className="font-medium">
                  {nextDue.toLocaleDateString(undefined, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </span>
            </div>
          )}

          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Schedule
          </Button>
        </CardContent>
      )}
    </Card>
  );
}
