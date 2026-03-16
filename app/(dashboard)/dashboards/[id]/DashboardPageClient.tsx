"use client";

import { useState, useCallback } from "react";
import ChatCanvasLayout from "@/components/shared/ChatCanvasLayout";
import DashboardChat from "@/components/canvas/DashboardChat";
import { useCanvasStore } from "@/components/canvas/useCanvasStore";

interface DashboardPageClientProps {
  dashboard: Record<string, unknown> & {
    id: string;
    title: string;
    owner_id: string;
    dataset_id: string | null;
    scope?: string;
    source_id?: string | null;
    widgets?: Record<string, unknown>[];
  };
  userId: string;
  isOwner: boolean;
}

export default function DashboardPageClient({
  dashboard,
  userId,
  isOwner,
}: DashboardPageClientProps) {
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const datasetId = (dashboard.dataset_id as string) ?? "__datalake__";
  const scope = (dashboard.scope as string) ?? "dataset";
  const sourceId = dashboard.source_id as string | null;
  const setFilterFromChat = useCanvasStore((s) => s.setFilterFromChat);
  const clearFilter = useCanvasStore((s) => s.clearFilter);

  const handleFilterUpdate = useCallback(
    (filter: { column: string; operator: string; value: unknown }) => {
      const f = filter as { column: string; operator: string; value: unknown; clear?: boolean };
      if (f.clear) {
        clearFilter(f.column);
      } else {
        setFilterFromChat(f.column, f.operator, f.value);
      }
    },
    [setFilterFromChat, clearFilter]
  );

  return (
    <div className="h-[calc(100vh-56px)]">
      <ChatCanvasLayout
        canvasOpen={true}
        userId={userId}
        datasetId={datasetId}
        dashboard={dashboard as any}
        isOwner={isOwner}
        chatCollapsed={chatCollapsed}
        chatWidthPercent={28}
      >
        <DashboardChat
          dashboardId={dashboard.id}
          datasetId={dashboard.dataset_id}
          userId={userId}
          scope={scope}
          sourceId={sourceId}
          onFilterUpdate={handleFilterUpdate}
          onCollapsedChange={setChatCollapsed}
        />
      </ChatCanvasLayout>
    </div>
  );
}
