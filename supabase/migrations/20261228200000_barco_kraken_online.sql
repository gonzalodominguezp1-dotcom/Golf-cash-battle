-- El Barco del Kraken (29), que solo salía en Mapas, entra en las partidas de mesa con un máximo de 24 golpes.
-- 30 posiciones en el sorteo (las retiradas siguen en retired_courses, que no cambia).
-- Va después de publicar la web y submit-hole: así nadie recibe el hoyo con una web anterior.
update public.app_config set value = value || '{"29":24}'::jsonb where key = 'course_max_strokes';
update public.app_config set value = '30'::jsonb where key = 'course_count';
