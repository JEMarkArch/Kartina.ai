-- 009_templates_seed.sql
-- Seed system dashboard templates

insert into dashboard_templates (name, description, category, layout, widget_configs, required_columns, is_system, owner_id)
values
  (
    'Sales Overview',
    'Track revenue, units sold, and sales trends over time.',
    'sales',
    '{"rows": [{"height": "1fr", "widgets": ["revenue_kpi", "units_kpi"]}, {"height": "2fr", "widgets": ["sales_trend"]}, {"height": "2fr", "widgets": ["top_products", "region_breakdown"]}]}'::jsonb,
    '{"revenue_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "revenue"}, "units_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "units_sold"}, "sales_trend": {"type": "chart", "chartType": "line", "xAxis": "date", "yAxis": "revenue"}, "top_products": {"type": "chart", "chartType": "bar", "xAxis": "product", "yAxis": "revenue", "sort": "desc", "limit": 10}, "region_breakdown": {"type": "chart", "chartType": "pie", "dimension": "region", "metric": "revenue"}}'::jsonb,
    '["revenue", "units_sold", "date", "product", "region"]'::jsonb,
    true,
    null
  ),
  (
    'Marketing Funnel',
    'Visualise impressions, clicks, conversions, and cost efficiency.',
    'marketing',
    '{"rows": [{"height": "1fr", "widgets": ["impressions_kpi", "clicks_kpi", "conversions_kpi", "cpa_kpi"]}, {"height": "2fr", "widgets": ["funnel_chart"]}, {"height": "2fr", "widgets": ["channel_performance", "daily_spend"]}]}'::jsonb,
    '{"impressions_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "impressions"}, "clicks_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "clicks"}, "conversions_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "conversions"}, "cpa_kpi": {"type": "chart", "chartType": "kpi", "metric": "avg", "column": "cost_per_acquisition"}, "funnel_chart": {"type": "chart", "chartType": "funnel", "stages": ["impressions", "clicks", "conversions"]}, "channel_performance": {"type": "chart", "chartType": "bar", "xAxis": "channel", "yAxis": "conversions"}, "daily_spend": {"type": "chart", "chartType": "line", "xAxis": "date", "yAxis": "spend"}}'::jsonb,
    '["impressions", "clicks", "conversions", "spend", "channel", "date"]'::jsonb,
    true,
    null
  ),
  (
    'Financial Summary',
    'Monitor income, expenses, profit margins, and cash flow.',
    'finance',
    '{"rows": [{"height": "1fr", "widgets": ["income_kpi", "expenses_kpi", "profit_kpi"]}, {"height": "2fr", "widgets": ["income_vs_expenses"]}, {"height": "2fr", "widgets": ["category_breakdown", "monthly_cashflow"]}]}'::jsonb,
    '{"income_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "income"}, "expenses_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "expenses"}, "profit_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "profit"}, "income_vs_expenses": {"type": "chart", "chartType": "bar", "xAxis": "month", "series": ["income", "expenses"], "grouped": true}, "category_breakdown": {"type": "chart", "chartType": "pie", "dimension": "category", "metric": "expenses"}, "monthly_cashflow": {"type": "chart", "chartType": "line", "xAxis": "month", "yAxis": "cashflow"}}'::jsonb,
    '["income", "expenses", "profit", "month", "category"]'::jsonb,
    true,
    null
  ),
  (
    'Operations Dashboard',
    'Track throughput, cycle times, and operational bottlenecks.',
    'operations',
    '{"rows": [{"height": "1fr", "widgets": ["throughput_kpi", "avg_cycle_kpi", "error_rate_kpi"]}, {"height": "2fr", "widgets": ["throughput_trend"]}, {"height": "2fr", "widgets": ["bottleneck_bar", "status_breakdown"]}]}'::jsonb,
    '{"throughput_kpi": {"type": "chart", "chartType": "kpi", "metric": "sum", "column": "units_processed"}, "avg_cycle_kpi": {"type": "chart", "chartType": "kpi", "metric": "avg", "column": "cycle_time"}, "error_rate_kpi": {"type": "chart", "chartType": "kpi", "metric": "avg", "column": "error_rate"}, "throughput_trend": {"type": "chart", "chartType": "line", "xAxis": "date", "yAxis": "units_processed"}, "bottleneck_bar": {"type": "chart", "chartType": "bar", "xAxis": "stage", "yAxis": "avg_cycle_time", "sort": "desc"}, "status_breakdown": {"type": "chart", "chartType": "pie", "dimension": "status", "metric": "count"}}'::jsonb,
    '["units_processed", "cycle_time", "error_rate", "date", "stage", "status"]'::jsonb,
    true,
    null
  ),
  (
    'Customer Analytics',
    'Understand customer segments, retention, and lifetime value.',
    'customers',
    '{"rows": [{"height": "1fr", "widgets": ["total_customers_kpi", "avg_ltv_kpi", "churn_kpi"]}, {"height": "2fr", "widgets": ["retention_cohort"]}, {"height": "2fr", "widgets": ["segment_bar", "acquisition_trend"]}]}'::jsonb,
    '{"total_customers_kpi": {"type": "chart", "chartType": "kpi", "metric": "count", "column": "customer_id"}, "avg_ltv_kpi": {"type": "chart", "chartType": "kpi", "metric": "avg", "column": "lifetime_value"}, "churn_kpi": {"type": "chart", "chartType": "kpi", "metric": "avg", "column": "churn_rate"}, "retention_cohort": {"type": "chart", "chartType": "heatmap", "xAxis": "cohort_month", "yAxis": "months_since_signup", "metric": "retention_rate"}, "segment_bar": {"type": "chart", "chartType": "bar", "xAxis": "segment", "yAxis": "customer_count"}, "acquisition_trend": {"type": "chart", "chartType": "line", "xAxis": "date", "yAxis": "new_customers"}}'::jsonb,
    '["customer_id", "lifetime_value", "churn_rate", "segment", "date"]'::jsonb,
    true,
    null
  );
