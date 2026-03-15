"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Trash2, Loader2, Upload, AlertTriangle, Link2 } from "lucide-react";

interface DataSourceActionsProps {
  datasetId: string;
  sourceId: string;
  sourceFileName: string;
}

interface JoinInfo {
  id: string;
  sourceACol: string;
  sourceBCol: string;
  linkType: string;
}

export default function DataSourceActions({
  datasetId,
  sourceId,
  sourceFileName,
}: DataSourceActionsProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [updating, setUpdating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [showReplaceWarning, setShowReplaceWarning] = useState(false);

  // Delete with join awareness
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [checkingJoins, setCheckingJoins] = useState(false);
  const [joinCount, setJoinCount] = useState(0);
  const [joinDetails, setJoinDetails] = useState<JoinInfo[]>([]);
  const [isLastSource, setIsLastSource] = useState(false);
  const [willReassign, setWillReassign] = useState(false);

  function handleFileSelected(file: File) {
    setPendingFile(file);
    setShowReplaceWarning(true);
  }

  async function handleConfirmReplace() {
    if (!pendingFile) return;
    setShowReplaceWarning(false);
    setUpdating(true);
    try {
      const formData = new FormData();
      formData.append("file", pendingFile);
      formData.append("mode", "replace");

      const res = await fetch(`/api/datasets/${datasetId}/update-source`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json();
        alert(data.error ?? "Update failed");
        return;
      }

      router.refresh();
    } catch {
      alert("Update failed. Please try again.");
    } finally {
      setUpdating(false);
      setPendingFile(null);
    }
  }

  function handleCancelReplace() {
    setShowReplaceWarning(false);
    setPendingFile(null);
  }

  async function handleDeleteClick() {
    setCheckingJoins(true);
    setShowDeleteDialog(true);
    try {
      const res = await fetch(`/api/datasets/${datasetId}/update-source`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId, checkOnly: true }),
      });
      const data = await res.json();
      setJoinCount(data.joinCount ?? 0);
      setJoinDetails(data.joins ?? []);
      setIsLastSource(data.isLastSource ?? false);
      setWillReassign(data.willReassign ?? false);
    } catch {
      setJoinCount(0);
      setJoinDetails([]);
      setIsLastSource(false);
      setWillReassign(false);
    } finally {
      setCheckingJoins(false);
    }
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/datasets/${datasetId}/update-source`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId }),
      });

      const data = await res.json();
      if (!res.ok) {
        alert(data.error ?? "Delete failed");
        return;
      }

      setShowDeleteDialog(false);

      if (data.datasetDeleted) {
        router.push("/datasets");
      } else {
        router.refresh();
      }
    } catch {
      alert("Delete failed. Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="flex gap-2">
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept=".csv,.xlsx,.xls,.json,.xml,.tsv"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFileSelected(file);
            e.target.value = "";
          }}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={updating}
          onClick={() => fileInputRef.current?.click()}
        >
          {updating ? (
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="mr-1.5 h-3.5 w-3.5" />
          )}
          {updating ? "Replacing…" : "Replace All Data"}
        </Button>

        <Button
          variant="outline"
          size="sm"
          className="text-destructive hover:bg-destructive/10"
          onClick={handleDeleteClick}
        >
          <Trash2 className="mr-1.5 h-3.5 w-3.5" />
          Delete
        </Button>
      </div>

      {/* Replace data warning dialog */}
      <Dialog open={showReplaceWarning} onOpenChange={(open) => { if (!open) handleCancelReplace(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Replace All Data?
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p>
              This will <strong>permanently delete all existing rows</strong> in{" "}
              <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                {sourceFileName}
              </code>{" "}
              and replace them with the data from:
            </p>
            {pendingFile && (
              <div className="rounded-lg border bg-muted/50 px-3 py-2 font-medium">
                {pendingFile.name}{" "}
                <span className="font-normal text-muted-foreground">
                  ({(pendingFile.size / 1024).toFixed(1)} KB)
                </span>
              </div>
            )}
            <p className="text-muted-foreground">
              This action cannot be undone. Any dashboards or charts using this
              data source will reflect the new data immediately.
            </p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={handleCancelReplace}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmReplace}>
              <Upload className="mr-1.5 h-4 w-4" />
              Replace All Data
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation dialog with join awareness */}
      <Dialog open={showDeleteDialog} onOpenChange={(open) => { if (!open && !deleting) setShowDeleteDialog(false); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              Delete Data Source?
            </DialogTitle>
          </DialogHeader>

          {checkingJoins ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <p>
                You are about to permanently delete{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                  {sourceFileName}
                </code>
                {isLastSource && (
                  <span className="text-destructive">
                    . This is the last data source — <strong>the entire dataset will be deleted</strong>.
                  </span>
                )}
              </p>

              {joinCount > 0 && !willReassign && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-950/30">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div className="space-y-1.5">
                      <p className="font-semibold text-amber-800 dark:text-amber-200">
                        This source has {joinCount} active join{joinCount !== 1 ? "s" : ""}
                      </p>
                      <p className="text-amber-700 dark:text-amber-300">
                        Deleting this source will also remove {joinCount === 1 ? "this join" : "these joins"}:
                      </p>
                      <ul className="space-y-1">
                        {joinDetails.map((j) => (
                          <li key={j.id} className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                            <Link2 className="h-3 w-3 shrink-0" />
                            <code className="rounded bg-amber-100 px-1 dark:bg-amber-900">
                              {j.sourceACol}
                            </code>
                            <span>&harr;</span>
                            <code className="rounded bg-amber-100 px-1 dark:bg-amber-900">
                              {j.sourceBCol}
                            </code>
                            <span className="text-amber-500">({j.linkType})</span>
                          </li>
                        ))}
                      </ul>
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        Any dashboards or views using these joins will break.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {willReassign && (
                <div className="rounded-lg border border-blue-300 bg-blue-50 p-3 dark:border-blue-700 dark:bg-blue-950/30">
                  <div className="flex items-start gap-2">
                    <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                    <p className="text-sm text-blue-700 dark:text-blue-300">
                      Existing joins will be automatically reassigned to another file in this dataset. Your joins will not be affected.
                    </p>
                  </div>
                </div>
              )}

              <p className="text-muted-foreground">
                This action cannot be undone.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setShowDeleteDialog(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={checkingJoins || deleting}
            >
              {deleting ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="mr-1.5 h-4 w-4" />
              )}
              {deleting
                ? "Deleting…"
                : isLastSource && joinCount > 0
                  ? `Delete & Remove ${joinCount} Join${joinCount !== 1 ? "s" : ""}`
                  : isLastSource
                    ? "Delete Entire Dataset"
                    : "Delete File"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
