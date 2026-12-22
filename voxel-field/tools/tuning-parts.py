"""Builds walk/city/tuning/parts.glb: rims, tyres, spoilers, bumpers, scoop, exhaust tips.

    pip install bpy                                                       (Blender as a Python module, 5.x)
    python3 -I voxel-field/tools/tuning-parts.py DONORS voxel-field/walk/city/tuning/parts.glb
    node voxel-field/tools/meshopt-compress.mjs voxel-field/walk/city/tuning/parts.glb   (lossless, a quarter smaller)

DONORS is a folder with the open models listed in walk/city/tuning/CREDITS.txt:
shc.glb goblin.glb azura.glb thunderbolt.glb kiri.glb (Draco removed first with
glTF-Transform), CarConcept.glb, bimmer_gt2_wheel.glb. Everything not taken from them is modelled below.

Every node of the GLB is one part and every material name is a finish that car-style.js looks up.
Coordinates of the parts (y up, metres unless noted):
  rim-N     outward +x, radius 1 = outer edge of the rim, x=0 = its outer face
  tyre-*    outward +x, radius 1 = tread, half width 1, bore .68
  air-2..5  x across, y above the deck, z backwards from the middle of the feet;  extras.foot = x of the feet
  air-1, nose-N, back-N  x = -1..1 along the edge of the car, y up, z outwards from the bodywork
  scoop     y above the hood, z forward;   tip  z outwards along the pipe
"""
import bpy, sys, math
import numpy as np
from mathutils import Vector
import bmesh
DONORS, OUT = sys.argv[1:3]
TAU = math.tau
parts = {}

# ---------- small mesh kit: a piece is (vertices Nx3, list of faces, finish) ----------
def lathe(profile, seg, finish, axis='x'):
    """Revolve [(radius, height)...] around the axis; the outside is on the left when the profile is walked."""
    n = len(profile); v = []; f = []
    for i in range(seg):
        a = TAU*i/seg
        for r, h in profile:
            v.append((h, r*math.cos(a), r*math.sin(a)) if axis == 'x' else (r*math.cos(a), r*math.sin(a), h))
    for i in range(seg):
        j = (i+1) % seg
        for k in range(n-1):
            q = [i*n+k, i*n+k+1, j*n+k+1, j*n+k]
            q = [x for x in q]
            if profile[k][0] < 1e-6: q = [i*n+k, i*n+k+1, j*n+k+1]
            elif profile[k+1][0] < 1e-6: q = [i*n+k, i*n+k+1, j*n+k]
            f.append(q)
    return np.array(v), f, finish
def loft(rings, finish, closed=True, caps=True):
    """Skin a list of equally long sections."""
    n = len(rings[0]); v = np.concatenate([np.asarray(r, float) for r in rings]); f = []
    for i in range(len(rings)-1):
        for k in range(n if closed else n-1):
            l = (k+1) % n
            f.append([i*n+k, i*n+l, (i+1)*n+l, (i+1)*n+k])
    if caps and closed:
        f.append(list(range(n))[::-1]); f.append([(len(rings)-1)*n+k for k in range(n)])
    return v, f, finish
def bevelled(piece, width, seg=2, angle=.5):
    """Round every sharp edge."""
    v, f, finish = piece
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in v]
    for q in f: bm.faces.new([vs[i] for i in q])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    e = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > angle]
    bmesh.ops.bevel(bm, geom=e, offset=width, segments=seg, profile=.6, affect='EDGES', clamp_overlap=True)
    return from_bm(bm, finish)
def from_bm(bm, finish):
    bm.verts.ensure_lookup_table(); bm.verts.index_update()
    v = np.array([p.co[:] for p in bm.verts]); f = [[p.index for p in q.verts] for q in bm.faces]
    bm.free(); return v, f, finish
def plate(outline, d, finish, bevel=.004, seg=2, plane='yz'):
    """A flat plate with rounded edges from a 2D outline."""
    mk = {'yz': lambda a, b, t: (t, a, b), 'xy': lambda a, b, t: (a, b, t), 'xz': lambda a, b, t: (a, t, b)}[plane]
    return bevelled(loft([[mk(a, b, t) for a, b in outline] for t in (-d/2, d/2)], finish), bevel, seg)
def box(w, h, d, finish, at=(0, 0, 0), bevel=.004, seg=1):
    v, f, m = plate([(-w/2, -h/2), (w/2, -h/2), (w/2, h/2), (-w/2, h/2)], d, finish, bevel, seg, 'xy')
    return v+np.array(at), f, m
def turn(piece, a, axis='x'):
    v, f, m = piece; c, s = math.cos(a), math.sin(a); v = np.array(v, float); x, y, z = v.T
    v = {'x': [x, y*c-z*s, y*s+z*c], 'y': [x*c+z*s, y, z*c-x*s], 'z': [x*c-y*s, x*s+y*c, z]}[axis]
    return np.stack(v, 1), f, m
def move(piece, x=0, y=0, z=0):
    if isinstance(piece, list): return [move(p, x, y, z) for p in piece]
    return piece[0]+np.array([x, y, z]), piece[1], piece[2]
def mirror(piece):
    v = np.array(piece[0], float); v[:, 0] *= -1
    return v, [q[::-1] for q in piece[1]], piece[2]
def rounded(pts, r, n=3):
    """Cut the corners of a 2D outline into arcs."""
    out = []; N = len(pts)
    for i in range(N):
        a, b, c = (Vector(pts[i-1]), Vector(pts[i]), Vector(pts[(i+1) % N]))
        u, w = (a-b), (c-b); k = min(r, u.length*.45, w.length*.45); u.normalize(); w.normalize()
        p, q = b+u*k, b+w*k
        for t in np.linspace(0, 1, n+1): out.append(tuple(p*(1-t)**2+b*2*t*(1-t)+q*t*t))
    return out

# ---------- donors ----------
def load(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=DONORS+'/'+name+'.glb')
    V = []; F = []; M = []; n = 0
    for o in bpy.context.scene.objects:
        if o.type != 'MESH': continue
        me = o.data; me.calc_loop_triangles(); w = np.array(o.matrix_world)
        v = np.array([p.co[:] for p in me.vertices])@w[:3, :3].T+w[:3, 3]
        V.append(np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1))
        F += [[i+n for i in t.vertices] for t in me.loop_triangles]
        M += [o.name+'/'+(me.materials[t.material_index].name if me.materials else '') for t in me.loop_triangles]
        n += len(v)
    return np.concatenate(V), np.array(F), np.array(M)
def components(V, F, tol=1e-4):
    _, inv = np.unique(np.round(V/tol).astype(np.int64), axis=0, return_inverse=True); f = inv.ravel()[F]
    p = np.arange(f.max()+1)
    while True:
        q = p.copy(); m = p[f].min(1)
        for i in range(3): np.minimum.at(q, f[:, i], m)
        q = q[q]
        if (q == p).all(): return p[f[:, 0]]
        p = q
def weld(V, F, finish, ratio=1, flat=.0):
    """Merge duplicate vertices and, if asked, simplify."""
    used, inv = np.unique(F, return_inverse=True); v = V[used]; f = inv.reshape(F.shape)
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in v]
    for q in f:
        try: bm.faces.new([vs[i] for i in q])
        except ValueError: pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
    if flat: bmesh.ops.dissolve_limit(bm, angle_limit=flat, verts=bm.verts, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    if ratio < 1:
        me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(o)
        d = o.modifiers.new('d', 'DECIMATE'); d.ratio = ratio; d.use_collapse_triangulate = True
        bm = bmesh.new(); bm.from_mesh(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh())
        bpy.data.objects.remove(o)
    return from_bm(bm, finish)

# ---------- rims ----------
def barrel(face=-.03, deep=1.12, seg=44, finish='rim', lip='rim'):
    """Rolled lip, stepped inner wall and the drop centre seen between the spokes."""
    a = lathe([(.925, -.075), (.94, -.035), (.948, -.008), (.962, .004), (.982, .004), (.996, -.006), (1.0, -.03), (.985, -.1)][::-1], seg, lip)
    b = lathe([(.925, -.075), (.9, -.11), (.89, -.2), (.865, -.27), (.86, -.55), (.88, -.66), (.885, -deep)][::-1], seg, 'wall')
    return [a, b]
def brake(x=-.46, seg=36):
    """Ventilated disc: friction ring, dark cooling slot, bell. It turns with the wheel, so one draw call is enough."""
    p = [lathe([(.34, x-.02), (.34, x+.01), (.36, x+.02), (.735, x+.02), (.745, x+.01), (.745, x-.05), (.36, x-.05)][::-1], seg, 'disc'),
         lathe([(0, x+.09), (.24, x+.09), (.3, x+.06), (.345, x+.0)][::-1], 20, 'dark')]
    for i in range(18):   # drilled rows
        a = TAU*i/18
        for r, da in ((.45, 0), (.55, .1), (.65, .2)):
            c = lathe([(0, 0), (.017, 0)][::-1], 6, 'dark'); p.append(turn(move(c, x+.0215, r), a+da))
    return p
def nuts(n, r, x, size=.036):
    p = []
    for i in range(n):
        a = TAU*(i+.5)/n
        nut = lathe([(size*1.45, -.012), (size*1.35, 0), (size, .004), (size*.95, .042), (size*.6, .056), (0, .058)][::-1], 6, 'nut')
        p.append(turn(move(nut, x, r), a))
    return p
def cap(x, r=.12):
    return [lathe([(r, x-.05), (r*.98, x-.006), (r*.86, x+.012), (r*.6, x+.02), (0, x+.024)][::-1], 24, 'cap')]
def spokes(name, mats, sel, ratio=1, rmax=.95, back=-.5, shift=0, finish='rim', flat=0, outer=None, drop=None, keep=None):
    V, F, M = load(name); k = np.array([sel in m for m in M]); T = V[F]
    ty = k & np.array(['tire' in m.lower() or 'tyre' in m.lower() for m in M])
    q = T[ty if ty.any() else k].reshape(-1, 3); c = (q.min(0)+q.max(0))/2
    k &= np.array([m.split('/')[1] in mats for m in M]); P = V-c
    r = np.hypot(P[:, 1], P[:, 2]); R = outer or r[F[k]].max()
    x1 = P[F[k]][:, :, 0][np.abs(r[F[k]]-R) < .02*R].max() if shift is None else shift
    P = P/R; P[:, 0] -= x1/R; r = r/R
    mr, mx = r[F].mean(1), P[F][:, :, 0].mean(1)
    k &= (mr < rmax) & (mx > back)
    if drop: k &= ~drop(P[F], mr, mx)
    used = P[F[k]]; print(name, 'spokes', k.sum(), 'x', used[..., 0].min().round(3), used[..., 0].max().round(3))
    return P, F[k], ratio, flat
def donor_rim(*a, **k):
    P, F, ratio, flat = spokes(*a, **k)
    return [weld(P, F, k.get('finish', 'rim'), ratio, flat)]
def stretch(piece, r0, r1, to):
    """Pull the ends of donor spokes out to the inner wall of our barrel."""
    v = np.array(piece[0]); r = np.hypot(v[:, 1], v[:, 2]); s = np.clip((r-r0)/(r1-r0), 0, 1)
    k = (r+s*(to-r1))/np.maximum(r, 1e-6); v[:, 1:] *= k[:, None]
    return v, piece[1], piece[2]

def rim4():
    """Off-road steel wheel: pressed dish with eight rounded windows and a bolted bead ring."""
    X = [(.24, -.115), (.33, -.12), (.42, -.155), (.50, -.185), (.60, -.18), (.72, -.20), (.82, -.245), (.90, -.25), (.93, -.245)]
    def x(r): return float(np.interp(r, [q[0] for q in X], [q[1] for q in X]))
    p = []; half = math.pi/8; r0, r1, rc = .33, .925, .635
    for i in range(8):
        a = [TAU*(k+.5)/28 for k in range(28)]; edge = []; hole = []
        for c in (math.atan2(half, r1-rc), math.atan2(half, r0-rc)):       # neighbours meet at exact corners
            for c in (c, TAU-c): a[min(range(28), key=lambda k: abs(a[k]-c))] = c
        for t in a:
            c, s = math.cos(t), math.sin(t)
            k = min(((r1-rc) if c > 0 else (rc-r0))/max(abs(c), 1e-9), half/max(abs(s), 1e-9)); edge.append((rc+c*k, s*k))
            q = (abs(c)**4+abs(s)**4)**-.25; r = rc+.125*c*q; hole.append((r, s*q*.60*half*(1+.0*c)))
        def ring(pts, dx, g=0):
            o = []
            for (r, w), t in zip(pts, a):
                R, W = r+g*math.cos(t), w+g*math.sin(t)/r; o.append((x(R)+dx, R*math.cos(W), R*math.sin(W)))
            return o
        between = [((e[0]+h[0])/2, (e[1]+h[1])/2) for e, h in zip(edge, hole)]
        rings = [ring(edge, 0), ring(hole, .0, .022), ring(hole, .012, .010), ring(hole, .012, .003), ring(hole, .004, -.003), ring(hole, -.05, -.004)]
        p.append(turn(loft(rings, 'rim', caps=False), TAU*i/8))
    p.append(lathe([(.345, -.128), (.33, -.121), (.30, -.108), (.24, -.108), (.17, -.112), (.13, -.13), (0, -.13)][::-1], 32, 'rim'))
    # bead ring and its bolts, all inside the edge of the tyre
    p.append(lathe([(.865, -.10), (.868, -.012), (.876, .004), (.965, .010), (.975, .004), (.978, -.03)][::-1], 40, 'wall'))
    for i in range(16):
        b = lathe([(.0165, 0), (.0165, .010), (.012, .014), (0, .014)][::-1], 6, 'nut'); p.append(turn(move(b, .007, .920), TAU*(i+.5)/16))
    return p+nuts(6, .215, -.108, .027)+cap(-.10, .125)

def rim6():
    """Rays: eighteen thin concave spokes with bevelled edges."""
    p = []
    for i in range(18):
        rings = []
        for t in np.linspace(0, 1, 6):
            r = .17+.745*t; w = .03+.012*(1-t)**2+.012*t**3; d = .16-.09*t
            x = -.20+.03*(1-t)+.155*t**2.6
            rings.append([(x-d, r, -w*.8), (x-.018, r, -w), (x, r, -w*.62), (x, r, w*.62), (x-.018, r, w), (x-d, r, w*.8)])
        p.append(turn(loft(rings, 'rim', caps=False), TAU*i/18))
    p.append(lathe([(.27, -.33), (.265, -.2), (.24, -.172), (.2, -.168), (.15, -.18), (.12, -.2), (0, -.2)][::-1], 36, 'rim'))
    return p+nuts(5, .185, -.176, .024)+cap(-.17, .1)

# ---------- tyres (radius 1, half width 1, bore .68) ----------
def tyre(kind):
    s = [(.68, -.86), (.70, -.93), (.76, -1.0), (.84, -1.0), (.91, -.955), (.955, -.86)]
    if kind == 'slick': mid = [(.988, -.76), (1, -.55), (1, .55), (.988, .76)]
    elif kind == 'road':
        mid = [(.985, -.76), (.994, -.60)]
        for g in (-.32, .32): mid += [(1, g-.075), (.965, g-.055), (.965, g+.055), (1, g+.075)]
        mid += [(.994, .60), (.985, .76)]
    else: mid = [(.955, -.72), (.962, -.3), (.962, .3), (.955, .72)]
    p = [lathe((s+mid+[(r, -x) for r, x in s[::-1]]), 40, 'tyre')]
    if kind == 'road':       # raised band on the sidewall
        for q in (-1, 1): p.append(lathe([(.79, q*1.0), (.797, q*1.014), (.83, q*1.0)][::(1 if q < 0 else -1)], 40, 'tyre'))
    if kind == 'mud':        # all-terrain blocks: two staggered centre rows and shoulders that run down the side
        n = 24
        for i in range(n):
            a = TAU*i/n
            for q in (-1, 1):
                b = loft([[(-.31, .0, z), (-.29, .025, z), (.29, .025, z), (.31, .0, z)] for z in (-.075, .075)], 'tyre'); b = turn(b, q*.42, 'y'); b = move(b, q*.31, .973)
                p.append(turn(b, a+(q > 0)*TAU/n/2))
                o = [(.90, q*1.03), (.935, q*.99), (.998, q*.88), (.998, q*.68), (.95, q*.68), (.90, q*.85)]
                d = .078
                b = loft([[(x, r, z) for r, x in o] for z in (-d, d)], 'tyre')
                p.append(turn(b, a+(q < 0)*TAU/n/2))
    return p

# ---------- spoilers ----------
def foil(chord, thick, camber, n=9):
    """NACA style section from the trailing edge over the top and back; z backwards, y up. The camber presses down."""
    c = (1-np.cos(np.linspace(0, math.pi, n)))/2
    t = 5*thick*(.2969*np.sqrt(c)-.126*c-.3516*c**2+.2843*c**3-.1036*c**4)
    m = -4*camber*c*(1-c)
    up = [((x-.5)*chord, (y+h)*chord) for x, y, h in zip(c, m, t)]
    lo = [((x-.5)*chord, (y-h)*chord) for x, y, h in zip(c, m, t)]
    return up[::-1]+lo[1:-1]
def blade(span, chord, h, finish, pitch=.12, bow=0, sweep=0, seg=8, taper=0, thick=.11, camber=.05):
    r = []
    for t in np.linspace(-1, 1, seg+1):
        k = 1-taper*t*t; c, s = math.cos(pitch), math.sin(pitch)
        r.append([(span*t, h-bow*t*t+k*(y*c+z*s), sweep*t*t+k*(z*c-y*s)) for z, y in foil(chord, thick, camber)])
    return loft(r, finish)
def wing_from(name, y0, box_, finish, foot, extra=(), k=1):
    """Lift a ready spoiler out of a donor car. box_ picks welded pieces by their bounds."""
    V, F, M = load(name); c = components(V, F); keep = np.zeros(len(F), bool); fin = {}
    for u in np.unique(c):
        s = c == u; q = V[F[s]].reshape(-1, 3); a, b = q.min(0), q.max(0)
        w = box_(a, b, s.sum())
        if w: fin.setdefault(w, np.zeros(len(F), bool)); fin[w] |= s
    out = []
    for w, s in fin.items():
        v, f, m = weld(V, F[s], w); out.append((v, f, m))
    return out
def recentre(pieces, foot, y0, zc):
    r = []
    for v, f, m in pieces:
        v = np.array(v); v = np.stack([v[:, 0], v[:, 1]-y0, -(v[:, 2]-zc)], 1); r.append((v, [q[::-1] for q in f], m))
    return r

def air1():
    """Low lip along the edge of the boot or roof: x = along the edge, y above the edge, z out."""
    r = []
    for t in np.linspace(-1, 1, 25):
        e = max(0, 1-((abs(t)-.80)/.20)**2) if abs(t) > .8 else 1
        e = e**.5; h = .062*e; o = .035+.03*e
        r.append([(t, .000, -.20), (t, .004+.004*e, -.196), (t, .010+.018*e, -.10), (t, .012+.62*h, -.03), (t, .012+h, o-.012), (t, .010+h, o), (t, .002+h*.86, o+.002),
                  (t, .0+h*.35, .012), (t, -.03, .004), (t, -.035, -.012), (t, -.012, -.02)])
    p = [loft(r, 'body')]
    return p
def air4():
    """Race wing: cambered carbon foil, second flap, end plates and swan-neck mounts that hold it from above."""
    p = [blade(.66, .25, .285, 'carbon', .10, seg=6, thick=.10, camber=.06),
         move(blade(.655, .085, .338, 'body', .5, seg=6, thick=.11, camber=.05), 0, 0, .142)]
    o = rounded([(.175, -.15), (.36, -.135), (.405, .06), (.405, .205), (.235, .215), (.20, .13)], .05, 4)
    for s in (-1, 1):
        p.append(move(plate(o, .012, 'carbon', .004), s*.665))
        for y, z in ((.285, -.02), (.285, .06)): p.append(move(turn(lathe([(.011, 0), (.009, .006), (0, .007)][::-1], 8, 'nut'), 0), s*.671*1, y, z) if s > 0 else mirror(move(lathe([(.011, 0), (.009, .006), (0, .007)][::-1], 8, 'nut'), .671, y, z)))
        # swan neck: comes up in front of the foil and bolts to its upper side
        path = [(-.035, .06), (-.055, .16), (-.098, .25), (-.085, .325), (-.02, .335), (.045, .322)]
        wid = [.075, .055, .045, .042, .035, .02]
        pts = catmull(path, 5); ws = np.interp(np.linspace(0, 1, len(pts)), np.linspace(0, 1, len(wid)), wid)
        a = []; b = []
        for i, (z, y) in enumerate(pts):
            q = np.array(pts[min(i+1, len(pts)-1)])-np.array(pts[max(i-1, 0)]); q /= np.linalg.norm(q)
            a.append((y+q[0]*ws[i], z-q[1]*ws[i])); b.append((y-q[0]*ws[i]*.5, z+q[1]*ws[i]*.5))
        # the plate follows the curve as a strip with constant thickness
        rings = [[(-.007, *a[i]), (.007, *a[i]), (.007, *b[i]), (-.007, *b[i])] for i in range(len(a))]
        neck = bevelled(loft(rings, 'black'), .003, 1)
        p.append(move(neck, s*.36))
        p.append(move(foot(.085, .24, .062), s*.36))
    return p
def catmull(p, n):
    p = np.array(p, float); q = np.concatenate([[2*p[0]-p[1]], p, [2*p[-1]-p[-2]]]); out = []
    for i in range(1, len(q)-2):
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(tuple(.5*((2*q[i])+(-q[i-1]+q[i+1])*t+(2*q[i-1]-5*q[i]+4*q[i+1]-q[i+2])*t*t+(-q[i-1]+3*q[i]-3*q[i+1]+q[i+2])*t**3)))
    return out+[tuple(p[-1])]
def foot(w, d, h, finish='black'):
    """Mounting shoe with a rubber pad, two bolts and an upright flange."""
    o = rounded([(-w/2, -d/2), (w/2, -d/2), (w/2, d/2), (-w/2, d/2)], .02, 3)
    v, f, m = plate(o, .012, finish, .003, 1, 'xz'); v[:, 1] += .009
    pad = plate(o, .006, 'rubber', .001, 1, 'xz'); pad[0][:, 1] += .0005
    rib = plate(rounded([(.012, -d*.40), (.012, d*.40), (h*.55, d*.22), (h, d*.10), (h, -d*.16), (h*.55, -d*.24)], .012, 2), .016, finish, .003, 1)
    bolts = []
    for z in (-d*.36, d*.36):
        b = lathe([(.011, 0), (.011, .007), (.007, .010), (0, .010)][::-1], 6, 'nut'); b = turn(b, math.pi/2, 'z'); bolts.append(move(b, w*.28, .015, z)); bolts.append(move(b, -w*.28, .015, z))
    # everything in one finish except the bolts
    return join([(v, f, finish), pad, rib]+bolts)
def join(ps):
    """Pieces of one object; keeps their finishes."""
    return ps
def flat(ps):
    out = []
    for p in ps:
        if isinstance(p, list): out += flat(p)
        else: out.append(p)
    return out

# ---------- bumpers: x along the edge (-1..1), y from the lower edge, z out of the bodywork ----------
def strip(section, finish, a=-1, b=1, seg=48, close=.0, caps=True, ends=.04):
    """Sweep a section along the car. Near its ends the section sinks into the body, so the lip fades out."""
    r = []
    for t in np.linspace(a, b, seg+1):
        e = 1
        if ends: e = min(1, max(0, (1-abs(t)))/ends); e = math.sin(e*math.pi/2)
        r.append([(t, y, -close+(z+close)*e if z > -close else z) for y, z in section])
    return loft(r, finish, caps=caps)
def fin(t, outline, d, finish, lean=0):
    """Upright blade at t. Its thickness is in metres along the edge: 1 unit of x is about .9 m."""
    return move(plate(outline, d/.9, finish, .0025, 1), t)
def nose1():
    """Front lip: painted upper blade, dark gap, carbon splitter with raised ends and two stays."""
    up = [(.115, -.04), (.118, .004), (.108, .016), (.085, .024), (.045, .034), (.020, .046), (.010, .044), (.006, .030), (.004, -.04)]
    gap = [(.006, -.05), (.006, .026), (-.012, .026), (-.012, -.05)]
    p = [strip(up, 'body', close=.02), strip(gap, 'black', close=.03)]
    r = []
    for t in np.linspace(-1, 1, 57):
        e = min(1, (1-abs(t))/.05); e = math.sin(e*math.pi/2)
        o = .050+.050*e*(1-.35*max(0, abs(t)-.55)/.45)          # deepest in the middle
        k = max(0, (abs(t)-.70)/.30); lift = .055*k*k*(3-2*k) # tips turn up in front of the wheels
        r.append([(t, -.012+0*lift, -.07), (t, -.012+lift*.5, .03), (t, -.013+lift, o-.006), (t, -.017+lift, o), (t, -.022+lift, o-.002), (t, -.025+lift*.6, .03), (t, -.026, -.07)])
    p.append(loft(r, 'carbon'))
    for s in (-1, 1):
        p.append(fin(s*.60, rounded([(-.018, -.02), (-.018, .085), (.01, .078), (.05, .034), (.07, .012), (.07, -.02)], .008, 2), .010, 'carbon'))
    return p
def grille(x0, x1, y0, y1, z, finish, n=16):
    """Diamond mesh, folded out of open triangular bars."""
    p = []; h = y1-y0; step = (x1-x0)/n; w = .0035
    for i in range(-2, n+2):
        for s in (-1, 1):
            a = x0+i*step+(0 if s > 0 else 2*step); b = a+s*2*step; ta, tb = 0, 1
            lo, hi = min(a, b), max(a, b)
            if hi <= x0 or lo >= x1: continue
            def at(t): return a+(b-a)*t
            t0, t1 = sorted(((x0-a)/(b-a), (x1-a)/(b-a))); ta, tb = max(0, t0), min(1, t1)
            if tb-ta < .05: continue
            A, B = (at(ta), y0+h*ta), (at(tb), y0+h*tb)
            dx, dy = (B[0]-A[0])*.9, B[1]-A[1]; l = math.hypot(dx, dy); nx, ny = -dy/l*w/.9, dx/l*w
            v = [(A[0]+nx, A[1]+ny, z), (A[0], A[1], z+.005), (A[0]-nx, A[1]-ny, z), (B[0]+nx, B[1]+ny, z), (B[0], B[1], z+.005), (B[0]-nx, B[1]-ny, z)]
            p.append((np.array(v), [[0, 1, 4, 3], [1, 2, 5, 4]] if (B[0]-A[0]) > 0 else [[0, 1, 4, 3], [1, 2, 5, 4]], finish))
    return p
def frame(x0, x1, y0, y1, z0, z1, wall, finish, slant=.03, back=None):
    """Rounded surround of an air intake: outer rim, chamfer and a deep inner wall."""
    def ring(g, z, ins=0):
        return [(x, y, z) for x, y in rounded([(x0+g/.9, y0+g), (x1-g/.9, y0+g), (x1-g/.9-slant, y1-g), (x0+g/.9+slant, y1-g)], .022, 4)]
    outer = [ring(-.004, z0-.05), ring(-.004, z1-.004), ring(0, z1), ring(wall*.7, z1), ring(wall, z1-.005), ring(wall+.004, z0-.012)]
    p = [loft(outer, finish, caps=False)]
    if back: p.append(loft([ring(wall+.003, z0-.012), ring(wall+.05, z0-.012)], back, caps=False)); v = ring(wall+.003, z0-.011); p.append((np.array(v), [list(range(len(v)))], back))
    return p
def nose2():
    """Sport bumper: body-colour beam, one wide intake with a diamond mesh, two brake ducts, carbon floor."""
    p = [strip([(.185, -.05), (.188, .000), (.178, .020), (.160, .032), (.146, .032), (.140, .024), (.138, -.05)], 'body', close=.02),
         strip([(.142, -.06), (.142, .012), (.016, .016), (.012, -.06)], 'black', close=.03)]
    p += frame(-.47, .47, .008, .146, .012, .050, .014, 'body', .05, 'dark')
    p += grille(-.43, .43, .024, .132, .012, 'nut', 18)
    for s in (-1, 1):
        a, b = sorted((s*.53, s*.80))
        p += frame(a, b, .018, .142, .010, .044, .013, 'body', .012*1, 'dark')
        for y in (.055, .088):
            p.append(loft([[(t, y-.004, .004), (t, y, .034), (t, y+.005, .034), (t, y+.004, .004)] for t in np.linspace(a+.02, b-.02, 5)], 'carbon'))
        p.append(fin(s*.90, rounded([(-.01, -.03), (.12, -.03), (.10, .02), (.035, .055), (-.01, .06)], .01, 2), .008, 'carbon'))
    r = []
    for t in np.linspace(-1, 1, 49):
        e = math.sin(min(1, (1-abs(t))/.05)*math.pi/2); o = .045+.045*e
        r.append([(t, .010, -.07), (t, .010, .03), (t, .008, o-.006), (t, .003, o), (t, -.004, o-.003), (t, -.008, .02), (t, -.008, -.07)])
    p.append(loft(r, 'carbon'))
    return p
def back1():
    """Rear lip: painted blade with a crease, dark lower panel, chrome strip and reflectors."""
    p = [strip([(.155, -.05), (.158, .000), (.150, .016), (.125, .026), (.118, .034), (.085, .036), (.060, .026), (.055, -.05)], 'body', close=.02),
         strip([(.060, -.05), (.060, .022), (.020, .018), (-.018, -.010), (-.022, -.05)], 'black', close=.03)]
    p.append(strip([(.066, .02), (.066, .031), (.0625, .034), (.058, .031), (.058, .02)], 'nut', -.62, .62, 32, close=0, ends=.0))
    for s in (-1, 1):
        a, b = sorted((s*.66, s*.84)); p.append(bevelled(loft([[(t, .092, .02), (t, .092, .041), (t, .112, .041), (t, .112, .02)] for t in np.linspace(a, b, 5)], 'red'), .002, 1, 1.0))
    return p
def back2():
    """Diffuser: carbon tunnel that rises towards the back, seven curved fins, painted corners."""
    r = []
    for t in np.linspace(-.95, .95, 49):
        e = math.sin(min(1, (1-abs(t))/.05)*math.pi/2)
        k = 1-min(1, max(0, (abs(t)-.62)/.12)); k = k*k*(3-2*k); o = .02+.075*k*e
        r.append([(t, .12, -.05), (t, .124, .004), (t, .118, .012+.012*e), (t, .095+.012*k, o-.004), (t, .088+.012*k, o), (t, .080+.012*k, o-.006), (t, .045, .01+.02*k), (t, -.02, -.10), (t, -.035, -.10), (t, .02, -.115)])
    p = [loft(r, 'carbon')]
    for i in range(-3, 4):
        o = rounded([(.082, -.02), (.090, .085), (.074, .104), (.030, .112), (-.030, .070), (-.052, -.02), (-.045, -.10), (.0, -.06)], .010, 2)
        p.append(fin(i*.165, o, .009, 'black'))
    for s in (-1, 1):
        a, b = sorted((s*.74, s*.985)); q = []
        for t in [a+(b-a)*(k if s > 0 else 1-k) for k in (0, .02, .05, .09, .14, .22, .34, .5, .66, .8, .9, .96, 1)][::1 if s > 0 else -1]:
            e = math.sin(min(1, max(0, (.99-abs(t)))/.12)*math.pi/2)*math.sin(min(1, (abs(t)-.738)/.022)*math.pi/2)
            q.append([(t, .135, -.03), (t, .132, .010+.012*e), (t, .10, .012+.026*e), (t, .02, .012+.034*e), (t, -.012, .008+.022*e), (t, -.022, -.03)])
        p.append(loft(q, 'body'))
    p.append(strip([(.112, .02), (.112, .030), (.106, .033), (.100, .030), (.100, .02)], 'nut', -.60, .60, 24, close=0, ends=0))
    return p

# ---------- hood scoop and exhaust ----------
def scoop():
    """Smooth hump that grows out of the hood, with a rolled mouth, a dark throat and a mesh behind it."""
    L = .27; rings = []; N = 17
    for t in np.linspace(0, 1, 11):                       # 0 = tail, 1 = mouth
        z = -L+2*L*t; e = t*t*(3-2*t); h = .004+.088*e; w = .10+.125*min(1, t*1.6)**.7
        q = []
        for a in np.linspace(-1, 1, N):
            f = abs(a); y = h*(1-f**5)**.6 if f < 1 else 0          # flat top, round shoulders
            q.append((a*(w+.018*f**6), max(y, 0)-.004*(f > .98), z+.028*(1-f*f)*e))
        rings.append(q)
    p = [loft(rings, 'body', closed=False, caps=False)]
    m = rings[-1]; c = np.array([0, .045, m[0][2]])
    def inset(k, dz, up=0): return [tuple(c+(np.array(q)-c)*np.array([k, k, 1])+np.array([0, up, dz])) for q in m]
    p.append(loft([m, inset(.985, .007), inset(.95, .008), inset(.925, .0), inset(.90, -.03), inset(.84, -.10)], 'body', closed=True, caps=False))
    back = inset(.86, -.075); p.append((np.array(back), [list(range(N))], 'dark'))
    for x in np.linspace(-.15, .15, 8):
        p.append(move(box(.006, .062, .012, 'black', bevel=.0015), x, .045, m[0][2]-.028))
    p.append(move(box(.34, .005, .012, 'black', bevel=.0015), 0, .046, m[0][2]-.026))
    # gasket flange that hides the joint
    b = [(q[-1][0]+.010, q[-1][2]) for q in rings]; o = b+[(-x, z) for x, z in b[::-1]]
    o = [(x, z-.012 if z < -L+.02 else z+.006 if z > L-.01 else z) for x, z in o]
    p.append(move(plate(o, .012, 'black', .003, 1, 'xz'), 0, .004))
    return p
def tip():
    """Double-wall exhaust tip with a rolled edge; soot inside; half a metre of pipe goes back under the car."""
    out = [(.030, -.34), (.034, -.20), (.050, -.12), (.050, .042), (.0525, .052), (.0520, .058), (.0485, .060), (.0455, .054)]
    inn = [(.0455, .054), (.044, .03), (.044, -.05)]
    deep = [(.044, -.05), (.034, -.052), (.034, -.10), (0, -.10)]
    return [lathe(out, 28, 'chrome', 'z'), lathe(inn, 28, 'soot', 'z'), lathe(deep, 20, 'dark', 'z')]

# ---------- output ----------
def put(name, pieces, sharp=.6, **extras): parts[name] = (flat(pieces), sharp, extras)
def mesh(name, pieces, sharp):
    me = bpy.data.meshes.new(name); V = []; F = []; mi = []; mats = []; n = 0
    for v, f, m in pieces:
        if m not in mats: mats.append(m)
        V.append(np.asarray(v, float)); F += [[i+n for i in q] for q in f]; mi += [mats.index(m)]*len(f); n += len(v)
    me.from_pydata(np.concatenate(V).tolist(), [], F)
    for m in mats: me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
    me.polygons.foreach_set('material_index', mi); me.validate()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-6); bm.to_mesh(me); bm.free()
    me.shade_smooth(); me.set_sharp_from_angle(angle=sharp); me.calc_loop_triangles()
    print('%-10s %5d tris' % (name, len(me.loop_triangles))); return me

# ---------- the list ----------
rim_sources = {
    1: lambda: donor_rim('shc', ['Alloy_Wheel', 'Chrome_Trim'], 'wheel.front.L', shift=None, rmax=.90),
    2: lambda: donor_rim('CarConcept', ['Rim1', 'Rim2'], 'WheelRearLRim', ratio=.36, shift=.139, rmax=.96, back=-.45),
    3: lambda: donor_rim('bimmer_gt2_wheel', [''], 'rim', ratio=.42, shift=None),
    4: rim4,
    5: lambda: donor_rim('goblin', ['paint'], 'wheel.front.L', outer=.2825, shift=None, back=-.42),
    6: rim6}
def build_rims():
    for i, make in rim_sources.items():
        p = make()
        put('rim-%d' % i, p+barrel()+brake())
    for k in ('road', 'mud', 'slick'): put('tyre-'+k, tyre(k))
    # caliper of the Khronos concept car, in the frame of its wheel (rim radius 1)
    V, F, M = load('CarConcept'); k = np.array(['WheelRearL' in m and m.endswith('/Brake') for m in M]); T = V[F]
    r = np.array(['WheelRearLRim' in m for m in M]); q = T[r].reshape(-1, 3); c = (q.min(0)+q.max(0))/2; R = (q.max(0)-q.min(0))[2]/2
    v, f, m = weld((V-c)/R, F[k], 'caliper', .22)
    v[:, 0] += -.375-v[:, 0].max()          # behind the spokes, astride the disc
    print('caliper x', v[:, 0].min(), v[:, 0].max(), 'r', np.hypot(v[:, 1], v[:, 2]).min(), np.hypot(v[:, 1], v[:, 2]).max()); put('caliper', [(v, f, m)])
def build_body():
    put('air-1', air1())
    # Welded pieces of the donor cars, chosen by their bounds in the donor's own coordinates.
    p = wing_from('thunderbolt', 0, lambda a, b, n: 'body' if n == 562 and a[1] > .9 else None, None, None)
    put('air-2', recentre(p, .58, .955, -2.0), foot=.60)
    def azura(a, b, n):
        if n == 1610 and a[1] > .9: return 'body'
        if n in (120, 260, 264) and a[1] > .9 and b[2] < -1.9: return 'black'
        if n == 150 and a[1] > 1.05: return 'black'
        if n == 126 and a[1] > .9 and b[2] < -1.9: return None
    p = wing_from('azura', 0, azura, None, None); put('air-3', recentre(p, .44, .955, -2.0), foot=.45)
    put('air-4', air4(), foot=.36)
    def kiri(a, b, n):
        if b[2] > -1.8: return None
        if n == 48 and a[1] > 1: return 'body'
        if n in (32, 56) and a[1] > .85: return 'black'
    p = recentre(wing_from('kiri', 0, kiri, None, None), .265, .912, -1.96)
    p = [bevelled(q, .003, 1) if q[2] == 'black' else q for q in p]
    put('air-5', p+flat([move(foot(.075, .22, .05), s*.265) for s in (-1, 1)]), foot=.265)
    put('nose-1', nose1()); put('nose-2', nose2()); put('back-1', back1()); put('back-2', back2()); put('scoop', scoop()); put('tip', tip())
def export():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, (pieces, sharp, extras) in parts.items():
        o = bpy.data.objects.new(name, mesh(name, pieces, sharp)); bpy.context.scene.collection.objects.link(o)
        for k, v in extras.items(): o[k] = v
    bpy.ops.export_scene.gltf(filepath=OUT, export_yup=False, export_apply=False, export_extras=True, export_texcoords=False, export_animations=False)
build_rims(); build_body(); export()
