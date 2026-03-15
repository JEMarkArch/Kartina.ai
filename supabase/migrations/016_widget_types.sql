-- Add title and image widget types
do $$
begin
  alter table widgets drop constraint if exists widgets_widget_type_check;
  alter table widgets add constraint widgets_widget_type_check
    check (widget_type in ('chart', 'text', 'filter', 'title', 'image'));
exception when others then null;
end;
$$;
