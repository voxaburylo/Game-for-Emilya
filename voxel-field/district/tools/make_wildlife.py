"""Author the district's original, skinned red deer and red fox (Blitz3D, metres × 10)."""
import math
import random
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageColor, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
PALETTE = {
    'deer': '#ad7850', 'chest': '#845238', 'belly': '#cba079', 'rump': '#e0c8a2',
    'fox': '#be6333', 'foxlight': '#d27d42', 'cream': '#e9dbbc', 'ear': '#965e53',
    'legs': '#614338', 'hoof': '#3e3530', 'nose': '#362e2b', 'eye': '#211d19',
    'antler': '#94765a', 'antler_tip': '#c6ad86', 'russet': '#914b2e', 'paw': '#4b3833',
}


def atlas():
    image = Image.new('RGB', (256, 256))
    draw = ImageDraw.Draw(image)
    rng = random.Random(7801)
    for i, (material, base) in enumerate(PALETTE.items()):
        ox, oy = i % 4 * 64, i // 4 * 64
        rgb = ImageColor.getrgb(base)
        draw.rectangle((ox, oy, ox+63, oy+63), fill=rgb)
        for _ in range(1150):
            x, y = rng.randrange(64), rng.randrange(64)
            d = rng.randrange(-12, 13) if material not in ('nose', 'eye') else rng.randrange(-4, 5)
            length = rng.randrange(2, 7)
            col = tuple(max(0, min(255, c+d)) for c in rgb)
            draw.line((ox+x, oy+y, ox+min(63, x+1), oy+min(63, y+length)), fill=col)
    image.save(ROOT/'textures/district_wildlife_fur.png', optimize=True)


def ints(*items):
    return struct.pack('<'+'i'*len(items), *items)


def floats(*items):
    return struct.pack('<'+'f'*len(items), *items)


def chunk(tag, data):
    return tag.encode()+ints(len(data))+data


def string(value):
    return value.encode()+b'\0'


def unit(v):
    return v / max(1e-12, np.linalg.norm(v))


# Clip layout on the shared 24 fps timeline. wildlife.lua and the light forest
# walk (voxel-field/walk) use the same frame ranges.
CLIPS = {'idle': (0, 96), 'walk': (100, 124), 'browse': (130, 274), 'run': (280, 296)}
LAST_FRAME = 296
GAIT = {
    # stride and knee flex of the fore and hind legs, body bob, neck carriage
    'deer': dict(fore=22, hind=20, fore_knee=40, hind_knee=30, bob=.20, neck=-4, graze=-68, scale=1.0),
    'fox': dict(fore=27, hind=25, fore_knee=36, hind_knee=32, bob=.09, neck=-9, graze=-60, scale=.45),
}


def quat(rx=0, ry=0, rz=0):
    """Rotation yaw (Y) · pitch (X) · roll (Z) in degrees as a B3D w,x,y,z quaternion.

    Seen from the animal: +X swings a hanging limb forward and raises the nose,
    +Y brings the right side forward, +Z lowers the right side.
    """
    out = (1, 0, 0, 0)
    for axis, degrees in ((1, ry), (0, rx), (2, rz)):
        half = math.radians(degrees)/2
        q = [math.cos(half), 0, 0, 0]
        q[axis+1] = math.sin(half)
        a, b = out, q
        out = (a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],
               a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],
               a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],
               a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0])
    return out


def clip_frames():
    for clip, (first, last) in CLIPS.items():
        step = 1 if clip in ('walk', 'run') else 3
        for frame in range(first, last+1, step):
            yield frame, clip, (frame-first)/(last-first)


def flick(t, start, length, beats):
    """A short burst of tail or ear movement inside a longer loop."""
    u = (t-start)/length
    return math.sin(u*math.tau*beats)*math.sin(u*math.pi) if 0 < u < 1 else 0


def pose(species, bone, clip, t):
    """Rotation in degrees and the body offset for one joint at phase t of a loop."""
    g = GAIT[species]
    sin, cos = math.sin, math.cos
    a = math.tau*t
    r, shift = [0, 0, 0], np.zeros(3)
    leg = bone.startswith(('Fore', 'Hind'))
    fore = bone.startswith('Fore')
    left = 'Left' in bone
    shank = bone.endswith('Shank')
    if clip == 'idle':
        # Four seconds: one slow look to each side, a shift of weight and two tail flicks.
        sway = sin(a)
        tail = flick(t, .12, .16, 3)+flick(t, .63, .14, 2.5)
        if bone == 'Body':
            r = [.5*sin(2*a), 0, 1.1*sway]
            shift = np.array((.10*sway, .03*sin(2*a), 0))*g['scale']*2
        elif bone == 'Neck':
            r = [g['neck']*.4+2.5*sin(2*a+.4), 15*sin(a+.5)+4*sin(3*a), -1.1*sway]
        elif bone == 'Tail':
            r = [3*sin(2*a), (20 if species == 'deer' else 9)*tail+3*sway, 0]
        elif leg and not shank:
            r = [-.5*sin(2*a), 0, -1.1*sway]
    elif clip == 'browse':
        # Head down among the plants for six seconds, working from side to side.
        chew = sin(a*9)
        reach = g['graze']+5*sin(a)+1.6*chew
        pitch = -5 if species == 'deer' else -3
        tail = flick(t, .30, .10, 3)+flick(t, .78, .08, 2)
        if bone == 'Body':
            r = [pitch, 0, .6*sin(a)]
            shift = np.array((0, -.10, .12))*g['scale']*2
        elif bone == 'Neck':
            r = [reach-pitch, 12*sin(a)+5*sin(2*a+1), 0]
        elif bone == 'Tail':
            r = [4, (22 if species == 'deer' else 10)*tail, 0]
        elif leg and not shank:
            r = [-pitch+(6 if fore else -2), 0, 0]
        elif leg and fore:
            r = [-5, 0, 0]
    elif clip in ('walk', 'run'):
        run = clip == 'run'
        if run:
            # A bounding canter: the hind pair drives, then the fore pair lands.
            phase = a+(0 if fore else 2.2)+(.35 if left else 0)
        else:
            # Diagonal pairs move together.
            phase = a+(math.pi if left != (not fore) else 0)
        stride = (g['fore'] if fore else g['hind'])*(1.75 if run else 1)
        knee = (g['fore_knee'] if fore else g['hind_knee'])*(1.5 if run else 1)
        if bone == 'Body':
            if run:
                r = [6*sin(a+.9), 0, 0]
                shift = np.array((0, g['bob']*2.6*(sin(a+.3)-.3), 0))
            else:
                r = [1.3*sin(2*a+.5), 2.2*sin(a), 1.6*cos(a)]
                shift = np.array((0, g['bob']*(cos(2*a)-1)*.5, 0))
        elif bone == 'Neck':
            r = ([g['neck']-6-7*sin(a+.9), 0, 0] if run else
                 [g['neck']-4*cos(2*a+.7), -2.2*sin(a), -1.2*cos(a)])
        elif bone == 'Tail':
            r = ([-28 if species == 'deer' else 14, 6*sin(2*a), 0] if run else
                 [3*cos(2*a), (10 if species == 'deer' else 14)*sin(a+.4), 0])
        elif shank:
            r = [-((10 if run else 3)+knee*max(0, cos(phase))**1.25), 0, 0]
        elif leg:
            r = [stride*sin(phase)+(4 if run and not fore else 0), 0, 0]
    return r, shift


class Animal:
    def __init__(self, species):
        self.species = species
        self.joints = {}
        self.vertices = []
        self.faces = []
        self.weights = {}

    def bone(self, name, parent, pos):
        self.joints[name] = parent, np.array(pos, dtype=float)
        self.weights[name] = []
        return name

    def sweep(self, bone, material, sections, count=12):
        """Contoured closed skin along a centre line, with smoothly shared normals."""
        points = [np.array(s[:3], dtype=float) for s in sections]
        direction = unit(points[-1]-points[0])
        ref = np.array((0,0,1) if abs(direction[0]) > .75 else (1,0,0))
        base = len(self.vertices)
        vertices = []
        faces = []
        uvs = []
        for row, (point, section) in enumerate(zip(points, sections)):
            tangent = unit(points[min(row+1,len(points)-1)]-points[max(0,row-1)])
            side = unit(ref - tangent * np.dot(tangent,ref))
            up = np.cross(tangent,side)
            ox, oy = list(PALETTE).index(material)%4, list(PALETTE).index(material)//4
            for k in range(count):
                theta = 2*math.pi*k/count
                xyz = point + (side*section[3]*math.cos(theta) + up*section[4]*math.sin(theta))
                vertices.append(xyz)
                uvs.append(((ox+.07+.86*k/count)/4, (oy+.07+.86*row/(len(points)-1))/4))
                if row:
                    a, b = (row-1)*count+k, (row-1)*count+(k+1)%count
                    faces.extend([(a,b,a+count),(b,b+count,a+count)])
        end = count*(len(points)-1)
        for k in range(1,count-1):
            faces.extend([(0,k+1,k),(end,end+k,end+k+1)])
        normals = np.zeros((len(vertices),3))
        for a,b,c in faces:
            n = np.cross(vertices[b]-vertices[a],vertices[c]-vertices[a])
            normals[a]+=n
            normals[b]+=n
            normals[c]+=n
        self.weights[bone].extend(range(base,base+len(vertices)))
        for xyz,n,uv in zip(vertices,normals,uvs):
            self.vertices.append((*xyz,*unit(n),*uv))
        self.faces.extend(tuple(base+i for i in face) for face in faces)

    def egg(self, bone, material, center, radii, count=12):
        x,y,z = center
        rx,ry,rz = radii
        sections=[]
        for lat in [-89,-61,-30,0,30,61,89]:
            a=math.radians(lat)
            sections.append((x,y,z+rz*math.sin(a),rx*math.cos(a),ry*math.cos(a)))
        self.sweep(bone,material,sections,count)

    def write(self):
        vertices = chunk('VRTS',ints(1,1,2)+b''.join(floats(*v) for v in self.vertices))
        triangles = chunk('TRIS',ints(0)+b''.join(ints(*tri) for tri in self.faces))
        mesh = chunk('MESH',ints(-1)+vertices+triangles)
        tex = chunk('TEXS', string('district_wildlife_fur.png')+ints(1,2)+floats(0,0,1,1,0))
        brush = chunk('BRUS',ints(1)+string('Coat')+floats(1,1,1,1,0)+ints(1,0,0))
        def build_bone(name):
            parent,p = self.joints[name]
            local = p-self.joints[parent][1] if parent else p
            binds = chunk('BONE',b''.join(ints(n)+floats(1) for n in self.weights[name]))
            moving = parent is None
            keys=[]
            for frame, clip, t in clip_frames():
                rotation, shift = pose(self.species, name, clip, t)
                key = ints(frame+1)
                if moving:
                    key += floats(*(local+shift))
                keys.append(key+floats(*quat(*rotation)))
            children = b''.join(build_bone(child) for child,(par,_) in self.joints.items() if par==name)
            return chunk('NODE',string(name)+floats(*local,1,1,1,1,0,0,0)+binds+chunk('KEYS',ints(5 if moving else 4)+b''.join(keys))+children)
        model=chunk('NODE',string(self.species)+floats(0,0,0,1,1,1,1,0,0,0)+mesh+chunk('ANIM',ints(0,LAST_FRAME+1)+floats(24))+build_bone('Body'))
        (ROOT/'models'/('district_wildlife_'+self.species+'.b3d')).write_bytes(chunk('BB3D',ints(1)+tex+brush+model))
        assert sorted(v for group in self.weights.values() for v in group) == list(range(len(self.vertices)))
        print(self.species, len(self.vertices),'vertices',len(self.faces),'triangles',len(self.joints),'joints')


def coat_leg(animal,root,upper,knee,ankle,foot,thigh_width,shin_width,material,dark,hoof):
    upperbone=animal.bone(root,'Body',upper)
    lowerbone=animal.bone(root+'Shank',upperbone,knee)
    up=np.array(upper); kn=np.array(knee); an=np.array(ankle); ft=np.array(foot)
    def ring(p,x,y):return (*p,x,y)
    animal.sweep(upperbone,material,[
        ring(up+(.0,.15,.0),thigh_width*.65,thigh_width*.9),
        ring(up*.75+kn*.25,thigh_width,thigh_width*1.22),
        ring(up*.35+kn*.65,thigh_width*.58,thigh_width*.72),
        ring(kn,shin_width*1.25,shin_width*1.3)],10)
    animal.sweep(lowerbone,dark,[ring(kn,shin_width*1.36,shin_width*1.46),
        ring(kn*.46+an*.54,shin_width*.76,shin_width*.88),ring(an,shin_width*.9,shin_width),
        ring(ft+(.0,.20,-.16),shin_width*.82,shin_width)],9)
    animal.egg(lowerbone,hoof,ft,(shin_width*1.12, max(.16,shin_width*.68),shin_width*1.95),9)


def deer():
    a=Animal('deer')
    a.bone('Body',None,(0,9.4,0))
    head=a.bone('Neck','Body',(0,10.4,4.4))
    tail=a.bone('Tail','Body',(0,10.0,-6.2))
    a.sweep('Body','deer',[(0,9.4,-7.6,.66,1.06),(0,9.5,-6.7,2.07,2.32),(0,9.6,-5.1,2.53,2.7),
        (0,9.66,-2.3,2.60,2.46),(0,9.54,1.4,2.62,2.54),(0,9.64,4.2,2.74,2.95),(0,10.1,5.9,1.66,2.28),(0,10.2,6.5,.75,1.28)],16)
    a.sweep(head,'chest',[(0,9.25,4.6,1.85,2.06),(0,10.5,5,2.05,2.23),(0,12.1,5.65,1.68,1.80),(0,13.5,6.35,1.08,1.19),(0,14.43,7.12,.86,1.01)],14)
    a.sweep(head,'deer',[(0,14.88,6.05,.58,.72),(0,14.98,6.74,1.03,1.08),(0,14.86,7.75,1.05,1.04),(0,14.51,8.66,.81,.80),(0,14.08,9.52,.59,.58),(0,13.86,10.05,.43,.4)],14)
    a.egg(head,'nose',(0,13.91,10.05),(.53,.36,.39))
    a.sweep(tail,'rump',[(0,9.96,-6.55,.64,.62),(0,9.57,-7.32,.70,.69),(0,8.92,-7.68,.51,.50),(0,8.35,-7.85,.13,.13)],10)
    for side,sg in [('Left',-1),('Right',1)]:
        a.egg(head,'legs',(sg*.88,15.12,7.90),(.24,.27,.28),10)
        a.egg(head,'eye',(sg*1.058,15.14,7.96),(.12,.16,.16),10)
        a.sweep(head,'deer',[(sg*.58,15.23,6.63,.28,.28),(sg*1.28,15.68,6.22,.53,.64),
            (sg*1.93,16.06,5.99,.43,.54),(sg*2.51,16.43,5.94,.045,.06)],10)
        a.sweep(head,'ear',[(sg*1.04,15.53,6.65,.13,.15),(sg*1.55,15.9,6.48,.28,.32),(sg*2.20,16.25,6.13,.05,.10)],8)
        # A brow tine and two rear tines branch from each curved beam.
        def beam(pts,material='antler'):
            a.sweep(head,material,[(x*sg,y,z,r,r) for x,y,z,r in pts],7)
        beam([(.62,15.64,6.80,.29),(.9,16.65,6.68,.29),(1.51,17.57,6.10,.25),(2.15,18.65,5.12,.20),(2.56,19.61,4.50,.14),(2.78,20.33,4.05,.045)])
        beam([(1.03,16.88,6.54,.21),(1.13,17.65,7.28,.16),(1.31,18.32,7.73,.045)],'antler_tip')
        beam([(1.77,18.02,5.72,.17),(2.06,18.91,6.23,.13),(2.17,19.60,6.51,.04)],'antler_tip')
        beam([(2.35,19.06,4.88,.13),(2.81,19.63,5.19,.095),(3.16,20.11,5.26,.04)],'antler_tip')
        x=sg*1.50
        coat_leg(a,'Fore'+side,(x,10.25,4.42),(x,5.60,4.11),(x,.80,4.07),(x,.27,4.45),.9,.36,'deer','legs','hoof')
        coat_leg(a,'Hind'+side,(x,10.40,-4.88),(x,5.90,-4.05),(x,3.51,-5.76),(x,.28,-5.12),1.26,.39,'deer','legs','hoof')
    a.write()
    return a


def fox():
    a=Animal('fox')
    a.bone('Body',None,(0,4.14,0))
    head=a.bone('Neck','Body',(0,4.40,2.12))
    tail=a.bone('Tail','Body',(0,4.18,-3.47))
    a.sweep('Body','fox',[(0,4.26,-4.1,.48,.63),(0,4.19,-3.45,1.04,1.14),(0,4.1,-2.25,1.25,1.30),
        (0,4.18,.1,1.10,1.05),(0,4.23,1.80,1.16,1.29),(0,4.45,2.65,.95,1.11),(0,4.47,3.10,.61,.75)],14)
    a.sweep(head,'foxlight',[(0,4.30,1.92,1.10,1.05),(0,4.82,2.64,1.07,1.13),(0,5.25,3.09,.74,.81)],14)
    a.sweep(head,'cream',[(0,4.02,2.85,.61,.35),(0,4.57,3.20,.73,.45),(0,5.15,3.49,.6,.43)],11)
    a.sweep(head,'fox',[(0,5.38,2.70,.51,.58),(0,5.56,3.38,.90,.91),(0,5.52,4.02,.86,.72),
        (0,5.30,4.52,.53,.48),(0,5.18,5.28,.28,.27)],14)
    a.egg(head,'nose',(0,5.22,5.29),(.28,.24,.22),10)
    a.sweep(tail,'fox',[(0,4.4,-3.55,.47,.51),(.22,4.05,-4.30,.58,.62),
        (.42,3.5,-5.52,.87,.91),(.4,3.18,-6.65,.94,.95),(.20,3.12,-7.62,.75,.71)],13)
    a.sweep(tail,'cream',[(.2,3.12,-7.61,.755,.72),(.04,3.22,-8.17,.53,.54),(-.13,3.55,-8.82,.055,.10)],13)
    for side,sg in [('Left',-1),('Right',1)]:
        a.sweep(head,'legs',[(sg*.52,6.02,3.26,.43,.44),(sg*.65,6.47,3.19,.40,.35),
            (sg*.82,7.14,3.18,.18,.17),(sg*.92,7.48,3.13,.032,.045)],9)
        a.sweep(head,'ear',[(sg*.62,6.31,3.53,.24,.12),(sg*.76,6.72,3.42,.16,.10),(sg*.85,7.06,3.31,.045,.05)],8)
        a.egg(head,'eye',(sg*.69,5.70,4.13),(.17,.14,.19),10)
        a.sweep(head,'cream',[(sg*.27,5.10,4.99,.105,.105),(sg*.51,5.13,4.50,.26,.18),
            (sg*.78,5.19,4.00,.30,.28),(sg*.87,5.12,3.52,.14,.24)],9)
        x=sg*.67
        coat_leg(a,'Fore'+side,(x,4.50,2.15),(x,2.18,2.2),(x,.46,2.14),(x,.18,2.42),.46,.22,'russet','paw','paw')
        coat_leg(a,'Hind'+side,(x,4.5,-2.78),(x,2.75,-2.31),(x,1.39,-3.19),(x,.18,-2.94),.63,.25,'fox','paw','paw')
    a.write()
    return a


if __name__=='__main__':
    atlas()
    deer()
    fox()
