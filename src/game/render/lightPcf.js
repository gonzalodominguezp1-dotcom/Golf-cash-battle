import { ShaderChunk } from 'three';

// Sombras PCF más ligeras para el modo carrera (calidad Media: PCFShadowMap).
//
// El PCF de three (r169) lee el mapa de sombras 17 veces por píxel (sin filtrado por hardware: cada lectura es un
// texel y una comparación). En el circuito casi toda la pantalla recibe sombra (césped y asfalto del glb), así que
// en un Android de gama media esas 17 lecturas eran el mayor coste del sombreador. Con 5 lecturas (centro con peso
// doble y las 4 esquinas a 1 texel) el borde sale igual a la vista (medido con capturas: dentro del ruido de las
// ramas que se mecen) y el sombreador del suelo cuesta bastante menos. Solo cambia el PCF normal: el suave (Alto)
// y el resto de tipos se quedan como están. Si three cambia el trozo y no se reconoce, no se toca nada.

const PCF17 = /shadow = \(\s*texture2DCompare\( shadowMap, shadowCoord\.xy \+ vec2\( dx0, dy0 \)[\s\S]*?\* \( 1\.0 \/ 17\.0 \);/;
const PCF5 = `shadow = (
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy0 ), shadowCoord.z ) +
				2.0 * texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy1 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy1 ), shadowCoord.z )
			) * ( 1.0 / 6.0 );`;

let chunk;
/** El trozo de sombras con el PCF de 5 lecturas, o null si no se reconoce el de three. */
export function lightPcfChunk(source = ShaderChunk.shadowmap_pars_fragment) {
  if (source !== ShaderChunk.shadowmap_pars_fragment) return PCF17.test(source) ? source.replace(PCF17, PCF5) : null;
  if (chunk === undefined) chunk = PCF17.test(source) ? source.replace(PCF17, PCF5) : null;
  return chunk;
}

/**
 * Pasa el material al PCF de 5 lecturas (una vez; se puede llamar de nuevo sin efecto). Respeta un onBeforeCompile
 * que ya tuviera. Devuelve true si lo ha cambiado.
 */
export function useLightPcf(material) {
  if (!material || material.userData.lightPcf) return false;
  const text = lightPcfChunk();
  if (!text) return false;
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    prev?.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', text);
  };
  material.customProgramCacheKey = function () {
    return `${prevKey.call(this)}|pcf5`;
  };
  material.userData.lightPcf = true;
  material.needsUpdate = true;
  return true;
}
