"""Water locomotion and the articulated right-hand grip in MakeHuman rest space."""
import math
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.spatial.transform import Rotation

from resident_gait import aim, unit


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
    skeleton.extend([('rodgripr','handr',None),('rodguider','handr',None)])
    return np.vstack([points,center,center+axis*.16])


def fishing_hands(local,points,skeleton,clip,t):
    at=dict(zip((name for name,_,_ in skeleton),points)).__getitem__
    parents={name:parent for name,parent,_ in skeleton}
    pull=math.sin(min(1,t/.48)*math.pi/2)**2 if clip=='Reel' else 0
    direction=unit(np.array([0.,.47+.98*pull,1.]))
    length=np.linalg.norm(at('lowerarmr')-at('upperarmr'))+np.linalg.norm(at('handr')-at('lowerarmr'))
    grip=at('upperarmr')+length*np.array([.14,-.50+.36*pull,.69-.17*pull])
    # Solve each arm from the shoulder to its grip, bending the elbows outward.
    # This keeps the second hand on the reel as the right wrist lifts the rod.
    for side,sign in [('r',-1),('l',1)]:
        arm,elbow,hand=(n+side for n in ('upperarm','lowerarm','hand'))
        mirrored=lambda name:at(name[:-1]+side)
        axis,normal,tips=palm(mirrored)
        target_dir=direction if side=='r' else unit(direction+[.1,-.1,0])
        back=unit(np.array([sign,0.,0.])-target_dir*(sign*target_dir[0]))
        wrist_rot,_=Rotation.align_vectors([target_dir,back],[axis,-normal])
        width=np.linalg.norm(at('index1'+side)-at('pinky1'+side))
        local_grip=(at('middle1'+side)+at('ring1'+side))*.5+width*(-.04*tips+.32*normal)
        crank=math.sin(t*math.pi*6) if clip=='Reel' else 0
        grip_center=grip if side=='r' else grip+length*np.array([.17,.09+.032*crank,.14+.03*math.cos(t*math.pi*6) if clip=='Reel' else .14])
        target=grip_center-wrist_rot.apply(local_grip-at(hand))
        joint_pos=at('hips').copy();base=Rotation.identity()
        for name in ['hips','spine','chest','shoulder'+side]:
            if parents[name]:joint_pos+=base.apply(at(name)-at(parents[name]))
            base=base*local[name]
        shoulder=joint_pos+base.apply(at(arm)-at('shoulder'+side))
        u=np.linalg.norm(at(elbow)-at(arm));v=np.linalg.norm(at(hand)-at(elbow))
        delta=target-shoulder;d=np.clip(np.linalg.norm(delta),abs(u-v)+.002,u+v-.002)
        line=unit(delta);pole=np.array([sign*.75,-1,-.12]);pole=unit(pole-line*np.dot(line,pole))
        reach=(u*u+d*d-v*v)/(2*d)
        hinge=shoulder+line*reach+pole*math.sqrt(max(0,u*u-reach*reach))
        upper_rot=aim(at(elbow)-at(arm),hinge-shoulder)
        fore_rot=aim(upper_rot.apply(at(hand)-at(elbow)),shoulder+line*d-hinge)*upper_rot
        local[arm]=base.inv()*upper_rot;local[elbow]=upper_rot.inv()*fore_rot
        local[hand]=fore_rot.inv()*wrist_rot
        for digit in ('index','middle','ring','pinky','thumb'):
            into=unit(at('middle2'+side)-at('thumb2'+side)) if digit=='thumb' else normal
            angles=(14,38,39) if digit=='thumb' else (46,72,46)
            for i,angle in enumerate(angles,1):
                d=at(digit+str(min(3,i+1))+side)-at(digit+str(min(2,i))+side)
                local[digit+str(i)+side]=Rotation.from_rotvec(unit(np.cross(d,into))*math.radians(angle))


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
