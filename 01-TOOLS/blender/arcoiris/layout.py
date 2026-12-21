from shapely.geometry import LineString, Point, box, Polygon
from shapely.ops import unary_union
from shapely import set_precision
HW=1.5
pts=[(0,23),(0,12),(9,12),(9,4),(-9,4),(-9,-9),(8,-9),(8,-16)]
track=LineString(pts).buffer(HW,quad_segs=4,join_style='round',cap_style='round')
bridge=box(-11.6,-5.8,-6.4,0.6).buffer(-0.4,join_style='mitre').buffer(0.4,quad_segs=2)
plat=Point(5,-19.4).buffer(3.2,quad_segs=6)
u=unary_union([track,bridge,plat])
u=u.buffer(1.0,quad_segs=3,join_style='round').buffer(-1.0,quad_segs=3,join_style='round')
u=u.simplify(0.04)
u=set_precision(u,0.01)
ext=list(u.exterior.coords)[:-1]
if Polygon(ext).exterior.is_ccw: pass
print(len(ext), u.bounds, u.area)
print('['+', '.join(f'[{x:g}, {z:g}]' for x,z in ext)+']')
