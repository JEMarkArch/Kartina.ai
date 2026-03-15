"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Trash2, Loader2, AlertTriangle } from "lucide-react";

interface DeleteDatasetButtonProps {
  datasetId: string;
  datasetName: string;
  sourceCount: number;
  joinCount: number;
}

export default function DeleteDatasetButton({
  datasetId,
  datasetName,
  sourceCount,
  joinCount,
}: DeleteDatasetButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/datasets/${datasetId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        alert(`Delete failed: ${data.error ?? "Unknown error"}`);
        return;
      }
      router.push("/datasets");
      router.refresh();
    } catch {
      alert("Delete failed — network error");
    } finally {
      setDeleting(false);
    }
  }

  const needsConfirmText = sourceCount > 0 || joinCount > 0;

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={() => setOpen(true)}
      >
        <Trash2 className="mr-1.5 h-4 w-4" />
        Delete Dataset
      </Button>

      <Dialog open={open} onOpenChange={(v) => { if (!deleting) setOpen(v); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Delete Dataset
            </DialogTitle>
            <DialogDescription>
              This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            <p>
              You are about to permanently delete <strong>{datasetName}</strong>.
            </p>

            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 space-y-1.5">
              <p className="font-medium text-destructive">This will remove:</p>
              <ul className="list-disc pl-5 space-y-0.5 text-muted-foreground">
                <li>The dataset and all its metadata</li>
                {sourceCount > 0 && (
                  <li>
                    <strong>{sourceCount}</strong> data source{sourceCount !== 1 ? "s" : ""} and their uploaded files
                  </li>
                )}
                {sourceCount > 0 && (
                  <li>All underlying database tables</li>
                )}
                {joinCount > 0 && (
                  <li>
                    <strong>{joinCount}</strong> active join{joinCount !== 1 ? "s" : ""} connected to this dataset
                  </li>
                )}
              </ul>
            </div>

            {needsConfirmText && (
              <div>
                <p className="mb-1.5 text-xs text-muted-foreground">
                  Type <strong>delete</strong> to confirm:
                </p>
                <input
                  type="text"
                  className="w-full rounded-md border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-destructive/50"
                  placeholder="delete"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  disabled={deleting}
                  autoFocus
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting || (needsConfirmText && confirmText.toLowerCase() !== "delete")}
            >
              {deleting ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  Deleting…
                </>
              ) : (
                <>
                  <Trash2 className="mr-1.5 h-4 w-4" />
                  Delete Everything
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
