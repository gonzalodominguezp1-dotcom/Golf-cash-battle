-- Los seis hoyos que solo salían en Mapas entran en las partidas de mesa: La Galaxia Arcoíris (23), El Gran Cañón (24),
-- El Umbral Rúnico (25), El Estanque de las Luciérnagas (26), Salón Arcade (27) y La Mansión Encantada (28).
-- 29 posiciones en el sorteo (las retiradas siguen en retired_courses, que no cambia).
-- Va después de desplegar la web y submit-hole: si no, el servidor sortearía hoyos que no sabe repetir.
update public.app_config set value = value || '{"23":20,"24":22,"25":20,"26":6,"27":10,"28":25}'::jsonb where key = 'course_max_strokes';
update public.app_config set value = '29'::jsonb where key = 'course_count';
