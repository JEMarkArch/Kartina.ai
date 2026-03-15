"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LayoutTemplate } from "lucide-react";

export interface DashboardTemplate {
  id: string;
  name: string;
  description: string | null;
  category: string;
  thumbnail_url: string | null;
  layout: Record<string, unknown>;
  widget_configs: Record<string, unknown>[];
  required_columns: Array<{ name: string; type?: string }>;
  owner_id: string | null;
}

interface TemplateGalleryProps {
  onSelect: (template: DashboardTemplate) => void;
}

const CATEGORIES = ["analytics", "sales", "operations", "custom"];

export default function TemplateGallery({ onSelect }: TemplateGalleryProps) {
  const [templates, setTemplates] = useState<DashboardTemplate[]>([]);
  const [myTemplates, setMyTemplates] = useState<DashboardTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();

    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      setUserId(user?.id ?? null);

      const [systemRes, userRes] = await Promise.all([
        supabase.from("dashboard_templates").select("*").is("owner_id", null),
        user
          ? supabase.from("dashboard_templates").select("*").eq("owner_id", user.id)
          : { data: [] as DashboardTemplate[] },
      ]);

      setTemplates((systemRes.data as DashboardTemplate[]) ?? []);
      setMyTemplates((userRes.data as DashboardTemplate[]) ?? []);
      setLoading(false);
    })();
  }, []);

  const byCategory = (list: DashboardTemplate[], cat: string) =>
    list.filter((t) => (t.category ?? "custom") === cat);

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Card key={i} className="animate-pulse">
            <CardHeader className="pb-2">
              <div className="h-4 w-3/4 rounded bg-muted" />
              <div className="h-3 w-1/2 rounded bg-muted" />
            </CardHeader>
            <CardContent>
              <div className="aspect-video rounded bg-muted" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <Tabs defaultValue="all">
      <TabsList>
        <TabsTrigger value="all">All Templates</TabsTrigger>
        {CATEGORIES.map((c) => (
          <TabsTrigger key={c} value={c}>
            {c.charAt(0).toUpperCase() + c.slice(1)}
          </TabsTrigger>
        ))}
        {userId && <TabsTrigger value="mine">My Templates</TabsTrigger>}
      </TabsList>

      <TabsContent value="all" className="mt-4">
        <TemplateGrid
          templates={[...templates, ...myTemplates]}
          onSelect={onSelect}
        />
      </TabsContent>

      {CATEGORIES.map((cat) => (
        <TabsContent key={cat} value={cat} className="mt-4">
          <TemplateGrid
            templates={byCategory(templates, cat)}
            onSelect={onSelect}
          />
        </TabsContent>
      ))}

      {userId && (
        <TabsContent value="mine" className="mt-4">
          <TemplateGrid
            templates={myTemplates}
            onSelect={onSelect}
          />
        </TabsContent>
      )}
    </Tabs>
  );
}

function TemplateGrid({
  templates,
  onSelect,
}: {
  templates: DashboardTemplate[];
  onSelect: (t: DashboardTemplate) => void;
}) {
  if (templates.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No templates in this category.
      </p>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
      {templates.map((t) => (
        <Card
          key={t.id}
          className="cursor-pointer transition-shadow hover:shadow-md"
          onClick={() => onSelect(t)}
        >
          <CardHeader className="pb-2">
            <div className="flex items-start justify-between gap-2">
              <CardTitle className="text-sm">{t.name}</CardTitle>
              <Badge variant="secondary" className="shrink-0 text-xs">
                {t.category ?? "custom"}
              </Badge>
            </div>
            {t.description && (
              <CardDescription className="line-clamp-2 text-xs">
                {t.description}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <div className="aspect-video rounded border bg-muted/50 flex items-center justify-center">
              {t.thumbnail_url ? (
                <img
                  src={t.thumbnail_url}
                  alt={t.name}
                  className="h-full w-full object-cover rounded"
                />
              ) : (
                <LayoutTemplate className="h-10 w-10 text-muted-foreground" />
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
