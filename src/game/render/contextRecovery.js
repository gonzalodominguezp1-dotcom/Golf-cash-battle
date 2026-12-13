// Recuperación tras perder el contexto WebGL (minimizar, móvil en segundo plano, cambio de app).
// Three recrea solo los recursos que tienen datos en CPU (texturas de canvas/DataTexture, geometrías,
// programas), pero el contenido de los render targets se pierde. El reflejo PMREM de la escena es uno:
// si scene.environment sigue apuntando al viejo, los materiales PBR (césped, pista) se ven rotos.

/**
 * Cambia el reflejo muerto por uno nuevo en la escena que lo usaba. Devuelve el reflejo vigente:
 * el nuevo, o null si no se puede reponer ahora (se regenera en el hoyo siguiente).
 * `make()` dibuja el reflejo en la GPU ya recuperada.
 */
export function recoverEnvironment({ scene, envMap, make }) {
  if (!envMap) return null;
  const used = !!scene && scene.environment === envMap;
  try { envMap.dispose?.(); } catch { /* ya perdido */ }
  if (!used) return null;
  const fresh = make();
  scene.environment = fresh;
  return fresh;
}
