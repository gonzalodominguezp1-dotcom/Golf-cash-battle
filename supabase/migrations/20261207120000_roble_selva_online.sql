-- El Viejo Roble (índice 17, aplicado el 2026-12-04 como viejo_roble_online) y
-- La Selva Esmeralda (índice 18, máximo 12 golpes) entran en las partidas online.
update public.app_config set value = value || '{"18":12}'::jsonb where key = 'course_max_strokes';
update public.app_config set value = '19' where key = 'course_count';
