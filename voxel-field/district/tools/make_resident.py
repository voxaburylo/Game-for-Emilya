"""Build the original riverside resident mesh and palette with Python 3/Pillow."""
import math
import struct
from collections import defaultdict
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
TAU = 2 * math.pi
palette = {
    'skin': '#b57d60', 'lips': '#985849', 'hair': '#372c2b', 'brow': '#44312e',
    'jacket': '#65a29c', 'seam': '#3e7473', 'shirt': '#eee4ce', 'button': '#bd9d65',
    'denim': '#365369', 'cuff': '#547184', 'shoe': '#80583f', 'sole': '#c6b8a3',
    'white': '#ebe3d2', 'iris': '#363b36',
}
texture = Image.new('RGB', (32 * len(palette), 32))
for index, color in enumerate(palette.values()):
    texture.paste(color, (index * 32, 0, index * 32 + 32, 32))
texture.save(ROOT / 'textures/district_resident.png')
vertices, faces = [], []
weights = defaultdict(list)
joints = {'Pelvis': (None, (0, 9.0, 0)), 'Head': ('Pelvis', (0, 15.15, 0))}
for side, sign in [('Left', -1), ('Right', 1)]:
    joints[side+'Thigh'] = ('Pelvis', (sign*1.03, 9.05, 0))
    joints[side+'Shin'] = (side+'Thigh', (sign*1.03, 5, 0))
    joints[side+'Arm'] = ('Pelvis', (sign*2.05, 14.0, 0))
    joints[side+'Elbow'] = (side+'Arm', (sign*2.46, 11.4, 0))

def surface(bone, color, rings, segments=16):
    """Stack elliptical cross-sections, from bottom to top; front faces +Z."""
    start = len(vertices)
    material = list(palette).index(color)
    for row, (y, cx, cz, rx, rz) in enumerate(rings):
        previous = rings[max(0, row-1)]
        following = rings[min(len(rings)-1, row+1)]
        height = max(.001, following[0]-previous[0])
        for i in range(segments):
            c, s = math.cos(i*TAU/segments), math.sin(i*TAU/segments)
            x, z = cx + rx*c, cz+rz*s
            normal = [c/max(.01, rx),
                      -((following[3]-previous[3])*c*c/max(.01,rx) +
                        (following[4]-previous[4])*s*s/max(.01,rz))/height,
                      s/max(.01, rz)]
            length = math.sqrt(sum(v*v for v in normal))
            weights[bone].append(len(vertices))
            vertices.append((x,y,z,*(v/length for v in normal),
                (material+.5)/len(palette),.5))
            if row > 0:
                a = start+(row-1)*segments+i
                b = start+(row-1)*segments+(i+1)%segments
                faces.extend([(a,a+segments,b),(b,a+segments,b+segments)])
    # The two ends of each closed form are rarely visible but must be solid.
    for i in range(1,segments-1):
        faces.append((start,start+i,start+i+1))
        end=start+(len(rings)-1)*segments
        faces.append((end,end+i+1,end+i))

def form(bone, color, cx, cz, profile):
    surface(bone, color, [(y,cx,cz,rx,rz) for y,rx,rz in profile])

def oval(bone, color, cx, cy, cz, rx, ry, rz, segments=14):
    rings=[]
    for i in range(9):
        lat=math.pi*(i/8-.5)
        rings.append((cy+ry*math.sin(lat),cx,cz,rx*max(.005,math.cos(lat)),rz*max(.005,math.cos(lat))))
    surface(bone,color,rings,segments)

# Cropped overshirt and a cream knit collar above the high-waisted trousers.
form('Pelvis','denim',0,0,[(8.2,1.59,.95),(8.85,1.80,1.12),(9.65,1.55,.97)])
form('Pelvis','jacket',0,0,[(9.4,1.74,1.03),(9.6,1.83,1.12),(10.7,1.65,1.06),
     (12.4,1.87,1.20),(13.55,2.05,1.18),(14.15,1.92,.96),(14.47,.78,.72)])
form('Pelvis','seam',0,0,[(9.38,1.75,1.04),(9.53,1.80,1.09)])
form('Pelvis','shirt',0,0,[(14.25,.84,.71),(14.47,.75,.64),(14.58,.70,.62)])
form('Head','skin',0,0,[(14.43,.55,.53),(15.1,.57,.56),(15.48,.71,.68)])
form('Head','skin',0,.08,[(15.03,.36,.51),(15.16,.69,.76),(15.47,.97,.92),
     (15.97,1.14,1.03),(16.68,1.19,1.05),(17.21,1.14,.98),(17.65,.86,.83),(17.83,.38,.52)])
for side,sign in [('Left',-1),('Right',1)]:
    thigh,shin,arm,elbow=(side+n for n in ('Thigh','Shin','Arm','Elbow'))
    form(thigh,'denim',sign*.99,0,[(4.87,.63,.68),(5.24,.73,.75),(6.65,.79,.82),
         (8.5,.91,.99),(9.2,.79,.86)])
    form(shin,'denim',sign*1.03,0,[(1.14,.61,.62),(2.05,.67,.71),(3.54,.72,.78),(5.14,.66,.70)])
    form(shin,'cuff',sign*1.03,0,[(1.11,.65,.65),(1.52,.67,.69)])
    oval(shin,'sole',sign*1.03,.29,.39,.77,.26,1.31)
    oval(shin,'shoe',sign*1.03,.67,.31,.74,.49,1.24)
    oval(shin,'shoe',sign*1.03,.99,-.04,.64,.53,.75)
    surface(arm,'jacket',[(11.3,sign*2.46,0,.49,.53),(11.85,sign*2.45,0,.57,.64),
          (13.2,sign*2.24,0,.69,.70),(13.91,sign*2.04,0,.72,.73),(14.19,sign*1.90,0,.49,.57)])
    form(elbow,'jacket',sign*2.46,0,[(9.27,.46,.49),(10.5,.52,.58),(11.55,.54,.60)])
    form(elbow,'seam',sign*2.46,0,[(9.21,.46,.5),(9.5,.50,.55)])
    oval(elbow,'skin',sign*2.48,8.66,.08,.37,.65,.48)
    oval(elbow,'skin',sign*2.26,8.77,.40,.21,.37,.21)
    oval('Head','skin',sign*1.12,16.20,.02,.21,.39,.24)
    oval('Head','white',sign*.44,16.43,1.015,.26,.11,.105)
    oval('Head','iris',sign*.44,16.43,1.105,.105,.102,.045)
    oval('Head','brow',sign*.45,16.69,.999,.27,.074,.084)
oval('Head','skin',0,16.13,1.08,.235,.28,.25)
oval('Head','lips',0,15.73,.983,.25,.052,.105)
# A swept, tousled crop; the rear volume falls lower than the hairline.
oval('Head','hair',0,16.72,-.32,1.21,1.25,.91)
oval('Head','hair',-.12,17.30,-.02,1.18,.66,1.08)
oval('Head','hair',-.48,17.34,.59,.75,.38,.64)
oval('Head','hair',.48,17.24,.58,.71,.34,.49)
for y,z in [(13.47,1.20),(12.42,1.22),(11.3,1.12),(10.2,1.09)]:
    oval('Pelvis','button',0,y,z,.071,.071,.08,8)

def ints(*v): return struct.pack('<'+'i'*len(v),*v)
def floats(*v): return struct.pack('<'+'f'*len(v),*v)
def text(s): return s.encode()+b'\x00'
def chunk(tag,data): return tag.encode()+ints(len(data))+data
vertex_chunk = chunk('VRTS',ints(1,1,2)+b''.join(floats(*v) for v in vertices))
tri_chunk = chunk('TRIS',ints(0)+b''.join(ints(*tri) for tri in faces))
mesh = chunk('MESH',ints(-1)+vertex_chunk+tri_chunk)
texture_chunk=chunk('TEXS',text('district_resident.png')+ints(1,2)+floats(0,0,1,1,0))
brush=chunk('BRUS',ints(1)+text('Resident')+floats(1,1,1,1,0)+ints(1,0,0))

# Clip layout on the shared 24 fps timeline. resident.lua and the light forest
# walk (voxel-field/walk) use the same frame ranges.
CLIPS = {'idle': (0, 144), 'walk': (150, 174), 'sit': (180, 228), 'run': (234, 250)}
LAST_FRAME = 250

def quat(rx=0, ry=0, rz=0):
    """Rotation yaw (Y) · pitch (X) · roll (Z) in degrees as a B3D w,x,y,z quaternion.

    Seen from the resident: +X swings a hanging limb forward, +Y brings the right
    side forward, +Z lowers the right side.
    """
    out = (1, 0, 0, 0)
    for axis, degrees in ((1, ry), (0, rx), (2, rz)):
        half = math.radians(degrees) / 2
        q = [math.cos(half), 0, 0, 0]
        q[axis+1] = math.sin(half)
        a, b = out, q
        out = (a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],
               a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],
               a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],
               a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0])
    return out

def pose(clip, t):
    """Joint rotations in degrees (and the pelvis offset in model units) at phase t of a loop."""
    sin, cos = math.sin, math.cos
    a = TAU * t
    r = {name: [0, 0, 0] for name in joints}
    shift = [0, 0, 0]
    if clip == 'idle':
        # Six seconds: two breaths, one slow shift of weight and one look around.
        sway, breath = sin(a), sin(2*a)
        shift = [.16*sway, -.03+.035*breath, 0]
        r['Pelvis'] = [-.6*breath, 1.6*sin(a+.6), 1.7*sway]
        r['Head'] = [1.4+1.6*sin(2*a+.5), 13*sin(a)+4*sin(2*a+1), -1.2*sway]
        for side, sign in (('Left', -1), ('Right', 1)):
            r[side+'Thigh'] = [.6*breath, 0, -1.7*sway]
            r[side+'Shin'] = [-1.2*max(0, -sign*sway), 0, 0]
            r[side+'Arm'] = [2.6*sin(2*a+sign*.7)+1, 0, -sign*(2.2+1.1*breath)]
            r[side+'Elbow'] = [10+3.5*sin(2*a+1.1+sign*.5), 0, 0]
    elif clip in ('walk', 'run'):
        run = clip == 'run'
        stride, knee, bob = (44, 72, .52) if run else (30, 46, .30)
        lean, twist, roll = (-10, 8, 3) if run else (-3, 5.5, 2.4)
        swing = sin(a)
        # Lowest with the legs apart at each footfall, highest as one passes the other.
        shift = [.09*sin(a), bob*(cos(2*a)-1)*.5 - (.12 if run else 0), 0]
        r['Pelvis'] = [lean, twist*swing, roll*cos(a)]
        r['Head'] = [-lean*.75+1.6*cos(2*a), -twist*.85*swing, -roll*.6*cos(a)]
        for side, sign in (('Left', -1), ('Right', 1)):
            forward = sign*swing
            lifting = max(0, sign*cos(a))
            r[side+'Thigh'] = [stride*forward-lean+(8 if run else 2), 0, -roll*cos(a)*.7]
            r[side+'Shin'] = [-((14 if run else 5)+knee*lifting**1.3), 0, 0]
            r[side+'Arm'] = [-(46 if run else 31)*forward-lean, 0, -sign*(4 if run else 3)]
            r[side+'Elbow'] = [(62 if run else 13)+(16 if run else 27)*max(0, -forward), 0, 0]
    elif clip == 'sit':
        breath = sin(2*a)
        shift = [0, .03*breath, 0]
        r['Pelvis'] = [-2-.5*breath, 0, 0]
        r['Head'] = [2+1.2*breath, 9*sin(a), 0]
        for side, sign in (('Left', -1), ('Right', 1)):
            r[side+'Thigh'] = [66+2, 0, -sign*3]
            r[side+'Shin'] = [-74, 0, 0]
            r[side+'Arm'] = [14+1.5*breath, 0, -sign*3]
            r[side+'Elbow'] = [38+2*breath, 0, 0]
    return r, shift

def frames():
    for clip, (first, last) in CLIPS.items():
        step = 1 if clip in ('walk', 'run') else 3
        for frame in range(first, last+1, step):
            yield frame, clip, (frame-first)/(last-first)

def rotations(bone):
    """Rotation keys for every joint; the pelvis also carries the bob and sway of the body."""
    moving = bone == 'Pelvis'
    out = []
    for frame, clip, t in frames():
        r, shift = pose(clip, t)
        key = ints(frame+1)
        if moving:
            key += floats(*(joints[bone][1][i]+shift[i] for i in range(3)))
        out.append(key + floats(*quat(*r[bone])))
    return chunk('KEYS', ints(5 if moving else 4) + b''.join(out))

def bone_chunk(name):
    parent, pt=joints[name]
    origin=joints[parent][1] if parent else (0,0,0)
    trans=floats(*(pt[i]-origin[i] for i in range(3)),1,1,1,1,0,0,0)
    bind=chunk('BONE',b''.join(ints(v)+floats(1) for v in weights[name]))
    return chunk('NODE',text(name)+trans+bind+rotations(name)+
         b''.join(bone_chunk(child) for child,(p,_) in joints.items() if p==name))

root=chunk('NODE',text('Resident')+floats(0,0,0,1,1,1,1,0,0,0)+mesh+
    chunk('ANIM',ints(0,LAST_FRAME+1)+floats(24))+bone_chunk('Pelvis'))
(ROOT/'models/district_resident.b3d').write_bytes(chunk('BB3D',ints(1)+texture_chunk+brush+root))
print(f'{len(vertices)} vertices, {len(faces)} triangles, {len(joints)} animated joints')
