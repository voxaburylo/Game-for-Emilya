"""Original low-poly menu models. Blender 4.3: blender -b -t 4 -P render.py -- [names].
Render transparent WebP once, never instantiate a renderer per button.
"""
import bpy
from mathutils import Vector
from math import pi, sin, cos
from pathlib import Path
import sys

b=bpy
ops=b.ops
ops.wm.read_factory_settings(use_empty=True)
sc=b.context.scene
sc.render.engine='CYCLES'
sc.cycles.samples=32
sc.cycles.max_bounces=4
sc.cycles.use_denoising=False
sc.render.film_transparent=True
sc.render.resolution_x=sc.render.resolution_y=192
sc.render.resolution_percentage=100
sc.render.image_settings.file_format='WEBP'
sc.render.image_settings.color_mode='RGBA'
sc.render.image_settings.quality=94
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.world=b.data.worlds.new('Sky')
sc.world.color=(.52,.56,.64)
out=Path(__file__).resolve().parents[2]/'ui'/'toys'
out.mkdir(exist_ok=True)
W='FFFAE3';Y='ffad13';G='54b935';D='225047';R='eb4220';T='018686';B='1386d8'
A='64ddf2';N='233454';C='ad5730';O='ed893d';P='fc7194';L='b5e63c';M='95afb8';S='ffda82'
def aim(obj):
    obj.rotation_euler=(-obj.location).to_track_quat('-Z','Y').to_euler()
ops.object.camera_add(location=(4.1,-9,4.1))
cam=b.context.object
sc.camera=cam
cam.data.type='ORTHO'
aim(cam)
for loc,energy,size,color in [((-3,-4,6),610,4,(1,.92,.78)),((3,-3,3),200,3,(.72,.86,1)),((2,3,4),500,3,(1,.91,.74))]:
    ops.object.light_add(type='AREA',location=loc)
    l=b.context.object
    aim(l)
    l.data.energy=energy
    l.data.shape='DISK'
    l.data.size=size
    l.data.color=color
def finish(c,r=0,rot=(0,0,0)):
    ob=b.context.object
    if c not in b.data.materials:
        m=b.data.materials.new(c)
        m.use_nodes=True
        base=m.node_tree.nodes.get('Principled BSDF')
        base.inputs['Base Color'].default_value=(*[(x/255)**2.2 for x in bytes.fromhex(c)],1)
        base.inputs['Roughness'].default_value=.35
        if c in (Y,M):base.inputs['Metallic'].default_value=.28
    ob.data.materials.append(b.data.materials[c])
    if r:
        mod=ob.modifiers.new('Edges','BEVEL')
        mod.width=r
        mod.segments=5
        ops.object.modifier_apply(modifier=mod.name)
        ob.modifiers.new('Normals','WEIGHTED_NORMAL')
    for f in ob.data.polygons:f.use_smooth=True
    ob.rotation_euler=rot
    return ob
def box(c,p,d,r=.06,rot=(0,0,0)):
    ops.mesh.primitive_cube_add(size=1,location=p)
    ob=b.context.object
    ob.scale=d
    ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(c,r,rot)
def ball(c,p,d,rot=(0,0,0)):
    ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=20,location=p)
    b.context.object.scale=d if isinstance(d,tuple) else (d,)*3
    return finish(c,0,rot)
def rod(c,a,z,r,end=None):
    x=Vector(z)-Vector(a)
    ops.mesh.primitive_cone_add(vertices=40,radius1=r,radius2=end if end!=None else r,depth=x.length,location=(Vector(a)+Vector(z))/2)
    return finish(c,min(r*.28,x.length*.32),x.to_track_quat('Z','Y').to_euler())
def hoop(c,p,r,w,rot=(pi/2,0,0)):
    ops.mesh.primitive_torus_add(location=p,major_radius=r,minor_radius=w,major_segments=48,minor_segments=12)
    return finish(c,0,rot)
def shape(c,p,points,y=.14,r=.025):
    n=len(points)
    mesh=b.data.meshes.new('Shape')
    mesh.from_pydata([(u,v,h) for v in (-y/2,y/2) for u,h in points],[],[tuple(range(n)),tuple(reversed(range(n,2*n)))]+[(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)])
    obj=b.data.objects.new('Shape',mesh)
    sc.collection.objects.link(obj)
    b.context.view_layer.objects.active=obj
    obj.location=p
    return finish(c,r)
def star(p,r,c=Y):
    shape(c,p,[(sin(i*pi/5)*r*(.54 if i%2 else 1),cos(i*pi/5)*r*(.54 if i%2 else 1)) for i in range(10)],r*.36,r*.083)
def leaf(x,y,z):
    for i in [-1,1]:ball(G if i<0 else L,(x+i*.105,y,z+.12),(.09,.055,.20),(0,i*.78,0))
def tomato(x,y,z):
    ball(R,(x,y,z),(.29,.27,.27))
    leaf(x,y,z+.18)
def carrot(x,y,z):
    rod('ff6614',(x,y,z-.43),(x,y,z+.19),.045,.205)
    ball(O,(x,y,z+.16),(.205,.205,.135))
    leaf(x,y,z+.26)
    for i in range(2):rod(C,(x-.07,y-.112-i*.048,z-.18+i*.18),(x+.035,y-.112-i*.048,z-.18+i*.18),.012)
def crate(c):
    box(C,(0,0,-.35),(1.48,.81,.49))
    for i in range(2):
        box(c,(0,0,-.53+i*.27),(1.6,.88,.25))
    for i in [-1,1]:
        box(O,(.62*i,-.46,-.385),(.15,.09,.60),.04)
        for j in (-.56,-.20):ball(C,(.62*i,-.511,j),.033)
def garden():
    crate('db7938')
    tomato(-.43,-.05,.025)
    carrot(.50,.03,.17)
    carrot(.24,.13,.25)
    ball(G,(-.015,0,.1),(.31,.33,.28))
    for i in [-1,1]:ball(L,(.11*i,-.19,.08),(.17,.105,.23),(0,.6*i,0))
def house():
    box('ffcf69',(0,0,-.205),(1.32,1.12,1.04),.085)
    shape('ffcf69',(0,0,.23),[(-.67,0),(.67,0),(0,.56)],1.11,.04)
    box(C,(0,0,-.72),(1.49,1.23,.15))
    box(T,(-.29,-.58,-.355),(.39,.09,.67))
    ball(Y,(-.18,-.64,-.37),.046)
    for i in [-1,1]:
        box(R,(.4*i,0,.52),(1.1,1.43,.19),.075,(0,.62*i,0))
    box(C,(.43,.19,.65),(.23,.25,.55))
    box(R,(.43,.19,.95),(.3,.31,.13))
    for x,y in [(.265,-.57),(.66,-.05)]:
        ob=box(W,(x,y,-.235),(.44,.10,.44))
        glass=box(B,(x,y-.05 if y<-.1 else y,-.235),(.326,.07,.33))
        if x>.6:
            ob.rotation_euler.z=glass.rotation_euler.z=pi/2
            glass.location.x+=.05
        else:box(W,(x,-.66,-.235),(.047,.04,.34))
    ball(G,(.60,-.55,-.573),(.24,.22,.21))
def chair():
    for i in [-1,1]:
        for j in [-1,1]:rod(C,(.55*i,.45*j,-.71),(.48*i,.4*j,-.38),.073,.093)
    box(T,(0,0,-.32),(1.4,1.2,.41),.16)
    box(T,(0,.37,.18),(1.51,.59,1.19),.26,(-.1,0,0))
    box('35b8a7',(0,-.17,-.09),(1.15,.92,.29),.14)
    for i in [-1,1]:box('18a999',(.62*i,-.15,.025),(.39,1.1,.68),.188)
    box(Y,(-.135,-.104,.275),(.57,.30,.53),.14,(-.27,-.15,.1))
    ball(O,(-.135,-.264,.285),.05)
def bag():
    hoop(C,(0,0,.6),.21,.065)
    box('14769b',(0,0,0),(1.22,.73,1.49),.30)
    box('239fbc',(0,-.18,.31),(1.19,.54,.78),.21)
    box(C,(0,-.35,-.32),(1.04,.37,.61),.14)
    box(O,(0,-.42,-.36),(.97,.33,.46),.125)
    for i in [-1,1]:
        box(T,(.59*i,0,-.286),(.29,.51,.61),.124)
        box(C,(.36*i,-.444,.26),(.133,.08,.66))
        box(Y,(.36*i,-.475,.11),(.186,.095,.163),.035)
        box(C,(.36*i,-.533,.11),(.1,.02,.063))
    star((0,-.611,-.33),.137,S)
def tools():
    for i in [-1,1]:box(R,(.66*i,0,-.245),(.15,.8,.87))
    rod(C,(-.73,.15,.236),(.73,.15,.236),.09)
    rod(O,(-.13,-.03,-.28),(-.54,-.065,.67),.072)
    hoop(T,(-.55,-.08,.67),.177,.058,(pi/2,-.4,0))
    box(M,(.41,.02,.47),(.55,.27,.29),.065,(0,.44,0))
    rod(C,(.03,.02,-.34),(.41,.02,.47),.088)
    box(R,(0,0,-.39),(1.65,.93,.63),.108)
    box('9d251b',(0,-.48,-.35),(1.42,.045,.052))
    box(Y,(0,-.498,-.35),(.294,.064,.25))
def hen():
    ball(W,(0,0,-.19),(.68,.53,.59))
    ball(W,(-.32,-.25,.26),(.457,.42,.485))
    for i in [-1,1]:
        ball(N,(-.32+i*.20,-.633,.31),.057)
        ball(W,(-.303+i*.2,-.675,.335),.018)
        ball(P,(-.32+i*.28,-.58,.205),(.061,.03,.044))
        ball(Y,(i*.24,-.2,-.73),(.19,.21,.08))
    for i in range(3):ball(R,(-.32,.12*i-.362,.69+.06*(i%2)),(.101,.123,.19))
    ball(Y,(-.32,-.696,.165),(.157,.174,.087))
    ball(R,(-.34,-.629,.03),(.107,.069,.127))
    ball('ffda90',(.471,-.292,-.21),(.29,.24,.35),(0,.76,0))
    for i in range(2):ball(O,(.46,.23,.075+i*.14),(.16,.14,.36),(0,.89-i*.33,0))
def book():
    box('844522',(0,0,0),(1.35,.404,1.61),.133)
    box(W,(.037,-.016,0),(1.26,.32,1.54))
    for i in [-1,1]:box(T,(0,i*.19,0),(1.34,.131,1.645),.057)
    box('175658',(-.553,0,0),(.25,.54,1.66),.12)
    star((.086,-.288,.114),.423)
    for i in range(2):box(S,(.09,-.27,-.383-i*.127),(.63-i*.22,.046,.053))
    shape(R,(.35,-.03,-.77),[(-.104,-.234),(0,-.145),(.104,-.234),(.104,.143),(-.104,.143)],.064)
def gear():
    hoop('6995af',(0,0,0),.51,.211)
    for i in range(8):
        a=pi*i/4
        box('6995af',(.66*sin(a),0,.66*cos(a)),(.315,.38,.36),.069,(0,a,0))
    hoop(S,(0,-.163,0),.34,.077)
def apple():
    for i in [-1,1]:ball(R,(i*.189,0,-.13),(.498,.569,.593),(0,i*.24,0))
    rod(C,(0,0,.25),(.052,0,.78),.067)
    ball(G,(.244,0,.63),(.31,.107,.169),(0,-.32,0))
def heart():
    for i in [-1,1]:ball(R,(.30*i,0,.207),(.417,.287,.40))
    shape(R,(0,0,0),[(-.665,0),(0,-.704),(.665,0),(0,.355)],.453,.151)
    box(W,(0,-.327,.133),(.43,.087,.141))
    box(W,(0,-.327,.133),(.142,.087,.43))
def soap():
    box('1383bc',(0,0,-.255),(1.44,1.0,.497),.231)
    box(A,(0,0,-.158),(1.385,.958,.44),.206)
    for x,y,z,r in [(-.41,-.15,.092,.27),(-.17,.1,.184,.35),(.28,.02,.103,.211),(.43,.06,.566,.185),(-.51,.01,.64,.102)]:
        ball('defbfd',(x,y,z),r)
        ball(W,(x-.22*r,y-.85*r,z+.4*r),r*.18)
def toilet():
    box('a1c8dc',(0,.28,.16),(.96,.365,1.12),.146)
    box(W,(0,.28,.74),(1.05,.447,.14))
    box(M,(.246,.272,.837),(.21,.119,.052))
    box('e2f6ff',(0,-.003,-.55),(.697,.83,.40),.14)
    ball(W,(0,-.24,-.253),(.56,.599,.38))
    ball(B,(0,-.21,-.01),(.45,.48,.09))
    hoop('71b3da',(0,-.25,.002),.474,.113,(0,0,0))
def sleep():
    box('317ed2',(0,0,-.25),(1.536,1.04,.59),.282)
    box('8fe3f6',(0,0,-.119),(1.525,1.04,.52),.251)
    star((-.21,-.187,.325),.438,Y)
    star((.436,-.122,.59),.191,S)
def phone():
    box(D,(0,0,0),(1,.256,1.77),.116)
    box(A,(0,-.129,.021),(.861,.084,1.451),.042)
    for i in range(2):
        for j,c in enumerate([Y,R,T] if i else [P,W,G]):
            box(c,(.33*i-.165,-.206,.396-.362*j),(.264,.109,.268),.053)
    box(D,(0,-.175,.65),(.27,.021,.065))
    ball(W,(0,-.13,-.796),.047)
def map_pin():
    box(G,(0,0,-.55),(1.59,1.35,.22))
    box('b6e063',(0,0,-.45),(1.57,1.33,.13))
    box(A,(0,0,-.36),(.33,1.37,.06),.027,(0,0,.31))
    hoop(R,(0,0,.401),.305,.141)
    shape(R,(0,0,.026),[(-.37,.153),(0,-.399),(.37,.153)],.221,.04)
    for i in [-1,1]:
        rod(G,(i*.536,-.06*i,-.36),(i*.536,-.06*i,.14),.193,.01)
def save():
    ball('38ac62',(0,0,0),(.772,.315,.772))
    hoop('1e7448',(0,.086,0),.669,.121)
    for a,z in [((-.369,-.309,0),(-.083,-.332,-.254)),((-.083,-.332,-.254),(.397,-.308,.299))]:
        rod(W,a,z,.093)
        for k in (a,z):ball(W,k,.093)
def skills():
    star((0,0,0),.884)
    for i in [-1,1]:ball(N,(i*.16,-.17,.036),.049)
    for i in range(9):ball(C,((i-4)*.026,-.166,-.138+.004*(i-4)**2),.022)
def bin():
    box(T,(0,0,-.046),(1.107,1.041,1.182),.17)
    box('259759',(0,0,.563),(1.28,1.14,.154))
    for i in [-1,0,1]:box('47bc94',(i*.257,-.532,-.066),(.085,.05,.705))
    box(T,(0,0,.684),(.485,.242,.13))
def spade():
    rod(C,(0,0,-.49),(0,0,.538),.083)
    hoop(R,(0,0,.637),.217,.077)
    shape(M,(0,0,-.336),[(-.374,.209),(-.339,-.2),(0,-.553),(.339,-.2),(.374,.209)],.14,.068)
    rod('637a89',(0,-.09,-.632),(0,-.09,-.014),.069,.093)
def water():
    rod(T,(0,0,-.46),(0,0,.26),.428,.397)
    hoop(A,(0,0,.292),.322,.072)
    hoop(T,(.466,0,.001),.292,.061)
    rod('19b3bf',(-.24,0,-.257),(-.915,0,.32),.149,.066)
    rod(Y,(-.876,0,.28),(-1.04,0,.431),.078,.195)
def chest():
    box(C,(0,0,-.172),(1.456,.937,.844),.107)
    box(O,(0,0,.28),(1.47,.948,.52),.154)
    for i in [-1,1]:box(Y,(.504*i,0,-.012),(.143,1.009,1.18))
    box('7b3b24',(0,-.474,.08),(1.394,.078,.067))
    box(Y,(0,-.511,.07),(.305,.086,.32))
    ball(C,(0,-.553,.053),.059)
def egg():
    for i in [-1,0,1]:ball('fff3cd' if i else 'ffc474',(.392*i,.275*abs(i),.076),(.318,.318,.448))
    box('c38e5c',(0,0,-.276),(1.465,.916,.44),.198)
    hoop(O,(0,0,-.084),.50,.082,(0,0,0)).scale.x=1.359
def fish():
    ball(B,(0,0,0),(.691,.32,.443))
    ball(A,(0,-.029,-.139),(.587,.32,.33))
    shape(Y,(.76,0,0),[(-.334,0),(.25,-.399),(.25,.399)],.222,.072)
    ball(O,(.102,0,.365),(.244,.092,.177))
    ball(W,(-.344,-.286,.047),.146)
    ball(N,(-.367,-.406,.047),.077)
    ball(Y,(.132,-.283,-.126),(.201,.116,.116),(0,-.32,0))
def dish():
    rod('3789a1',(0,0,-.486),(0,0,0),.381,.742)
    hoop(W,(0,0,.01),.71,.052,(0,0,0))
    ball(Y,(0,0,0),(.694,.694,.141))
    tomato(-.293,-.1,.141)
    box(O,(.179,.158,.194),(.397,.523,.321),.085,(.05,.2,-.25))
    leaf(.28,-.27,.115)
def logs():
    for x,z in [(-.349,-.276),(.344,-.276),(0,.29)]:
        rod(C,(x,.6,z),(x,-.612,z),.348)
        rod(S,(x,-.622,z),(x,-.68,z),.283)
        hoop(O,(x,-.689,z),.162,.016)
def seeds():
    box('ffe294',(0,0,0),(1.146,.439,1.362),.149)
    for i in [-1,1]:box(O,(0,0,.64*i),(1.21,.484,.159))
    rod(D,(0,-.249,-.337),(0,-.249,.089),.044)
    for i in [-1,1]:ball(G,(.163*i,-.26,.127),(.148,.068,.26),(0,i*.924,0))
def tackle():
    rod(T,(0,0,-.65),(0,0,.22),.491,.68)
    hoop(A,(0,0,.235),.658,.044,(0,0,0))
    rod('1c648b',(0,0,.19),(0,0,.226),.623)
    hoop(M,(0,0,.157),.673,.035)
    rod(W,(.223,0,.222),(.33,0,.864),.047)
    ball(R,(.28,0,.531),(.134,.134,.20),(0,.162,0))
def axe():
    rod(C,(-.33,0,-.76),(.245,0,.688),.106)
    shape(M,(0,0,.294),[(-.746,-.20),(.442,-.069),(.442,.37),(-.514,.51)],.274,.055)
    box(O,(-.262,0,-.58),(.26,.245,.529),.117,(0,.38,0))
def rod_shop():
    rod(C,(-.6,0,-.797),(.129,0,.902),.091,.036)
    rod(Y,(-.606,0,-.812),(-.359,0,-.222),.124)
    hoop(T,(-.2,0,-.334),.15,.084)
    rod(D,(.128,0,.885),(.51,0,.027),.019)
    rod(W,(.522,0,-.611),(.522,0,.134),.048)
    ball(R,(.52,0,-.214),(.157,.157,.236))
def vehicle(filename):
    b.ops.import_scene.gltf(filepath=str(out.parents[1]/'walk'/'models'/'ride'/filename))
    for obj in b.context.selected_objects:
        if obj.parent is None:obj.rotation_euler.z+=pi*.08
def bike():vehicle('bike.glb')
def scooter():vehicle('scooter.glb')
def joystick():
    box(N,(0,0,-.56),(1.55,1.27,.45),.2)
    box(T,(0,0,-.4),(1.52,1.25,.27),.13)
    rod(W,(-.16,0,-.32),(-.16,0,-.17),.39,.32)
    rod(N,(-.16,0,-.2),(-.16,0,.02),.31,.2)
    rod(M,(-.16,0,0),(0,0,.61),.115)
    ball(R,(0,0,.63),.415)
    rod(Y,(.48,-.31,-.29),(.48,-.31,-.12),.16)
def camera():
    box(N,(0,0,0),(1.88,.66,1.18),.18)
    box(Y,(0,-.02,.26),(1.89,.68,.57),.14)
    box(N,(.1,.01,.56),(.8,.52,.38),.11)
    box(W,(.1,-.25,.6),(.48,.09,.15))
    rod(R,(-.61,0,.5),(-.61,0,.67),.16)
    for i,(c,r) in enumerate([(M,.56),(N,.48),(T,.38),(B,.32)]):
        rod(c,(.1,-.25,-.035),(.1,-.49-i*.085,-.035),r)
    ball(A,(-.02,-.75,.08),.093)
def coin(x,y,z,r):
    rod(Y,(x,y+.065,z),(x,y-.065,z),r)
    hoop(S,(x,y-.068,z),r*.84,r*.062)
    star((x,y-.074,z),r*.64,O)
def coins():
    for x,y,n in [(.34,.22,5),(-.42,.0,3)]:
        for i in range(n):
            z=-.6+i*.23
            rod(Y,(x,y,z),(x,y,z+.22),.56)
            hoop(S,(x,y,z+.15),.54,.025,(0,0,0))
    coin(.04,-.63,-.09,.59)
def wallet():
    box(C,(0,.24,0),(1.93,.28,1.36),.14)
    for i in (-1,1):
        box(G if i<0 else L,(0,.02-i*.05,.51),(1.56,.08,.81),.035,(0,i*.18,0))
    box('b34321',(0,-.04,-.05),(1.97,.51,1.32),.16)
    box(O,(0,-.31,-.03),(1.93,.24,1.24),.12)
    box(C,(.7,-.39,.03),(.71,.25,.47),.12)
    rod(Y,(.57,-.45,.03),(.57,-.59,.03),.145)
    coin(-.55,-.51,-.33,.46)
def piggy():
    ball(P,(0,0,-.1),(.85,.64,.66))
    for i in (-1,1):
        for j in (-1,1):box(P,(i*.45,j*.28,-.67),(.26,.23,.36),.108)
        ball(P,(i*.45,-.27,.35),(.19,.14,.31),(0,i*.38,0))
        ball(N,(i*.29,-.59,.05),.069)
        if i<0:ball('ffb3a5',(0,-.635,-.17),(.31,.13,.19))
        ball('922842',(i*.103,-.756,-.17),(.043,.027,.067))
    hoop(P,(.88,.04,.03),.12,.045)
    box(C,(0,.04,.53),(.6,.12,.06))
    coin(0,.03,.89,.36)
def medal():
    for i,c in [(-1,B),(1,R)]:box(c,(i*.26,.16,.52),(.41,.18,1.13),.05,(0,i*.45,0))
    coin(0,-.06,-.32,.72)
def help():
    box(T,(0,0,.1),(1.78,.58,1.57),.285)
    shape(T,(-.39,0,-.58),[(-.19,.18),(-.25,-.44),(.38,.13)],.38,.09)
    arc=[(.31*cos(t),.34+.31*sin(t)) for t in [pi-i*.14 for i in range(31)]]+[(0,-.06),(0,-.12)]
    for (x,z),(u,v) in zip(arc,arc[1:]):
        rod(W,(x,-.29,z),(u,-.29,v),.095)
        ball(W,(u,-.29,v),.095)
    ball(W,(0,-.29,-.376),.128)
def market():
    box(O,(0,0,-.51),(1.76,.84,.73))
    for x in (-.74,.74):box(C,(x,.23,.18),(.14,.14,1.31))
    box(S,(0,0,-.24),(1.96,.98,.19))
    for i in range(-2,3):
        col=R if i%2==0 else W
        box(col,(i*.391,0,.71),(.4,1.22,.15),.04,(.32,0,0))
        ball(col,(i*.391,-.53,.49),(.197,.108,.211))
        ball([G,R,Y][i%3],(i*.31,-.21,.01),.167)
def flag():
    rod(G,(0,0,-.88),(0,0,-.57),.79,.48)
    rod(W,(-.41,0,-.65),(-.41,0,1.03),.079)
    ball(Y,(-.41,0,1.01),.127)
    shape(R,(-.38,0,.38),[(0,-.5),(1.41,0),(0,.5)],.18,.043)
    star((.43-.38,-.11,.37),.242,W)
def paw():
    ball(O,(0,0,-.25),(.62,.26,.48))
    for i in range(4):
        t=(i-1.5)*.66
        ball(C,(.76*sin(t),0,.8*cos(t)-.1),(.212,.21,.273),(0,t*.67,0))
def tractor():
    box(G,(0,0,-.16),(1.94,.92,.76),.18)
    box(A,(-.45,0,.54),(.79,.91,.9),.11)
    box(G,(-.45,0,1),(.99,1.1,.19))
    box(D,(.94,0,-.09),(.1,.65,.37))
    rod(N,(.5,.11,.14),(.5,.11,.79),.086)
    for j in (-1,1):
        for x,r in [(-.61,.59),(.72,.41)]:
            z=-.9+r
            for c,d,s in [(N,.78,1),(Y,.82,.59),(O,.85,.22)]:
                rod(c,(x,j*.38,z),(x,d*j,z),r*s)
        ball(Y,(.91,j*.33,.11),.125)
def ball_game():
    ball(O,(0,0,0),.85)
    for i in range(3):hoop(N,(0,0,0),.836,.031,(pi/2,i*pi/3,pi/2))
    hoop(N,(0,0,0),.837,.031,(0,0,0))
def mail():
    box(S,(0,0,0),(1.87,.38,1.29),.15)
    shape(W,(0,-.18,.27),[(-.91,.37),(0,-.52),(.91,.37)],.12,.04)
    rod(R,(0,-.24,-.17),(0,-.39,-.17),.25)
    star((0,-.4,-.17),.178,W)
def school():
    box(S,(0,0,-.16),(2,.81,1.31))
    box(R,(0,0,.51),(2.18,.94,.22))
    box(W,(0,-.32,.08),(.92,.44,1.82))
    shape(R,(0,-.32,.9),[(-.73,-.17),(.73,-.17),(0,.43)],.72)
    box(T,(0,-.57,-.41),(.56,.12,.84))
    rod(Y,(0,-.56,.44),(0,-.68,.44),.282)
    star((0,-.7,.44),.21,W)
    for i in (-1,1):
        for z in (-.45,.12):box(B,(i*.734,-.41,z),(.323,.08,.38))
def service(c):
    box(c,(0,0,-.19),(2.11,.98,.69),.19)
    box(c,(-.26,0,.32),(1.61,.98,.9),.14)
    box(A,(.32,0,.32),(.53,1,.59),.09)
    box(R,(.11,0,.81),(.36,.37,.19))
    for j in (-1,1):
        ball(Y,(1,j*.27,-.14),.119)
        for x in (-.633,.64):
            rod(N,(x,j*.31,-.47),(x,j*.62,-.47),.346)
            rod(M,(x,j*.54,-.47),(x,j*.65,-.47),.178)
def ambulance():
    service(W)
    for i in (0,pi/2):box(R,(-.55,-.53,.18),(.195,.08,.658),.04,(0,i,0))
def police():
    service(B)
    star((-.51,-.56,.18),.41,Y)
def firetruck():
    service(R)
    for z in (.02,.51):box(W,(-.56,-.55,z),(1.06,.099,.105))
    for i in range(4):box(M,(-.98+i*.26,-.55,.26),(.08,.08,.51))
def loader():
    tractor()
    for obj in sc.objects:
        if obj.type=='MESH' and obj.active_material.name==G:obj.active_material=b.data.materials[Y]
    for j in (-1,1):
        rod(Y,(-.3,j*.6,.35),(1.52,j*.6,-.52),.095)
        rod(M,(.04,j*.57,-.42),(1.16,j*.63,-.35),.074)
    box(N,(1.76,0,-.75),(.81,1.67,.19))
    box(N,(1.47,0,-.49),(.22,1.67,.78),.05,(0,-.28,0))
    for j in (-1,1):box(N,(1.76,j*.78,-.57),(.78,.09,.39))
def trailer():
    box(N,(.6,0,-.38),(2.35,.16,.16))
    box(G,(0,0,-.15),(2.1,1.32,.28))
    for j in (-1,1):
        box(G,(j*.94,0,.29),(.19,1.31,.83))
        for i in range(3):box(G,(0,j*.61,.03+i*.26),(2.13,.13,.25))
        for x in (-.71,.71):box(D,(x,j*.71,.29),(.11,.1,.84))
        rod(N,(0,j*.36,-.48),(0,j*.82,-.48),.43)
        rod(Y,(0,j*.81,-.48),(0,j*.85,-.48),.238)
def blade():
    for i in range(7):
        a=(i-3)*.215
        box(O,(0,cos(a)-1,sin(a)),(2.09,.24,.25),.017,(-a,0,0))
    box(M,(0,-.34,-.62),(2.13,.14,.25))
    for x in range(-2,3):ball(N,(x*.4,-.421,-.61),.058)
    for j in (-1,1):box(D,(j*.69,.32,.03),(.16,.97,.17))
def pet(cat):
    c=O if cat else C
    ball(c,(0,0,0),(.8,.61,.72))
    for j in (-1,1):
        if cat:
            shape(c,(j*.47,-.05,.61),[(-.287,-.23),(.287,-.23),(j*.174,.47)],.36,.076)
            shape(P,(j*.47,-.25,.63),[(-.14,-.12),(.14,-.12),(j*.13,.235)],.06)
        else:ball('753b22',(j*.68,-.02,.18),(.26,.32,.55),(0,-j*.39,0))
        ball(N,(j*.31,-.562,.072),.098)
        ball(W,(j*.31,-.643,.114),.033)
        ball(W,(j*.149,-.56,-.22),(.233,.18,.188))
    ball(N,(0,-.745,-.128),(.149,.074,.101))
def cat():pet(True)
def dog():pet(False)
def food():
    rod(R,(0,0,-.6),(0,0,-.04),.97,.77)
    hoop(W,(0,0,-.02),.76,.054,(0,0,0))
    for r,n in [(.57,10),(.32,6),(0,1)]:
        for i in range(n):
            a=i*2*pi/n
            ball(C if i%2 else O,(r*cos(a),r*sin(a),.365-r*.57),.179)
    star((0,-.883,-.31),.246,W)
def abacus():
    for i in [-1,1]:
        box(O,(i*.9,0,.0),(.18,.24,1.77))
        box(C,(i*.9,0,-.83),(.38,.66,.2))
    for j in range(4):
        z=.59-j*.365
        rod(M,(-.95,0,z),(.95,0,z),.036)
        for i in range(5):ball([R,Y,T,B][j],(-.7+i*.23+(.47 if i>j else 0),0,z),(.112,.175,.171))
def music():
    box(T,(0,0,.64),(1.33,.23,.39),.071,(0,-.239,0))
    for i in [-1,1]:
        box(B,(i*.559,0,.0+i*.14),(.2,.213,1.27))
        ball(B,(i*.559-.227,-.01,-.575+i*.14),(.397,.275,.287),(0,-.5,0))
    star((-.92,-.135,.53),.32,Y)
# Conversation choices. The smiling faces face the menu camera.
def toast_face(laughing):
    old=set(sc.objects)
    ball('ffb414',(0,0,0),.91)
    for i in (-1,1):
        x=.367*i
        if laughing:
            for j in (-1,1):
                a=(x-.16*i,-.84,.22)
                z=(x+.118*i,-.702,.21+j*.143)
                rod('572518',a,z,.066)
                ball('572518',z,.066)
                ball('572518',a,.066)
        else:
            ball('522520',(x,-.795,.206),(.091,.068,.153))
            ball(W,(x-.016,-.855,.25),.032)
        ball('f67b3d',(i*.625,-.643,-.085),(.119,.037,.07),(0,0,i*.64))
    if laughing:
        shape('692419',(0,-.864,-.04),[(-.46,.01),(-.36,-.308),(-.214,-.48),(0,-.533),(.214,-.48),(.36,-.308),(.46,.01)],.117,.048)
        box(W,(0,-.935,-.13),(.767,.074,.135),.056)
        ball('fa4d58',(0,-.93,-.434),(.219,.046,.104))
    else:
        for i in range(-9,10):
            u=i/9
            ball('713521',(.408*u,-.849+.061*u*u,-.326+.19*u*u),.053)
    b.context.view_layer.update()
    for obj in set(sc.objects)-old:
        from mathutils import Matrix
        obj.matrix_world=Matrix.Rotation(.36,4,'Z')@Matrix.Rotation(-.275,4,'X')@obj.matrix_world
def laugh():toast_face(True)
def grin():toast_face(False)
def chat():
    for i,c in [(1,Y),(-1,T)]:
        x=.333*i;y=.346*i;z=.26*i
        box(c,(x,y,z),(1.58,.48,1.156),.225)
        shape(c,(x+i*.33,y,z-.49),[(i*.21,.15),(i*.32,-.45),(-i*.42,.12)],.279,.08)
        for a in (-1,0,1):ball(W,(x+a*.398,y-.242,z),.137)
def cheer():
    for i in [-1,1]:
        ball('fa3d53',(.30*i,0,.315),(.421,.321,.42))
        ball('ffbd67',(.496*i,-.19,-.29),(.209,.21,.51),(0,i*.9,0))
        ball('ffdb84',(.741*i,-.164,-.038),(.133,.16,.336),(0,i*.306,0))
        box(T,(.304*i,-.05,-.718),(.483,.47,.295),.078,(0,.62*i,0))
    shape('fa3d53',(0,0,.085),[(-.677,0),(0,-.704),(.677,0),(0,.36)],.453,.151)
    ball(W,(-.397,-.30,.49),(.115,.037,.061),(0,-.51,0))
def wave():
    box(T,(0,.03,-.748),(.95,.551,.456),.158)
    ball('ffbe51',(0,0,-.14),(.578,.28,.594))
    for i in range(4):
        x=-.405+i*.265
        a=(x*.939,0,.033);z=(x*1.22,0,[.637,.882,.941,.786][i])
        rod('ffbe51',a,z,.146,.127);ball('ffbe51',z,.129)
    rod('ffbe51',(-.358,-.047,-.283),(-.885,-.029,.216),.217,.145)
    ball('ffbe51',(-.886,-.029,.218),.147)
    star((.89,0,.375),.265,Y)
def bouquet():
    for x,z,c in [(-.49,.23,R),(.54,.31,Y),(0,.825,P)]:
        rod(G,(0,0,-1),(x,0,z),.052)
        for i in range(6):
            a=i*pi/3
            ball(c,(x+.269*cos(a),0,z+.269*sin(a)),(.19,.115,.194))
        ball('ffda43',(x,-.139,z),.202)
    for i in (-1,1):ball(G,(.32*i,0,-.347),(.137,.083,.345),(0,i*.74,0))
    box(T,(0,-.019,-.661),(.345,.265,.23))
    for i in (-1,1):ball(R,(.15*i,-.147,-.615),(.22,.123,.123),(0,-i*.36,0))
def stars():
    star((.038,0,0),.969)
    star((.895,-.135,.608),.379,R)
    star((-.75,0,-.594),.28,T)
    for i in (-1,1):ball(N,(.042+.205*i,-.183,.061),(.049,.037,.083))
    for i in range(-4,5):ball(C,(i*.029+.042,-.183,-.104+.004*i*i),.026)
def blocks():
    box(R,(-.44,0,-.43),(.85,.86,.843),.129)
    box(T,(.44,0,-.43),(.85,.86,.843),.129)
    box(Y,(0,0,.44),(.85,.86,.843),.129)
    star((-.45,-.44,-.43),.311,W)
    rod(W,(.45,-.421,-.43),(.45,-.49,-.43),.224)
    box(W,(0,-.441,.44),(.387,.086,.387),.062)
def pencil():
    for j,c in [(-1,R),(0,T),(1,Y)]:
        x=j*.51
        rod(c,(x,0,-.87),(x,0,.51),.253)
        rod(S,(x,0,.51),(x,0,.853),.253,.089)
        rod(c,(x,0,.853),(x,0,1.02),.089,.022)
        rod(W,(x,0,-.76),(x,0,-.63),.262)
names='laugh chat cheer wave bouquet stars grin blocks pencil abacus music loader trailer blade cat dog food joystick camera wallet piggy coins medal help market flag paw tractor ball_game mail school ambulance police firetruck tackle rod_shop axe bike scooter house chair garden tools bag hen book chest gear apple soap toilet sleep skills heart phone map_pin save bin spade water egg fish dish logs seeds'.split()
selection=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
for name in selection or names:
    assert name in names
    for ob in list(sc.objects):
        if ob.type=='MESH':b.data.objects.remove(ob,do_unlink=True)
    globals()[name]()
    b.context.view_layer.update()
    inv=cam.matrix_world.inverted()
    corners=[inv@obj.matrix_world@Vector(v.co) for obj in sc.objects if obj.type=='MESH' for v in obj.data.vertices]
    bounds=[(min(p[i] for p in corners),max(p[i] for p in corners)) for i in range(2)]
    cam.data.ortho_scale=max(hi-lo for lo,hi in bounds)*1.09
    cam.data.shift_x,cam.data.shift_y=[(lo+hi)/2/cam.data.ortho_scale for lo,hi in bounds]
    sc.render.filepath=str(out/(name+'.webp'))
    ops.render.render(write_still=True)
