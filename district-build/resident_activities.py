"""Water locomotion and the articulated right-hand grip in MakeHuman rest space."""
import math
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.spatial.transform import Rotation

from resident_gait import aim, ground_pose, unit


def palm(at):
    # Knuckles run along the handle from pinky toward index. Orient the palm
    # normal towards the thumb pad, so the fingers curl into the gripping side.
    axis=unit(at('index1r')-at('pinky1r'))
    middle=at('middle1r')
    toward_tips=unit(at('middle3r')-middle)
    normal=unit(np.cross(axis,toward_tips))
    if np.dot(normal,at('thumb3r')-middle)<0:normal=-normal
    return axis,normal,toward_tips


def add_grip_markers(points,skeleton,index):
    at=lambda key:points[index[key]]
    axis,normal,tips=palm(at)
    width=np.linalg.norm(at('index1r')-at('pinky1r'))
    center=(at('middle1r')+at('ring1r'))*.5+width*(-.04*tips+.32*normal)
    skeleton.extend([('rodgripr','handr',None),('rodguider','handr',None),('toolright','handr',None),('seedr','index3r',None)])
    index_pad=at('index3r')+.78*(at('index3r')-at('index2r'))
    return np.vstack([points,center,center+axis*.16,center+normal*.12,index_pad])


def unit_blend(start,end,t):
    return start*Rotation.from_rotvec((start.inv()*end).as_rotvec()*t)


def ease(t,start,end):
    u=np.clip((t-start)/(end-start),0,1)
    return u*u*(3-2*u)


def world_joints(points,skeleton,local,shift):
    positions={};rotations={}
    at=dict(zip((n for n,_,_ in skeleton),points)).__getitem__
    identity=Rotation.identity()
    for name,parent,_ in skeleton:
        if parent:
            positions[name]=positions[parent]+rotations[parent].apply(at(name)-at(parent))
            rotations[name]=rotations[parent]*local.get(name,identity)
        else:
            positions[name]=at(name)+shift;rotations[name]=local.get(name,identity)
    return positions,rotations


def standing_scale(parts,points,skeleton):
    # Author handle positions and blade insertion in metres. Match the same
    # skin-deformed idle bounds used by both the GLB loader and B3D exporter.
    r,shift=ground_pose('Idle',0,skeleton,points)
    poses,rots=world_joints(points,skeleton,r,shift)
    transforms=np.asarray([rots[n].as_matrix()[1] for n,_,_ in skeleton])
    heights=np.asarray([poses[n][1] for n,_,_ in skeleton])
    y=[]
    for pos,_,_,joints,weights,_ in parts:
        local=pos[:,None,:]-points[joints]
        py=np.einsum('vkj,vkj->vk',transforms[joints],local)+heights[joints]
        y.append(np.sum(weights*py,axis=1))
    ymin=min(ys.min() for ys in y);ymax=max(ys.max() for ys in y)
    return ymin,1.76/(ymax-ymin)


def solve_links(rest_upper,rest_lower,start,target,pole):
    upper=np.linalg.norm(rest_upper);lower=np.linalg.norm(rest_lower)
    delta=target-start
    distance=np.clip(np.linalg.norm(delta),abs(upper-lower)+.002,upper+lower-.002)
    line=unit(delta);pole=unit(pole-line*np.dot(line,pole))
    reach=(upper*upper+distance*distance-lower*lower)/(2*distance)
    hinge=start+line*reach+pole*math.sqrt(max(0,upper*upper-reach*reach))
    a=aim(rest_upper,hinge-start)
    b=aim(a.apply(rest_lower),start+line*distance-hinge)*a
    return a,b


def hold_tool(local,points,skeleton,shift,grip,axis,right,left_grip,curls,reach=(1.,1.)):
    at=dict(zip((n for n,_,_ in skeleton),points)).__getitem__
    pos,rot=world_joints(points,skeleton,local,shift)
    for i,(side,sign,center) in enumerate([('r',-1,grip),('l',1,left_grip)]):
        arm,elbow,hand=(n+side for n in ('upperarm','lowerarm','hand'))
        at_side=lambda name:at(name[:-1]+side)
        palm_axis,normal,tips=palm(at_side)
        wrist,_=Rotation.align_vectors([axis,-sign*right],[palm_axis,normal])
        width=np.linalg.norm(at('index1'+side)-at('pinky1'+side))
        marker=(at('middle1'+side)+at('ring1'+side))*.5+width*(-.04*tips+.32*normal)
        target=center-wrist.apply(marker-at(hand))
        upper,fore=solve_links(at(elbow)-at(arm),at(hand)-at(elbow),pos[arm],target,np.array([sign*.59,-1,-.27]))
        parent=rot['shoulder'+side]
        for node,goal in [(arm,parent.inv()*upper),(elbow,upper.inv()*fore),(hand,fore.inv()*wrist)]:
            local[node]=unit_blend(local.get(node,Rotation.identity()),goal,reach[i])
        for digit in ('index','middle','ring','pinky','thumb'):
            inward=unit(at('middle2'+side)-at('thumb2'+side)) if digit=='thumb' else normal
            angles=(14,38,39) if digit=='thumb' else (46,72,46)
            for j,angle in enumerate(angles,1):
                tangent=at(digit+str(min(3,j+1))+side)-at(digit+str(min(2,j))+side)
                local[digit+str(j)+side]=Rotation.from_rotvec(unit(np.cross(tangent,inward))*math.radians(angle*curls[i]))


def shaft_side(direction,roll=0):
    side=np.array([1.,0.,0.])
    side=unit(side-direction*direction.dot(side))
    return Rotation.from_rotvec(direction*math.radians(roll)).apply(side)


def fishing_grip(at,clip,t):
    pull=math.sin(min(1,t/.48)*math.pi/2)**2 if clip=='Reel' else 0
    length=np.linalg.norm(at('lowerarmr')-at('upperarmr'))+np.linalg.norm(at('handr')-at('lowerarmr'))
    return (at('upperarmr')+length*np.array([.14,-.50+.36*pull,.69-.17*pull]),
            unit(np.array([0.,.47+.98*pull,1.])))


def reel_hand(grip,axis,right,scale,turn):
    front=np.cross(right,axis)
    # Crank centre in rod space, plus the small crank turn during the lift.
    return grip+(.030*right+(.105+.013*math.sin(turn))*axis+(.042+.013*(1-math.cos(turn)))*front)/scale


def fishing_hands(local,points,skeleton,clip,t,scale):
    at=dict(zip((n for n,_,_ in skeleton),points)).__getitem__
    grip,axis=fishing_grip(at,clip,t)
    right=shaft_side(axis)
    other=reel_hand(grip,axis,right,scale,t*6*math.pi if clip=='Reel' else 0)
    hold_tool(local,points,skeleton,np.zeros(3),grip,axis,right,other,(1,1))


# Curves contain measured right grip (metres), direction, torso pitch, knee
# drop, torso yaw, and shaft roll. Right grip marks the lower hand on a spade.
dig_keys=np.array([
    # t     grip x    y    z    shaft x  y    z    lean   sink   twist  roll
    [0,    -.21,1.01,.32,  -.16,-.97,.17,  8,   .025,  -6,    0],
    [.20,  -.21,1.01,.32,  -.16,-.97,.17,  8,   .025,  -6,    0],
    [.34,  -.10,1.20,.30,  -.19,-.86,.47,  2,   .002,  -2,   -8],
    [.44,  -.08,1.007,.38, -.16,-.97,.20, 21,   .085,  -4,    0],
    [.54,  -.08, .733,.38, -.16,-.97,.20, 42,   .246, -10,    0],
    [.58,  -.08, .733,.38, -.16,-.97,.20, 42,   .246, -10,    0],
    [.66,  -.17,1.12,.34,  -.49,-.55,.68, 12,   .05,  -22,  -13],
    [.75,  -.23,1.24,.28,  -.86,-.14,.48,  3,   .014, -33,  -52],
    [.80,  -.24,1.22,.24,  -.92,-.06,.37,  4,   .01,  -36,  -77],
    [.92,  -.21,1.01,.32,  -.16,-.97,.17,  8,   .025,  -6,    0],
    [1,    -.21,1.01,.32,  -.16,-.97,.17,  8,   .025,  -6,    0],
])
dig_curve=PchipInterpolator(dig_keys[:,0],dig_keys[:,1:])


def action_stance(points,skeleton,lean,drop,twist,scale,transfer=(0.,0.)):
    # Solve the legs separately after lowering the pelvis. The feet remain on
    # their original floor contact points while body weight shifts to the tool.
    base,shift=ground_pose('Idle',0,skeleton,points)
    feet,_=world_joints(points,skeleton,base,shift)
    shift=shift+np.array([drop*.10+transfer[0],-drop,-drop*.34+transfer[1]])/scale
    tilt=lambda x,y:Rotation.from_euler('yx',[y,x],degrees=True)
    hips=tilt(lean*.20,twist*.53);spine=tilt(lean*.75,twist*.76);chest=tilt(lean,twist)
    base['hips']=hips;base['spine']=hips.inv()*spine;base['chest']=spine.inv()*chest
    neck=tilt(lean*.67,twist*.53);head=tilt(lean*.52,twist*.36)
    base['neck']=chest.inv()*neck;base['head']=neck.inv()*head
    at=dict(zip((n for n,_,_ in skeleton),points)).__getitem__
    posed,_=world_joints(points,skeleton,base,shift)
    for s in ['l','r']:
        leg,knee,foot=(n+s for n in ['thigh','shin','foot'])
        u,v=solve_links(at(knee)-at(leg),at(foot)-at(knee),posed[leg],feet[foot],np.array([0.,0.,1.]))
        base[leg]=hips.inv()*u;base[knee]=u.inv()*v;base[foot]=v.inv()
    return base,shift


def action_pose(clip,t,points,skeleton,metrics,ready):
    floor,scale=metrics
    at=dict(zip((n for n,_,_ in skeleton),points)).__getitem__
    if clip=='Dig':
        frame=dig_curve(t)
        active=ease(t,0,.17)*(1-ease(t,.92,1))
        weight=ease(t,.34,.52)*(1-ease(t,.58,.68))
        local,shift=action_stance(points,skeleton,frame[6]*active,frame[7]*active,frame[8]*active,scale,
                                  transfer=(-.065*weight,.085*weight))
        grip=frame[:3]/scale+[0,floor,0];axis=unit(frame[3:6]);right=shaft_side(axis,frame[9])
        other=grip-.38*axis/scale
        reach=(ease(t,0,.20)*(1-ease(t,.93,1)),ease(t,.09,.30)*(1-ease(t,.93,1)))
        curled=ease(t,.17,.24)*(1-ease(t,.89,.95))
        hold_tool(local,points,skeleton,shift,grip,axis,right,other,(curled,ease(t,.23,.32)*(1-ease(t,.88,.95))),reach)
    elif clip in ('Plant','Harvest'):
        return plant_pose(t,points,skeleton,metrics,harvesting=clip=='Harvest')
    else:
        # Pick the rod up from its low bank rest. The supporting hand joins
        # at the reel once the butt has cleared the ground.
        lower=ease(t,0,.28)*(1-ease(t,.37,.89))
        local,shift=action_stance(points,skeleton,68*lower,.50*lower,-10*lower,scale)
        pickup=np.array([-.19,.27,.36])/scale+[0,floor,0]
        parked=unit(np.array([-.06,-.14,.99]))
        grip,end_axis=fishing_grip(at,'Fishing',0)
        lift=ease(t,.33,.88)
        grip=(1-lift)*pickup+lift*grip
        axis=unit((1-lift)*parked+lift*end_axis);right=shaft_side(axis)
        other=reel_hand(grip,axis,right,scale,0)
        hold_tool(local,points,skeleton,shift,grip,axis,right,other,
                  (ease(t,.255,.35),ease(t,.48,.68)),(ease(t,0,.29),ease(t,.33,.64)))
        # Finish in the exact first pose of the existing fishing idle.
        blend=ease(t,.76,1)
        for name in set(local)|set(ready):
            local[name]=unit_blend(local.get(name,Rotation.identity()),ready.get(name,Rotation.identity()),blend)
        shift*=1-blend
    return local,shift


# Right fingertip path in metres: bring the seed down, release over the hole,
# reach for loose soil on its far side, then sweep it back over the seed.
plant_keys=np.array([
    # phase    pad x,   y,   z       pitch   hip drop   twist
    [0,       -.20,1.04, .18,          0,      0,         0],
    [.14,     -.21,1.08, .20,          3,     .02,       -5],
    [.30,     -.16, .67, .32,         43,     .29,       -9],
    [.44,     -.14, .095,.35,         82,     .61,      -10],
    [.49,     -.14, .040,.35,         84,     .65,      -11],
    [.52,     -.14, .040,.35,         84,     .65,      -11],
    [.57,     -.15, .105,.35,         81,     .63,      -10],
    [.64,     -.285,.036,.40,         87,     .66,      -16],
    [.71,     -.20, .018,.37,         88,     .66,      -11],
    [.79,     -.045,.026,.315,        86,     .66,       -3],
    [.84,     -.075,.11, .28,         67,     .55,       -3],
    [1,       -.19, .88, .17,          0,      0,         0],
])
plant_curve=PchipInterpolator(plant_keys[:,0],plant_keys[:,1:])


def seed_fingers(local,at,pinch,sweep):
    axis,normal,_=palm(at)
    tips={d:at(d+'3r')+.78*(at(d+'3r')-at(d+'2r')) for d in ['index','thumb']}
    # Find a common pinch point inside both fingers' anatomical reach.
    span=unit(tips['index']-tips['thumb'])
    point=(tips['index']+tips['thumb'])*.5
    for _ in range(3):
        for digit in tips:
            root,mid,end=(at(digit+str(i)+'r') for i in [1,2,3])
            radius=.92*(np.linalg.norm(mid-root)+np.linalg.norm(end-mid)+np.linalg.norm(tips[digit]-end))
            line=point-root
            point=root+unit(line)*min(np.linalg.norm(line),radius)
    for digit in ['thumb','index','middle','ring','pinky']:
        names=[digit+str(i)+'r' for i in range(1,4)]
        tangent=at(names[1])-at(names[0])
        hinge=unit(np.cross(tangent,normal))
        if digit in tips:
            # Keep the two pads a few millimetres apart around the seed.
            target=point+span*(.002 if digit=='index' else -.002)
            end=Rotation.from_rotvec(hinge*math.radians(17))
            second=at(names[2])-at(names[1])+end.apply(tips[digit]-at(names[2]))
            pole=-normal if digit=='index' else -axis*.58-normal*.70
            upper,fore=solve_links(tangent,second,at(names[0]),target,pole)
            bent=[upper,upper.inv()*fore,end]
        else:
            bent=[Rotation.from_rotvec(hinge*math.radians(a)) for a in [26,33,18]]
        # Fan the fingers slightly while drawing soil back with the pads.
        splay={'index':7,'middle':2,'ring':-3,'pinky':-8,'thumb':15}[digit]
        for i,(name,closed) in enumerate(zip(names,bent)):
            opened=Rotation.from_rotvec(hinge*math.radians(8+sweep*9))
            if i==0:opened=Rotation.from_rotvec(normal*math.radians(splay*sweep))*opened
            local[name]=unit_blend(opened,closed,pinch)


# Reach, close around the crown, rock it loose, pull, then cradle the crop.
harvest_curve=PchipInterpolator(plant_keys[:,0],np.array([
    [-.19,.92,.17, 0,0,0],[-.20,.80,.27,18,.10,-4],
    [-.16,.29,.35,62,.47,-8],[-.14,.055,.35,79,.63,-9],
    [-.126,.068,.36,78,.62,-11],[-.152,.078,.34,77,.62,-7],
    [-.14,.14,.35,71,.57,-8],[-.15,.36,.32,56,.43,-5],
    [-.18,.61,.28,36,.29,-2],[-.21,.84,.24,16,.12,2],
    [-.22,.96,.22,5,.035,3],[-.20,.93,.20,0,0,0],
]))

def plant_pose(t,points,skeleton,metrics,harvesting=False):
    floor,scale=metrics
    at=dict(zip((n for n,_,_ in skeleton),points)).__getitem__
    frame=(harvest_curve if harvesting else plant_curve)(t);low=ease(t,.14,.45)*(1-ease(t,.82,1))
    local,shift=action_stance(points,skeleton,frame[3],frame[4],frame[5],scale,(-.07*low,.26*low))
    pinch=ease(t,.01,.14)*(1-ease(t,.48,.55))
    sweep=ease(t,.56,.64)*(1-ease(t,.82,.93))
    if harvesting:
        pinch=ease(t,.31,.44)*(1-ease(t,.94,1))
        sweep=0
    seed_fingers(local,at,pinch,sweep)
    pos,rot=world_joints(points,skeleton,local,shift)
    for side in ['r','l']:
        shoulder,arm,elbow,hand=(n+side for n in ('shoulder','upperarm','lowerarm','hand'))
        axis,normal,_=palm(lambda name:at(name[:-1]+side))
        if side=='r':
            # The marker on the distal index pad takes part in the finger pose;
            # solve the wrist afterwards so the pinch actually reaches its mark.
            aim_side=unit(np.array([1.,.13*(1-sweep),.12]))
            palm_down=unit(np.array([0.,-.77,-.64])*(1-sweep)+np.array([0.,-.61,-.79])*sweep)
            palm_down=unit(palm_down-aim_side*np.dot(aim_side,palm_down))
            wrist,_=Rotation.align_vectors([aim_side,palm_down],[axis,normal])
            offset=rot[hand].inv().apply(pos['seedr']-pos[hand])
            desired=frame[:3]/scale+[0,floor,0]
            reach=ease(t,0,.15)*(1-ease(t,.94 if harvesting else .83,1))
            pole=np.array([-.85,-.36,-.29])
        else:
            # Support the bent torso with the other hand on the left thigh.
            wrist,_=Rotation.align_vectors([[-1,0,0],[0,-.8,-.6]],[axis,normal])
            offset=(at('middle1l')+at('ring1l'))*.5-at(hand)
            desired=.78*pos['shinl']+.22*pos['thighl']+[0,.050/scale,.015/scale]
            reach=ease(t,.13,.42)*(1-ease(t,.82,1))
            pole=np.array([1.,-.2,-.16])
        upper,fore=solve_links(at(elbow)-at(arm),at(hand)-at(elbow),pos[arm],desired-wrist.apply(offset),pole)
        for name,end in [(arm,rot[shoulder].inv()*upper),(elbow,upper.inv()*fore),(hand,fore.inv()*wrist)]:
            local[name]=unit_blend(local.get(name,Rotation.identity()),end,reach)
    return local,shift


# One arm's path relative to an upright body, before pitching it onto the
# surface. +Y points towards the head, +Z into the water, X out to the side.
def stroke_curve(keys):
    return CubicSpline([0,.16,.36,.54,.71,.87,1],keys+[keys[0]],bc_type='periodic')


upper_path=stroke_curve([[.18,.98,.05],[.35,.86,.36],[.73,.18,.62],[.40,-.81,.37],
                         [.81,-.25,-.52],[.56,.67,-.49]])
forearm_path=stroke_curve([[.03,1,.10],[-.15,.38,.94],[-.17,-.83,.51],[.03,-.99,-.02],
                           [.23,-.65,.61],[-.36,.85,.36]])


def water_pose(clip,t,skeleton,points):
    at=dict(zip((name for name,_,_ in skeleton),points)).__getitem__
    parents={name:parent for name,parent,_ in skeleton}
    local={};world={}
    def set_joint(name,rot):
        parent=parents[name];world[name]=rot;local[name]=world[parent].inv()*rot if parent else rot
    phase=t*2*math.pi
    moving=clip=='Swim'
    roll=(12 if moving else 3)*math.sin(phase)
    pitch=Rotation.from_euler('x',68 if moving else 7,degrees=True)
    hips=pitch*Rotation.from_euler('y',.55*roll,degrees=True)
    chest=pitch*Rotation.from_euler('y',roll,degrees=True)
    set_joint('hips',hips);set_joint('spine',hips);set_joint('chest',chest)
    neck=Rotation.from_euler('x',39 if moving else 1,degrees=True)
    set_joint('neck',neck)
    set_joint('head',Rotation.from_euler('xy',[36 if moving else 0,5*math.sin(phase) if moving else 0],degrees=True))
    for side,sign in [('l',1),('r',-1)]:
        q=(t+(0 if sign==1 else .5))%1
        u=2*math.pi*q
        arm,elbow,hand,thigh,knee,foot=(k+side for k in ['upperarm','lowerarm','hand','thigh','shin','foot'])
        set_joint('shoulder'+side,chest)
        if moving:
            upper=upper_path(q);fore=forearm_path(q)
            upper[0]*=sign;fore[0]*=sign
        else:
            upper=np.array([sign*(.78+.14*math.sin(u)),-.45,.35+.2*math.cos(u)])
            fore=np.array([sign*(.28+.42*math.sin(u)),-.1,.78+.17*math.cos(u)])
        shoulder_rot=chest*aim(at(elbow)-at(arm),upper)
        set_joint(arm,shoulder_rot)
        lower_rot=aim(shoulder_rot.apply(at(hand)-at(elbow)),chest.apply(fore))*shoulder_rot
        set_joint(elbow,lower_rot);set_joint(hand,lower_rot)
        kick=u*(3 if moving else 1)
        a=math.radians((10 if moving else 15)*math.sin(kick))
        bent=math.radians((12+9*math.sin(kick-.8)) if moving else (29+18*math.cos(u)))
        spread=.065 if moving else .23+.09*math.cos(u)
        femur=np.array([sign*spread,-math.cos(a),math.sin(a)])
        shin=np.array([sign*spread,-math.cos(a-bent),math.sin(a-bent)])
        set_joint(thigh,hips*aim(at(knee)-at(thigh),femur))
        set_joint(knee,hips*aim(at(foot)-at(knee),shin))
        set_joint(foot,hips*Rotation.from_euler('x',48 if moving else 17,degrees=True))
    return local,np.array([0,.012*math.cos(phase*2),0])
