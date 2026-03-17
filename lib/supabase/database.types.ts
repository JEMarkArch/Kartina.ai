export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      datasets: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          workspace_id: string | null;
          overlap_mode: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name: string;
          workspace_id?: string | null;
          overlap_mode?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          workspace_id?: string | null;
          overlap_mode?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      data_sources: {
        Row: {
          id: string;
          dataset_id: string | null;
          owner_id: string;
          file_name: string | null;
          file_type: string | null;
          storage_path: string | null;
          table_name: string | null;
          schema_meta: Json | null;
          row_count: number | null;
          last_updated_at: string | null;
          update_count: number | null;
          overlap_override: string | null;
          ingestion_status: string | null;
          schema_issues: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          dataset_id?: string | null;
          owner_id: string;
          file_name?: string | null;
          file_type?: string | null;
          storage_path?: string | null;
          table_name?: string | null;
          schema_meta?: Json | null;
          row_count?: number | null;
          last_updated_at?: string | null;
          update_count?: number | null;
          overlap_override?: string | null;
          ingestion_status?: string | null;
          schema_issues?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          dataset_id?: string | null;
          owner_id?: string;
          file_name?: string | null;
          file_type?: string | null;
          storage_path?: string | null;
          table_name?: string | null;
          schema_meta?: Json | null;
          row_count?: number | null;
          last_updated_at?: string | null;
          update_count?: number | null;
          overlap_override?: string | null;
          ingestion_status?: string | null;
          schema_issues?: Json | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "data_sources_dataset_id_fkey";
            columns: ["dataset_id"];
            isOneToOne: false;
            referencedRelation: "datasets";
            referencedColumns: ["id"];
          },
        ];
      };
      column_links: {
        Row: {
          id: string;
          dataset_id: string | null;
          owner_id: string;
          source_a_col: string | null;
          source_b_col: string | null;
          source_a_id: string | null;
          source_b_id: string | null;
          link_type: string | null;
          ai_confidence: number | null;
          ai_reasoning: string | null;
          user_override: boolean | null;
          excluded_columns: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          dataset_id?: string | null;
          owner_id: string;
          source_a_col?: string | null;
          source_b_col?: string | null;
          source_a_id?: string | null;
          source_b_id?: string | null;
          link_type?: string | null;
          ai_confidence?: number | null;
          ai_reasoning?: string | null;
          user_override?: boolean | null;
          excluded_columns?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          dataset_id?: string | null;
          owner_id?: string;
          source_a_col?: string | null;
          source_b_col?: string | null;
          source_a_id?: string | null;
          source_b_id?: string | null;
          link_type?: string | null;
          ai_confidence?: number | null;
          ai_reasoning?: string | null;
          user_override?: boolean | null;
          excluded_columns?: Json | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "column_links_dataset_id_fkey";
            columns: ["dataset_id"];
            isOneToOne: false;
            referencedRelation: "datasets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "column_links_source_a_id_fkey";
            columns: ["source_a_id"];
            isOneToOne: false;
            referencedRelation: "data_sources";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "column_links_source_b_id_fkey";
            columns: ["source_b_id"];
            isOneToOne: false;
            referencedRelation: "data_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      conversations: {
        Row: {
          id: string;
          dataset_id: string | null;
          owner_id: string;
          title: string | null;
          model_used: string | null;
          pinned: boolean | null;
          share_token: string | null;
          workspace_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          dataset_id?: string | null;
          owner_id: string;
          title?: string | null;
          model_used?: string | null;
          pinned?: boolean | null;
          share_token?: string | null;
          workspace_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          dataset_id?: string | null;
          owner_id?: string;
          title?: string | null;
          model_used?: string | null;
          pinned?: boolean | null;
          share_token?: string | null;
          workspace_id?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "conversations_dataset_id_fkey";
            columns: ["dataset_id"];
            isOneToOne: false;
            referencedRelation: "datasets";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: {
          id: string;
          conversation_id: string | null;
          owner_id: string;
          role: string | null;
          content: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          conversation_id?: string | null;
          owner_id: string;
          role?: string | null;
          content?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          conversation_id?: string | null;
          owner_id?: string;
          role?: string | null;
          content?: Json | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      dashboards: {
        Row: {
          id: string;
          dataset_id: string | null;
          owner_id: string;
          title: string | null;
          layout: Json | null;
          filters: Json | null;
          is_public: boolean | null;
          share_token: string | null;
          scope: string | null;
          source_id: string | null;
          workspace_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          dataset_id?: string | null;
          owner_id: string;
          title?: string | null;
          layout?: Json | null;
          filters?: Json | null;
          is_public?: boolean | null;
          share_token?: string | null;
          scope?: string | null;
          source_id?: string | null;
          workspace_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          dataset_id?: string | null;
          owner_id?: string;
          title?: string | null;
          layout?: Json | null;
          filters?: Json | null;
          is_public?: boolean | null;
          share_token?: string | null;
          scope?: string | null;
          source_id?: string | null;
          workspace_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dashboards_dataset_id_fkey";
            columns: ["dataset_id"];
            isOneToOne: false;
            referencedRelation: "datasets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dashboards_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "data_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      widgets: {
        Row: {
          id: string;
          dashboard_id: string | null;
          owner_id: string;
          widget_type: string | null;
          chart_config: Json | null;
          text_content: string | null;
          source_query: string | null;
          position: Json | null;
          filter_scope: string | null;
          style_overrides: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          dashboard_id?: string | null;
          owner_id: string;
          widget_type?: string | null;
          chart_config?: Json | null;
          text_content?: string | null;
          source_query?: string | null;
          position?: Json | null;
          filter_scope?: string | null;
          style_overrides?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          dashboard_id?: string | null;
          owner_id?: string;
          widget_type?: string | null;
          chart_config?: Json | null;
          text_content?: string | null;
          source_query?: string | null;
          position?: Json | null;
          filter_scope?: string | null;
          style_overrides?: Json | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "widgets_dashboard_id_fkey";
            columns: ["dashboard_id"];
            isOneToOne: false;
            referencedRelation: "dashboards";
            referencedColumns: ["id"];
          },
        ];
      };
      user_api_keys: {
        Row: {
          id: string;
          owner_id: string;
          provider: string;
          encrypted_key: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          provider: string;
          encrypted_key: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          provider?: string;
          encrypted_key?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      dimension_taxonomies: {
        Row: {
          id: string;
          data_source_id: string | null;
          owner_id: string;
          column_name: string;
          delimiter: string;
          expected_levels: number | null;
          level_definitions: Json;
          violation_mode: string | null;
          delimiter_mode: string | null;
          position_delimiters: Json | null;
          updated_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          data_source_id?: string | null;
          owner_id: string;
          column_name: string;
          delimiter: string;
          expected_levels?: number | null;
          level_definitions: Json;
          violation_mode?: string | null;
          delimiter_mode?: string | null;
          position_delimiters?: Json | null;
          updated_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          data_source_id?: string | null;
          owner_id?: string;
          column_name?: string;
          delimiter?: string;
          expected_levels?: number | null;
          level_definitions?: Json;
          violation_mode?: string | null;
          delimiter_mode?: string | null;
          position_delimiters?: Json | null;
          updated_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dimension_taxonomies_data_source_id_fkey";
            columns: ["data_source_id"];
            isOneToOne: false;
            referencedRelation: "data_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      taxonomy_violations: {
        Row: {
          id: string;
          taxonomy_id: string | null;
          owner_id: string;
          row_index: number | null;
          column_value: string | null;
          violation_type: string | null;
          violation_detail: Json | null;
          ai_suggestion: string | null;
          corrected_value: string | null;
          status: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          taxonomy_id?: string | null;
          owner_id: string;
          row_index?: number | null;
          column_value?: string | null;
          violation_type?: string | null;
          violation_detail?: Json | null;
          ai_suggestion?: string | null;
          corrected_value?: string | null;
          status?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          taxonomy_id?: string | null;
          owner_id?: string;
          row_index?: number | null;
          column_value?: string | null;
          violation_type?: string | null;
          violation_detail?: Json | null;
          ai_suggestion?: string | null;
          corrected_value?: string | null;
          status?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "taxonomy_violations_taxonomy_id_fkey";
            columns: ["taxonomy_id"];
            isOneToOne: false;
            referencedRelation: "dimension_taxonomies";
            referencedColumns: ["id"];
          },
        ];
      };
      data_source_schedules: {
        Row: {
          id: string;
          data_source_id: string | null;
          owner_id: string;
          frequency: string;
          custom_interval_days: number | null;
          next_due_at: string;
          grace_period_hours: number | null;
          is_active: boolean | null;
          last_notified_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          data_source_id?: string | null;
          owner_id: string;
          frequency: string;
          custom_interval_days?: number | null;
          next_due_at: string;
          grace_period_hours?: number | null;
          is_active?: boolean | null;
          last_notified_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          data_source_id?: string | null;
          owner_id?: string;
          frequency?: string;
          custom_interval_days?: number | null;
          next_due_at?: string;
          grace_period_hours?: number | null;
          is_active?: boolean | null;
          last_notified_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "data_source_schedules_data_source_id_fkey";
            columns: ["data_source_id"];
            isOneToOne: false;
            referencedRelation: "data_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          id: string;
          owner_id: string;
          type: string;
          title: string;
          body: string | null;
          metadata: Json | null;
          is_read: boolean | null;
          email_sent: boolean | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          type: string;
          title: string;
          body?: string | null;
          metadata?: Json | null;
          is_read?: boolean | null;
          email_sent?: boolean | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          type?: string;
          title?: string;
          body?: string | null;
          metadata?: Json | null;
          is_read?: boolean | null;
          email_sent?: boolean | null;
          created_at?: string;
        };
        Relationships: [];
      };
      data_connectors: {
        Row: {
          id: string;
          data_source_id: string | null;
          dataset_id: string | null;
          owner_id: string;
          connector_type: string;
          config: Json;
          credentials_enc: string | null;
          file_pattern: string | null;
          update_mode: string | null;
          auto_sync: boolean | null;
          sync_schedule: string | null;
          last_sync_at: string | null;
          last_sync_status: string | null;
          last_sync_error: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          data_source_id?: string | null;
          dataset_id?: string | null;
          owner_id: string;
          connector_type: string;
          config: Json;
          credentials_enc?: string | null;
          file_pattern?: string | null;
          update_mode?: string | null;
          auto_sync?: boolean | null;
          sync_schedule?: string | null;
          last_sync_at?: string | null;
          last_sync_status?: string | null;
          last_sync_error?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          data_source_id?: string | null;
          dataset_id?: string | null;
          owner_id?: string;
          connector_type?: string;
          config?: Json;
          credentials_enc?: string | null;
          file_pattern?: string | null;
          update_mode?: string | null;
          auto_sync?: boolean | null;
          sync_schedule?: string | null;
          last_sync_at?: string | null;
          last_sync_status?: string | null;
          last_sync_error?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "data_connectors_data_source_id_fkey";
            columns: ["data_source_id"];
            isOneToOne: false;
            referencedRelation: "data_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      connector_sync_logs: {
        Row: {
          id: string;
          connector_id: string | null;
          owner_id: string;
          status: string;
          trigger_type: string;
          file_name: string | null;
          file_size_bytes: number | null;
          rows_processed: number | null;
          update_mode: string | null;
          error_message: string | null;
          duration_ms: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          connector_id?: string | null;
          owner_id: string;
          status: string;
          trigger_type: string;
          file_name?: string | null;
          file_size_bytes?: number | null;
          rows_processed?: number | null;
          update_mode?: string | null;
          error_message?: string | null;
          duration_ms?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          connector_id?: string | null;
          owner_id?: string;
          status?: string;
          trigger_type?: string;
          file_name?: string | null;
          file_size_bytes?: number | null;
          rows_processed?: number | null;
          update_mode?: string | null;
          error_message?: string | null;
          duration_ms?: number | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "connector_sync_logs_connector_id_fkey";
            columns: ["connector_id"];
            isOneToOne: false;
            referencedRelation: "data_connectors";
            referencedColumns: ["id"];
          },
        ];
      };
      calculated_columns: {
        Row: {
          id: string;
          dataset_id: string | null;
          owner_id: string;
          name: string;
          expression: string;
          description: string | null;
          data_type: string | null;
          ai_suggested: boolean | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          dataset_id?: string | null;
          owner_id: string;
          name: string;
          expression: string;
          description?: string | null;
          data_type?: string | null;
          ai_suggested?: boolean | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          dataset_id?: string | null;
          owner_id?: string;
          name?: string;
          expression?: string;
          description?: string | null;
          data_type?: string | null;
          ai_suggested?: boolean | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calculated_columns_dataset_id_fkey";
            columns: ["dataset_id"];
            isOneToOne: false;
            referencedRelation: "datasets";
            referencedColumns: ["id"];
          },
        ];
      };
      query_cache: {
        Row: {
          id: string;
          query_hash: string;
          dataset_id: string | null;
          result: Json;
          row_count: number | null;
          created_at: string;
          expires_at: string;
          data_version: number;
        };
        Insert: {
          id?: string;
          query_hash: string;
          dataset_id?: string | null;
          result: Json;
          row_count?: number | null;
          created_at?: string;
          expires_at: string;
          data_version: number;
        };
        Update: {
          id?: string;
          query_hash?: string;
          dataset_id?: string | null;
          result?: Json;
          row_count?: number | null;
          created_at?: string;
          expires_at?: string;
          data_version?: number;
        };
        Relationships: [];
      };
      query_performance_log: {
        Row: {
          id: string;
          query_hash: string | null;
          dataset_id: string | null;
          duration_ms: number | null;
          row_count: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          query_hash?: string | null;
          dataset_id?: string | null;
          duration_ms?: number | null;
          row_count?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          query_hash?: string | null;
          dataset_id?: string | null;
          duration_ms?: number | null;
          row_count?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      saved_queries: {
        Row: {
          id: string;
          owner_id: string;
          dataset_id: string | null;
          workspace_id: string | null;
          name: string;
          description: string | null;
          sql_text: string;
          tags: string[] | null;
          source_message_id: string | null;
          usage_count: number | null;
          last_used_at: string | null;
          created_at: string;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          owner_id: string;
          dataset_id?: string | null;
          workspace_id?: string | null;
          name: string;
          description?: string | null;
          sql_text: string;
          tags?: string[] | null;
          source_message_id?: string | null;
          usage_count?: number | null;
          last_used_at?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          owner_id?: string;
          dataset_id?: string | null;
          workspace_id?: string | null;
          name?: string;
          description?: string | null;
          sql_text?: string;
          tags?: string[] | null;
          source_message_id?: string | null;
          usage_count?: number | null;
          last_used_at?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      workspaces: {
        Row: {
          id: string;
          name: string;
          slug: string;
          owner_id: string;
          settings: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          owner_id: string;
          settings?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          owner_id?: string;
          settings?: Json | null;
          created_at?: string;
        };
        Relationships: [];
      };
      workspace_members: {
        Row: {
          id: string;
          workspace_id: string | null;
          user_id: string | null;
          role: string;
          invited_by: string | null;
          joined_at: string | null;
        };
        Insert: {
          id?: string;
          workspace_id?: string | null;
          user_id?: string | null;
          role: string;
          invited_by?: string | null;
          joined_at?: string | null;
        };
        Update: {
          id?: string;
          workspace_id?: string | null;
          user_id?: string | null;
          role?: string;
          invited_by?: string | null;
          joined_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      dashboard_versions: {
        Row: {
          id: string;
          dashboard_id: string | null;
          owner_id: string;
          version_number: number;
          snapshot: Json;
          change_summary: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          dashboard_id?: string | null;
          owner_id: string;
          version_number: number;
          snapshot: Json;
          change_summary?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          dashboard_id?: string | null;
          owner_id?: string;
          version_number?: number;
          snapshot?: Json;
          change_summary?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dashboard_versions_dashboard_id_fkey";
            columns: ["dashboard_id"];
            isOneToOne: false;
            referencedRelation: "dashboards";
            referencedColumns: ["id"];
          },
        ];
      };
      dashboard_templates: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          category: string | null;
          thumbnail_url: string | null;
          layout: Json;
          widget_configs: Json;
          required_columns: Json | null;
          is_system: boolean | null;
          owner_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          category?: string | null;
          thumbnail_url?: string | null;
          layout: Json;
          widget_configs: Json;
          required_columns?: Json | null;
          is_system?: boolean | null;
          owner_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          description?: string | null;
          category?: string | null;
          thumbnail_url?: string | null;
          layout?: Json;
          widget_configs?: Json;
          required_columns?: Json | null;
          is_system?: boolean | null;
          owner_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      api_keys: {
        Row: {
          id: string;
          owner_id: string;
          workspace_id: string | null;
          name: string;
          key_hash: string;
          key_prefix: string;
          scopes: string[];
          last_used_at: string | null;
          expires_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          workspace_id?: string | null;
          name: string;
          key_hash: string;
          key_prefix: string;
          scopes: string[];
          last_used_at?: string | null;
          expires_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          workspace_id?: string | null;
          name?: string;
          key_hash?: string;
          key_prefix?: string;
          scopes?: string[];
          last_used_at?: string | null;
          expires_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      webhooks: {
        Row: {
          id: string;
          owner_id: string;
          workspace_id: string | null;
          name: string;
          url: string;
          events: string[];
          secret: string;
          is_active: boolean | null;
          last_triggered_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          workspace_id?: string | null;
          name: string;
          url: string;
          events: string[];
          secret: string;
          is_active?: boolean | null;
          last_triggered_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          workspace_id?: string | null;
          name?: string;
          url?: string;
          events?: string[];
          secret?: string;
          is_active?: boolean | null;
          last_triggered_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      webhook_deliveries: {
        Row: {
          id: string;
          webhook_id: string | null;
          event: string;
          payload: Json | null;
          response_code: number | null;
          status: string | null;
          attempts: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          webhook_id?: string | null;
          event: string;
          payload?: Json | null;
          response_code?: number | null;
          status?: string | null;
          attempts?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          webhook_id?: string | null;
          event?: string;
          payload?: Json | null;
          response_code?: number | null;
          status?: string | null;
          attempts?: number | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_deliveries_webhook_id_fkey";
            columns: ["webhook_id"];
            isOneToOne: false;
            referencedRelation: "webhooks";
            referencedColumns: ["id"];
          },
        ];
      };
      column_settings: {
        Row: {
          id: string;
          dataset_id: string;
          column_name: string;
          owner_id: string;
          aggregation: string | null;
          display_format: string | null;
          format_locale: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          dataset_id: string;
          column_name: string;
          owner_id: string;
          aggregation?: string | null;
          display_format?: string | null;
          format_locale?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          dataset_id?: string;
          column_name?: string;
          owner_id?: string;
          aggregation?: string | null;
          display_format?: string | null;
          format_locale?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "column_settings_dataset_id_fkey";
            columns: ["dataset_id"];
            isOneToOne: false;
            referencedRelation: "datasets";
            referencedColumns: ["id"];
          },
        ];
      };
      scheduled_reports: {
        Row: {
          id: string;
          dashboard_id: string | null;
          owner_id: string;
          recipient_email: string;
          schedule: string | null;
          last_sent_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          dashboard_id?: string | null;
          owner_id: string;
          recipient_email: string;
          schedule?: string | null;
          last_sent_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          dashboard_id?: string | null;
          owner_id?: string;
          recipient_email?: string;
          schedule?: string | null;
          last_sent_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      execute_sql: {
        Args: { sql_text: string };
        Returns: undefined;
      };
      execute_query: {
        Args: { query_text: string };
        Returns: Json;
      };
      apply_rls_to_dynamic_table: {
        Args: { table_name: string; user_id: string };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
