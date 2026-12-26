"""Color del Salón Arcade: el tono del motor (ACES de three.js) y su inversa, para pintar pensando en lo que se verá.

Lo usan texturas.py (color de lo que brilla) y ver_arcade.py (revelado de los renders). Solo numpy.
"""
import numpy as np

EXPOSICION = 1.05          # toneMappingExposure de GolfGame.js
GAN = 4.0                  # lo que brilla se guarda dividido por esto (ciudadArcade.js lo multiplica)
_E = np.array([[0.59719, 0.35458, 0.04823], [0.07600, 0.90834, 0.01566], [0.02840, 0.13383, 0.83777]])
_S = np.array([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]])


def a_lineal(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((np.maximum(c, 0) + 0.055) / 1.055) ** 2.4)


def a_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def aces(c):
    """Lineal de la escena -> sRGB de pantalla, como ACESFilmicToneMapping."""
    v = np.asarray(c, float) * EXPOSICION / 0.6 @ _E.T
    v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)
    return a_srgb(np.clip(v @ _S.T, 0, 1))


def _inversa(y):
    y = np.clip(y @ np.linalg.inv(_S).T, 0, 0.965)
    a, b, c = 1 - 0.983729 * y, 0.0245786 - 0.4329510 * y, -0.000090537 - 0.238081 * y
    v = (-b + np.sqrt(np.maximum(b * b - 4 * a * c, 0))) / (2 * a)
    return v @ np.linalg.inv(_E).T * 0.6 / EXPOSICION


def des_aces(s):
    """sRGB que se quiere ver -> lineal de la escena (0..GAN). Lo que ACES no alcanza con ese tono se oscurece, no se lava."""
    y = a_lineal(s)
    out, mal = _inversa(y), None
    for k in (0.92, 0.85, 0.78, 0.7, 0.62, 0.55):
        mal = (out.min(-1) < -0.03) | (out.max(-1) > GAN)
        if not np.any(mal):
            break
        out = np.where(np.asarray(mal)[..., None], _inversa(y * k), out)
    return np.clip(out, 0, GAN)


def luz(s):
    """sRGB que se quiere ver -> sRGB que se guarda en la textura para lo que brilla."""
    return a_srgb(des_aces(s) / GAN)


def hexa(c):
    return np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255]) / 255


# bruma de la ciudad: por distancia al centro del campo (r0..r1, hasta `tope`), y otra pegada al suelo (`alto` m de caída,
# de b0 a b1 según la distancia); el color pasa del bajo al del horizonte entre c0 y c1. Igual en ciudadArcade.js.
# `oro`: cuánta bruma recibe el río (menos, para que siga brillando)
BRUMA = dict(suelo=-16.0, r0=26.0, r1=135.0, tope=0.84, alto=4.5, bajo0=0.42, bajo1=0.42, b0=12.0, b1=80.0, c0=26.0, c1=115.0, oro=0.3)
