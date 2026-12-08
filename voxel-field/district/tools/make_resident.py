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
def quat_x(degrees):
    a=math.radians(degrees)/2
    return floats(math.cos(a),math.sin(a),0,0)

vertex_chunk = chunk('VRTS',ints(1,1,2)+b''.join(floats(*v) for v in vertices))
tri_chunk = chunk('TRIS',ints(0)+b''.join(ints(*tri) for tri in faces))
mesh = chunk('MESH',ints(-1)+vertex_chunk+tri_chunk)
texture_chunk=chunk('TEXS',text('district_resident.png')+ints(1,2)+floats(0,0,1,1,0))
brush=chunk('BRUS',ints(1)+text('Resident')+floats(1,1,1,1,0)+ints(1,0,0))

def rotations(bone):
    out=[]
    side = -1 if bone.startswith('Left') else 1
    for frame in [0,12,24,30,34,38,42,46,50,54,60,66,72,78,84,90,96,102,108]:
        phase=(frame-30)*TAU/24
        if frame<30: swing=0
        elif frame<=54: swing=math.sin(phase)
        elif frame>=90: swing=math.sin((frame-90)*TAU/18)
        else: swing=0
        if bone.endswith('Thigh'): angle=side*swing*28
        elif bone.endswith('Shin'): angle=-max(0,side*swing)*30
        elif bone.endswith('Arm'): angle=side*swing*-22
        elif bone.endswith('Elbow'): angle=9+max(0,-side*swing)*18
        elif bone=='Head': angle=1.2*math.sin(frame*TAU/24)
        else: angle=0
        if 60<=frame<=84:
            if bone.endswith('Thigh'): angle=66
            elif bone.endswith('Shin'): angle=-74
        out.append(ints(frame+1)+quat_x(angle))
    return chunk('KEYS',ints(4)+b''.join(out))

def bone_chunk(name):
    parent, pt=joints[name]
    origin=joints[parent][1] if parent else (0,0,0)
    trans=floats(*(pt[i]-origin[i] for i in range(3)),1,1,1,1,0,0,0)
    bind=chunk('BONE',b''.join(ints(v)+floats(1) for v in weights[name]))
    return chunk('NODE',text(name)+trans+bind+rotations(name)+
         b''.join(bone_chunk(child) for child,(p,_) in joints.items() if p==name))

root=chunk('NODE',text('Resident')+floats(0,0,0,1,1,1,1,0,0,0)+mesh+
    chunk('ANIM',ints(0,109)+floats(24))+bone_chunk('Pelvis'))
(ROOT/'models/district_resident.b3d').write_bytes(chunk('BB3D',ints(1)+texture_chunk+brush+root))
print(f'{len(vertices)} vertices, {len(faces)} triangles, {len(joints)} animated joints')
