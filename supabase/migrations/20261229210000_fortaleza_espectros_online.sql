-- La Fortaleza de los Espectros (30), que solo salía en Mapas, entra en las partidas de mesa con un máximo de 26 golpes.
-- Se sortean 16 mapas. course_count cuenta posiciones: 31, con las 15 retiradas (retired_courses, que no cambia).
-- Va después de publicar la web y submit-hole: así nadie recibe el hoyo con una web anterior.
update public.app_config set value = value || '{"30":26}'::jsonb where key = 'course_max_strokes';
update public.app_config set value = '31'::jsonb where key = 'course_count';
