"""Pluma: dibuja las líneas centrales de El Valle de los Molinos Perdidos con rectas y arcos.

Cada punto lleva (x, z, h, peralte, medio ancho, s). La altura, el peralte y el ancho se fijan al final de cada
tramo y van de un tramo al siguiente sin escalones; después `suave` los alisa a lo largo de la línea para que la
pendiente no cambie de golpe (ni la bola ni la malla notan las juntas).

Coordenadas del juego: (x, z), con -z hacia delante. Ángulos: 0 = +x, 90 = -z.
"""
import math

STEP = 0.5


class Pluma:
    def __init__(self, x, z, ang, h, w, bank=0.0, grip=1.0):
        self.grip = grip  # agarre del suelo de la línea (1 césped; menos, tobogán de piedra pulida)
        self.x, self.z, self.a, self.s = x, z, ang, 0.0
        self.h, self.w, self.b = h, w, bank
        self.pts = [[x, z, h, bank, w, 0.0]]
        self.marcas = {}

    def marca(self, n):
        self.marcas[n] = (self.s, self.x, self.z, self.a, self.h)
        return self

    def _end(self, h, w, bank):
        return (self.h if h is None else h, self.w if w is None else w, self.b if bank is None else bank)

    def recta(self, l, h=None, w=None, bank=None):
        h1, w1, b1 = self._end(h, w, bank)
        n = max(1, round(l / STEP))
        a = math.radians(self.a)
        x0, z0, s0, h0, w0, bb0 = self.x, self.z, self.s, self.h, self.w, self.b
        for i in range(1, n + 1):
            f = i / n
            d = l * f
            self.pts.append([x0 + math.cos(a) * d, z0 - math.sin(a) * d, h0 + (h1 - h0) * f, bb0 + (b1 - bb0) * f, w0 + (w1 - w0) * f, s0 + d])
        self.x, self.z, self.s = self.pts[-1][0], self.pts[-1][1], self.pts[-1][5]
        self.h, self.w, self.b = h1, w1, b1
        return self

    def arco(self, r, giro, h=None, w=None, bank=None):
        """giro en grados: positivo a la izquierda."""
        h1, w1, b1 = self._end(h, w, bank)
        sg = 1 if giro > 0 else -1
        a0 = math.radians(self.a)
        # centro a la izquierda (giro > 0) o a la derecha del sentido de marcha
        cx, cz = self.x - math.sin(a0) * r * sg, self.z - math.cos(a0) * r * sg
        l = math.radians(abs(giro)) * r
        n = max(2, round(l / STEP))
        s0, h0, w0, bb0 = self.s, self.h, self.w, self.b
        for i in range(1, n + 1):
            f = i / n
            a = a0 + math.radians(giro) * f
            self.pts.append([cx + math.sin(a) * r * sg, cz + math.cos(a) * r * sg, h0 + (h1 - h0) * f, bb0 + (b1 - bb0) * f, w0 + (w1 - w0) * f, s0 + l * f])
        self.x, self.z, self.s = self.pts[-1][0], self.pts[-1][1], self.pts[-1][5]
        self.a += giro
        self.h, self.w, self.b = h1, w1, b1
        return self

    def hacia(self, x, z, h=None, w=None, bank=None):
        """Recta hasta (x, z): cambia el rumbo (solo para empalmes cortos)."""
        dx, dz = x - self.x, z - self.z
        self.a = math.degrees(math.atan2(-dz, dx))
        return self.recta(math.hypot(dx, dz), h, w, bank)

    def suave(self, ventana=2.0, fijos=()):
        """Alisa h, peralte y ancho a lo largo de s (media móvil triangular). `fijos`: tramos [s0, s1] sin tocar."""
        src = [p[:] for p in self.pts]
        for i, p in enumerate(self.pts):
            if any(a <= p[5] <= b for a, b in fijos):
                continue
            acc = [0.0, 0.0, 0.0]
            wsum = 0.0
            for q in src:
                d = abs(q[5] - p[5])
                if d >= ventana:
                    continue
                k = 1 - d / ventana
                acc[0] += q[2] * k
                acc[1] += q[3] * k
                acc[2] += q[4] * k
                wsum += k
            p[2], p[3], p[4] = acc[0] / wsum, acc[1] / wsum, acc[2] / wsum
        return self

    def puntos(self):
        """[x, z, h, peralte, w] redondeados (cm, mm, milésimas, cm)."""
        out = []
        for x, z, h, b, w, _ in self.pts:
            q = [round(x, 2), round(z, 2), round(h, 3), round(b, 3), round(w, 2)]
            if not out or (q[0], q[1]) != (out[-1][0], out[-1][1]):
                out.append(q)
        return out
