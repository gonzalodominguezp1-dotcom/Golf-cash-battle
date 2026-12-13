-- El Gran Estadio (hoyo 20) entra en las partidas de mesa: 21 hoyos en el sorteo.
update public.app_config set value = value || '{"20":30}'::jsonb where key = 'course_max_strokes';
update public.app_config set value = '21'::jsonb where key = 'course_count';
