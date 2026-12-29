-- Islas en las Nubes (hoyo 23) entra en las partidas de mesa: 23 hoyos en el sorteo, 20 golpes como máximo.
update public.app_config set value = value || '{"22":20}'::jsonb where key = 'course_max_strokes';
update public.app_config set value = '23'::jsonb where key = 'course_count';
