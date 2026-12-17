-- La Estación Orbital (hoyo 22) entra en las partidas de mesa: 22 hoyos en el sorteo.
update public.app_config set value = value || '{"21":22}'::jsonb where key = 'course_max_strokes';
update public.app_config set value = '22'::jsonb where key = 'course_count';
