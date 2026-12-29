"""Herramientas de la casa: tramos de pared con su sistema (u a lo largo, v = altura del mundo, w hacia dentro) y luz pintada."""
import math

import numpy as np

import comun as C

FUERA = 0.05        # la cara de la pared alta queda algo por fuera del eje del muro bajo


def lin(c):
    return C.color(c) if isinstance(c, int) else np.asarray(c, float)


class Sala:
    """Junta las mallas de una habitación y las velas que la alumbran."""

    def __init__(self, amb=0xffffff, k=0.75):
        self.luces, self.amb, self.alto, self.grupos, self.suelos = [], C.color(amb) * k, {}, {}, {}

    def luz(self, x, y, z, r=1.6, i=1.0, col=0xffb060):
        self.luces.append((np.array([x, y, z], float), r, C.color(col) * i))

    def hornea(self, m):
        """Multiplica el color de vértice por el ambiente y las luces cercanas."""
        for i, (p, n) in enumerate(zip(m.p, m.n)):
            f = np.broadcast_to(self.amb, p.shape).copy()
            for q, r, c in self.luces:
                d = q - p
                D = np.linalg.norm(d, axis=-1, keepdims=True) + 1e-6
                if D.min() > 4 * r:
                    continue
                lado = np.clip((d * n).sum(-1, keepdims=True) / D * .7 + .45, 0, 1)
                f += c * lado / (1 + (D / r) ** 2) ** 2
            m.c[i] = np.clip(m.c[i] * f, 0, 1)
        return m

    def alta(self, tipo):
        return self.alto.setdefault(tipo, C.malla(tipo))

    def suelo(self, nombre, tipo, g, col, paso=0.5, y=C.altura):
        if not g.is_empty:
            self.suelos.setdefault((nombre, tipo), C.Malla(1.9) if tipo == 'losa' else C.malla(tipo)).suelo(g, col, y, paso)


class Tramo:
    """Trozo recto de pared. Se recorre de a hacia b con la habitación a la derecha en el plano (norte arriba).

    Lo que queda por debajo de `corte` va a la pared que se transparenta (grupo k) y lo de encima, al techo."""

    def __init__(self, sala, k, a, b, corte, fuera=FUERA, h=2.0, solo_alto=False, seg=True):
        self.s, self.k, self.corte, self.solo = sala, k, corte, solo_alto
        a, b = np.array(a, float), np.array(b, float)
        self.L = float(np.linalg.norm(b - a))
        d = (b - a) / self.L
        self.d, self.n = np.array([d[0], 0, d[1]]), np.array([-d[1], 0, d[0]])
        self.o = np.array([a[0], 0, a[1]]) - self.n * fuera
        if not solo_alto:
            g = sala.grupos.setdefault(k, dict(m={}, a=None, b=None, h=h))
            if seg:
                g['a'], g['b'] = a if g['a'] is None else g['a'], b

    def P(self, u, v, w=0.0):
        return self.o + self.d * u + self.n * w + np.array([0, v, 0])

    def m(self, tipo, arriba):
        if arriba:
            return self.s.alta(tipo)
        return self.s.grupos[self.k]['m'].setdefault(tipo, C.malla(tipo))

    def _trozos(self, v0, v1):
        c = self.corte
        if v0 < c - 1e-4 and not self.solo:
            yield v0, min(v1, c), False
        if v1 > c + 1e-4:
            yield max(v0, c), v1, True

    def rect(self, tipo, u0, v0, u1, v1, w, col, paso=0.55):
        if tipo == 'luz':
            return self._cristal(u0, v0, u1, v1, w, col)
        if u0 == 0 and u1 == self.L:                     # solapa en las esquinas
            u0, u1 = -.06, self.L + .06
        for a, b, up in self._trozos(v0, v1):
            m = self.m(tipo, up)
            nu, nv = max(1, math.ceil((u1 - u0) / paso)), max(1, math.ceil((b - a) / paso))
            U, V = np.linspace(u0, u1, nu + 1), np.linspace(a, b, nv + 1)
            for i in range(nu):
                for j in range(nv):
                    m.cara([self.P(U[i], V[j], w), self.P(U[i + 1], V[j], w), self.P(U[i + 1], V[j + 1], w), self.P(U[i], V[j + 1], w)], col)

    def caja(self, tipo, u0, v0, w0, u1, v1, w1, col, sin=''):
        """Caja pegada a la pared, sin cara trasera. sin: a, b, i(zquierda), d(erecha)."""
        if u0 == 0 and u1 == self.L:
            u0, u1 = -.06, self.L + .06
        P = self.P
        for a, b, up in self._trozos(v0, v1):
            m = self.m(tipo, up)
            nu = max(1, math.ceil((u1 - u0) / 1.0))
            U = np.linspace(u0, u1, nu + 1)
            for x0, x1 in zip(U, U[1:]):
                m.cara([P(x0, a, w1), P(x1, a, w1), P(x1, b, w1), P(x0, b, w1)], col)
                if 'a' not in sin:
                    m.cara([P(x0, b, w1), P(x1, b, w1), P(x1, b, w0), P(x0, b, w0)], col)
                if 'b' not in sin:
                    m.cara([P(x0, a, w0), P(x1, a, w0), P(x1, a, w1), P(x0, a, w1)], col)
            if 'd' not in sin:
                m.cara([P(u1, a, w1), P(u1, a, w0), P(u1, b, w0), P(u1, b, w1)], col)
            if 'i' not in sin:
                m.cara([P(u0, a, w0), P(u0, a, w1), P(u0, b, w1), P(u0, b, w0)], col)

    def _cristal(self, u0, v0, u1, v1, w, col, n=4):
        """Cristal encendido: claro en el centro y más tostado (o más azul) hacia el marco."""
        c = lin(col)
        borde = c * (np.array([.72, .42, .22]) if c[0] > c[2] else np.array([.3, .45, .75]))
        def tono(u, v):
            q = min(1, (((2 * u - u0 - u1) / (u1 - u0)) ** 2 + ((2 * v - v0 - v1) / (v1 - v0)) ** 2) / 1.6)
            return c * (1 - q) + borde * q
        for a, b, up in self._trozos(v0, v1):
            U, V = np.linspace(u0, u1, n + 1), np.linspace(a, b, n + 1)
            for x0, x1 in zip(U, U[1:]):
                for y0, y1 in zip(V, V[1:]):
                    q = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
                    for t in ((0, 1, 2), (0, 2, 3)):
                        self.m('luz', up).tri([[self.P(*q[i], w) for i in t]], np.array([[tono(*q[i]) for i in t]]))

    def poli(self, tipo, pts, w, col, canto=0.0):
        """Polígono plano [(u, v)] antihorario; canto > 0 le da grosor hacia la pared."""
        up = self.solo or np.mean([p[1] for p in pts]) > self.corte
        m = self.m(tipo, up)
        m.cara([self.P(u, v, w) for u, v in pts], col)
        if canto:
            for a, b in zip(pts, [*pts[1:], pts[0]]):
                m.cara([self.P(*a, w - canto), self.P(*b, w - canto), self.P(*b, w), self.P(*a, w)], col)

    def disco(self, tipo, u, v, ru, rv, w, col, lados=10, canto=0.0, fase=0.0):
        self.poli(tipo, [(u + ru * math.cos(t + fase), v + rv * math.sin(t + fase)) for t in np.arange(lados) * math.tau / lados], w, col, canto)

    # ---------- cosas que se cuelgan ----------
    def vela(self, u, v, w=0.1, fuego=True, i=1.1, r=1.5):
        """Aplique: placa, brazo y vela."""
        oro = 0xd8a850
        self.disco('liso', u, v, .055, .1, .025, oro, 8, .02)
        self.caja('liso', u - .012, v - .02, .02, u + .012, v + .005, w, oro)
        self.caja('liso', u - .045, v, w - .045, u + .045, v + .02, w + .045, oro)
        self.caja('liso', u - .022, v + .02, w - .022, u + .022, v + .14, w + .022, 0xfff0d0)
        p = self.P(u, v + .19, w)
        if fuego:
            C.fuego(*p, .13)
        q = self.P(u, v + .2, w + .12)
        self.s.luz(*q, r, i)

    def cuadro(self, u, v, an, al, giro, rnd, sala=0):
        """Retrato torcido con marco dorado y ojos que brillan."""
        c, s = math.cos(giro), math.sin(giro)
        R = lambda pts: [(u + x * c - y * s, v + x * s + y * c) for x, y in pts]
        q = lambda a, b: R([(-a, -b), (a, -b), (a, b), (-a, b)])
        E = lambda x, y, a, b, k=9: R([(x + a * math.cos(t), y + b * math.sin(t)) for t in np.arange(k) * math.tau / k])
        self.poli('liso', q(an / 2 + .07, al / 2 + .07), .05, rnd.choice([0xe0b050, 0xb98540, 0xc8a070]), .05)
        self.poli('liso', q(an / 2 + .015, al / 2 + .015), .056, 0x6a4520)
        fondo = rnd.choice([0x587a68, 0x6a5a88, 0x88604a, 0x4a6a88])
        self.poli('liso', q(an / 2, al / 2), .062, fondo)
        piel, ropa = rnd.choice([0xe8dcc0, 0xc0d8b8, 0xd8c8e0]), rnd.choice([0x4a2838, 0x283048, 0x5a2020, 0x2a3a2a])
        a, b = an / 2, al / 2
        self.poli('liso', R([(-a * .85, -b), (a * .85, -b), (a * .55, -b * .25), (0, -b * .1), (-a * .55, -b * .25)]), .068, ropa)
        self.poli('liso', E(0, b * .3, a * .5, b * .52), .071, rnd.choice([0x302028, 0xd8d8d8, 0x7a3820]))
        self.poli('liso', E(0, b * .2, a * .38, b * .42), .076, piel)
        for l in (-1, 1):
            self.poli('liso', E(l * a * .16, b * .25, a * .11, b * .1, 6), .081, 0x18101a)
            self.poli('liso', E(l * a * .16, b * .25, a * .045, b * .045, 4), .085, 0xfff060)
        self.poli('liso', R([(-a * .14, -b * .02), (a * .14, -b * .02), (a * .18, b * .03), (-a * .18, b * .03)]), .081, 0x5a2028)

    def ventana(self, u, an, v0, v1, cristal=0xa8c8ff, marco=0xd8c8b0, w=0.0, punta=True, luz=None, cortina=None):
        """Ventana ojival encendida, con cruceta. luz: tipo de malla del cristal ('luz')."""
        a = an / 2
        self.rect('luz', u - a, v0, u + a, v1, w + .02, cristal, 1.2)
        g = .07
        for l in (-1, 1):
            self.caja('liso', u + l * (a + g / 2) - g / 2, v0 - .05, w, u + l * (a + g / 2) + g / 2, v1, w + .09, marco)
        self.caja('liso', u - .02, v0, w, u + .02, v1, w + .05, marco)
        for t in np.arange(v0 + .5, v1 - .1, .5):
            self.caja('liso', u - a, t - .018, w, u + a, t + .018, w + .045, marco)
        self.caja('liso', u - a - .16, v0 - .1, w, u + a + .16, v0, w + .15, marco)
        if punta:
            arco = [(u + a, v1), (u + a * .82, v1 + a * .75), (u, v1 + a * 1.45), (u - a * .82, v1 + a * .75), (u - a, v1)]
            self.poli('luz', arco, w + .02, lin(cristal) * (np.array([.78, .55, .4]) if lin(cristal)[0] > lin(cristal)[2] else np.array([.45, .6, .85])))
            for (x0, y0), (x1, y1) in zip(arco, arco[1:]):
                n = np.array([y1 - y0, x0 - x1]); n = n / np.linalg.norm(n) * .09
                self.poli('liso', [(x0, y0), (x0 + n[0], y0 + n[1]), (x1 + n[0], y1 + n[1]), (x1, y1)], w + .09, marco, .09)
            self.caja('liso', u - .02, v1, w, u + .02, v1 + a * 1.4, w + .05, marco)
        else:
            self.caja('liso', u - a - .14, v1, w, u + a + .14, v1 + .1, w + .13, marco)
        if cortina:
            for l in (-1, 1):
                for i in range(3):
                    x = u + l * (a + .02 - i * .07)
                    self.caja('liso', x - .035, v0 - .25, w + .09, x + .035, v1 + .1, w + .125 + .02 * (i % 2), lin(cortina) * (1 - .18 * (i % 2)))
            self.caja('liso', u - a - .22, v1 + .08, w + .08, u + a + .22, v1 + .13, w + .15, 0xd8a850)

    def calavera(self, u, v, w, e=.1):
        h = 0xf0e8d0
        self.disco('liso', u, v + e * .2, e, e * .95, w + e * .5, h, 9, e * .7)
        self.caja('liso', u - e * .5, v - e * 1.05, w, u + e * .5, v - e * .4, w + e * .5, h)
        for l in (-1, 1):
            self.disco('liso', u + l * e * .42, v + e * .12, e * .27, e * .3, w + e * .5 + .008, 0x140c14, 6)
        self.disco('liso', u, v - e * .28, e * .12, e * .16, w + e * .5 + .008, 0x140c14, 3, fase=math.pi / 2)

    def telarana(self, u, v, r, l=1):
        """Telaraña de esquina: radios y tres anillos. l: hacia dónde se abre a lo largo de la pared."""
        A = [-(i / 4) * math.pi / 2 for i in range(5)]
        Q = lambda t, q: (u + l * q * math.cos(t), v + q * math.sin(t))
        def hilo(p, q, g=.008):
            d = np.array(q) - p; n = np.array([-d[1], d[0]]) / np.linalg.norm(d) * g
            f = [tuple(p + n), tuple(p - n), tuple(q - n), tuple(q + n)]
            self.poli('liso', f, .03, 0xd8dce8)
        for t in A:
            hilo(np.array([u, v]), Q(t, r))
        for k in (.35, .62, .9):
            for a, b in zip(A, A[1:]):
                hilo(np.array(Q(a, r * k)), Q(b, r * k), .006)

    def estanteria(self, v0, v1, rnd, u0=0.0, u1=None, fondo=.26, alto=.4, tono=0xa8703c):
        """Librería empotrada: montantes, baldas y libros de colores."""
        u1 = self.L if u1 is None else u1
        self.rect('liso', u0, v0, u1, v1, -fondo, 0x583420, 1.1)
        n = max(1, round((u1 - u0) / 1.25))
        U = np.linspace(u0, u1, n + 1)
        for x in U:
            self.caja('liso', x - .05, v0, -fondo, x + .05, v1, .03, tono, 'ab')
        baldas = np.arange(v0, v1 + .01, alto)
        for y in baldas:
            self.caja('liso', u0 + .03, y - .02, -fondo, u1 - .03, y + .02, .015, lin(tono) * 1.15, 'id')
        paleta = [0xd84038, 0x3878c8, 0x38a058, 0xe8b838, 0x9048b0, 0xe07828, 0x30a8a0, 0xc83878, 0xe8dcb8, 0x506078]
        for x0, x1 in zip(U, U[1:]):
            for y in baldas[:-1]:
                x = x0 + .07
                if rnd.random() < .12 and x1 - x0 > .8 and y < self.corte - alto and y > v0 + .1:
                    self.calavera((x0 + x1) / 2, y + .15, -.14, .11)
                    fin = [(x0 + .07, (x0 + x1) / 2 - .2), ((x0 + x1) / 2 + .2, x1 - .07)]
                else:
                    fin = [(x0 + .07, x1 - .07 - (rnd.random() * .3 if rnd.random() < .4 else 0))]
                for x, tope in fin:
                    base = rnd.choice(paleta)
                    while x < tope - .05:
                        g = rnd.uniform(.055, .115); h = alto * rnd.uniform(.58, .88); w = -rnd.uniform(.02, .08)
                        if rnd.random() < .5:
                            base = rnd.choice(paleta)
                        if x + g > tope:
                            break
                        c = lin(base) * rnd.uniform(.75, 1.1)
                        self.caja('liso', x, y + .02, w - .12, x + g - .008, y + .02 + h, w, c, 'b')
                        if rnd.random() < .45:
                            self.rect('liso', x + .008, y + .02 + h * .72, x + g - .016, y + .02 + h * .8, w + .006, 0xf0c860, 9)
                        x += g

    def zocalo(self, v0, v1, col, paso=.62, u0=0.0, u1=None):
        """Friso de madera con cuarterones."""
        u1 = self.L if u1 is None else u1
        self.caja('liso', u0, v0, 0, u1, v1, .03, col, 'ab')                # con cantos: en las esquinas salientes se ven
        self.caja('liso', u0, v1, 0, u1, v1 + .06, .09, lin(col) * 1.35)
        n = max(1, round((u1 - u0) / paso))
        for i in range(n):
            a, b = u0 + (u1 - u0) * i / n + .07, u0 + (u1 - u0) * (i + 1) / n - .07
            lo = v0 + .4                       # por debajo lo tapa el muro bajo
            self.caja('liso', a, lo, .03, b, v1 - .07, .06, lin(col) * 1.2)
            self.rect('liso', a + .05, lo + .05, b - .05, v1 - .12, .066, lin(col) * .8, 2)

    def canto(self, col, ancho=.22):
        """Remate de la parte baja: es lo que dibuja el muro en la vista aérea."""
        m = self.m('liso', False)
        for x0, x1 in zip(*(lambda U: (U, U[1:]))(np.linspace(-.02, self.L + .02, max(2, int(self.L / 2) + 1)))):
            m.cara([self.P(x0, self.corte, 0), self.P(x1, self.corte, 0), self.P(x1, self.corte, -ancho), self.P(x0, self.corte, -ancho)], col)

    def tablas(self, v0, v1, col, u0=0.0, u1=None, alto=.25, ancho=None):
        """Tablazón de fachada con solape; ancho(v) -> (u0, u1) para hastiales."""
        u1 = self.L if u1 is None else u1
        v, i = v0, 0
        cortes = sorted({*np.arange(v0, v1, alto).round(4), round(v1, 4), *([self.corte] if v0 < self.corte < v1 else [])})
        for a, b in zip(cortes, cortes[1:]):
            if b - a < .01:
                continue
            m = self.m('liso', self.solo or a >= self.corte - 1e-3)
            (l0, r0), (l1, r1) = (ancho(a), ancho(b)) if ancho else ((u0, u1), (u0, u1))
            n = max(1, math.ceil((r0 - l0) / .7))
            c = lin(col) * (1 + .1 * math.sin(i * 2.4)); i += 1
            for k in range(n):
                f = lambda l, r, t: l + (r - l) * t / n
                P = self.P
                m.cara([P(f(l0, r0, k), a, .05), P(f(l0, r0, k + 1), a, .05), P(f(l1, r1, k + 1), b, .008), P(f(l1, r1, k), b, .008)], c)
                m.cara([P(f(l0, r0, k), a, 0), P(f(l0, r0, k + 1), a, 0), P(f(l0, r0, k + 1), a, .05), P(f(l0, r0, k), a, .05)], c * .4)


SEPARA = {22: .55, 23: .55, 30: 0, 31: 0, 32: 0, 33: 0, 34: 0}


def cierra(salas):
    """Pinta la luz y crea los nodos: paredes por tramo, techos y suelos juntos por material."""
    altos, suelos, extra = {}, {}, 0
    for s in salas:
        for k, g in s.grupos.items():
            # el segmento se alarga y se aparta hacia fuera: así cubre también los chaflanes que cierran el tramo
            d = (g['b'] - g['a']) / np.linalg.norm(g['b'] - g['a'])
            fuera = np.array([d[1], -d[0]]) * SEPARA.get(k, .1)
            a, b = g['a'] - d * .9 + fuera, g['b'] + d * .9 + fuera
            for i, (tipo, m) in enumerate(g['m'].items()):
                if not m.p:
                    continue
                if tipo != 'luz':
                    s.hornea(m)
                C.pared(k if i == 0 else 40 + extra, m, tipo, a, b, g['h'] + .4)
                extra += i > 0
        for t, m in s.alto.items():
            if t != 'luz':
                s.hornea(m)
            altos.setdefault(t, C.malla(t)).mete(m)
        for (n, t), m in s.suelos.items():
            suelos.setdefault(t, C.malla(t)).mete(m if t == 'parque' else s.hornea(m))
    for t, m in altos.items():
        C.nodo(f'nocast_ceil_{t}', m, t)
    for t, m in suelos.items():
        C.nodo(f'nocast_suelo_{t}', m, t)
