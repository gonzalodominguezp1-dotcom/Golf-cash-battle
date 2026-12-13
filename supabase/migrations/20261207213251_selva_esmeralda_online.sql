-- Traída de producción el 2026-12-08 (supabase_migrations.schema_migrations): se aplicó en remoto sin estar en el repo.
update public.app_config set value = value || '{"18":12}'::jsonb where key = 'course_max_strokes';
update public.app_config set value = '19'::jsonb where key = 'course_count';
