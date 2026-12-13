-- Traída de producción el 2026-12-08 (supabase_migrations.schema_migrations): se aplicó en remoto sin estar en el repo.
update app_config set value = '18'::jsonb where key = 'course_count';
