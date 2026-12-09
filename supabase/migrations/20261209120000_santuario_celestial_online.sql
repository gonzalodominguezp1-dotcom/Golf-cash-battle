-- El Santuario Celestial (hoyo 19) entra en las partidas de mesa: 20 hoyos en el sorteo.
update public.app_config set value = value || '{"19":20}'::jsonb where key = 'course_max_strokes';
update public.app_config set value = '20'::jsonb where key = 'course_count';
