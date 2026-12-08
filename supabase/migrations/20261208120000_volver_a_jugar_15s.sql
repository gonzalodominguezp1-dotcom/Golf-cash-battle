-- «Volver a jugar» en sala: el plazo de la votación pasa de 10 s a 15 s.
-- El cliente muestra los segundos que devuelve party_replay_status (duration/remaining), no una constante.
update public.app_config set value = '15' where key = 'party_replay_seconds';
