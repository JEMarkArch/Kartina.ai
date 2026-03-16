import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

export function sanitizeTableName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 50);
}

export function generateShortId(): string {
  return Math.random().toString(36).substring(2, 10);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Validates that a string is a safe SQL identifier (column/table name).
 * Only allows alphanumeric characters, underscores, and dots (for nested JSON).
 * Rejects empty strings and strings that don't start with a letter or underscore.
 */
export function isSafeIdentifier(name: string): boolean {
  return /^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(name) && name.length <= 128;
}

/**
 * Sanitizes a SQL identifier by removing dangerous characters.
 * Returns null if the result is empty after sanitization.
 */
export function sanitizeIdentifier(name: string): string | null {
  const sanitized = name.replace(/[^a-zA-Z0-9_]/g, "");
  if (!sanitized || !/^[a-zA-Z_]/.test(sanitized)) return null;
  return sanitized.slice(0, 128);
}
