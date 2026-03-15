"use client";

import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

interface RegenerateButtonProps {
  onRegenerate: () => void;
  isStreaming: boolean;
}

export default function RegenerateButton({
  onRegenerate,
  isStreaming,
}: RegenerateButtonProps) {
  return (
    <div className="flex justify-center py-2">
      <Button
        variant="outline"
        size="sm"
        onClick={onRegenerate}
        disabled={isStreaming}
        className="gap-1.5"
      >
        <RefreshCw className="h-3 w-3" />
        Regenerate response
      </Button>
    </div>
  );
}
