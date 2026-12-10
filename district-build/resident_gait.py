"""Build ground locomotion from the measured joints of each MakeHuman resident."""
import math
import numpy as np
from scipy.spatial.transform import Rotation


def unit(v):
    return v/np.linalg.norm(v)


def aim(rest, direction):
    a,b=unit(rest),unit(direction)
    axis=np.cross(a,b)
    sine=np.linalg.norm(axis)
    if sine<1e-8:
        return Rotation.identity()
    return Rotation.from_rotvec(axis*(math.atan2(sine,np.dot(a,b))/sine))


def ground_pose(clip,t,skeleton,pivots):
    """Local joint rotations, with foot targets in the moving root's coordinates."""
    index={name:i for i,(name,_,_) in enumerate(skeleton)}
    parents={name:parent for name,parent,_ in skeleton}
    at=lambda name:pivots[index[name]]
    length=np.linalg.norm(at('shinl')-at('thighl'))+np.linalg.norm(at('footl')-at('shinl'))
    running=clip=='Running_A'
    moving=clip!='Idle'
    step=t*2*math.pi
    swing=math.cos(step) if moving else 0
    support=.42 if running else .59
    stride=length*(2.55 if running else 1.64)
    # Allow knee flexion at contact. Hips pass over the planted foot at midstance.
    bob=(.038 if running else .017)*math.cos(2*step-math.pi*support) if moving else 0
    shift=length*np.array([.025*math.sin(step) if moving else 0,(-.14 if running else -.11 if moving else -.018)+bob,0])
    locations={}; orientations={}; local={}
    def set_joint(name,rot):
        parent=parents[name]
        locations[name]=(locations[parent]+orientations[parent].apply(at(name)-at(parent))) if parent else at(name)+shift
        orientations[name]=rot
        local[name]=orientations[parent].inv()*rot if parent else rot

    torso_twist=3.2*swing
    set_joint('hips',Rotation.from_euler('yz',[torso_twist,1.4*math.sin(step) if moving else 0],degrees=True))
    set_joint('spine',Rotation.from_euler('xy',[4 if running else 1,0],degrees=True))
    set_joint('chest',Rotation.from_euler('xy',[8 if running else 2,-torso_twist],degrees=True))
    set_joint('neck',Rotation.from_euler('y',-.5*torso_twist,degrees=True))
    set_joint('head',Rotation.from_euler('y',-.22*torso_twist,degrees=True))
    for side,sign in [('l',1),('r',-1)]:
        shoulder,arm,elbow,hand,thigh,knee,foot=(n+side for n in ('shoulder','upperarm','lowerarm','hand','thigh','shin','foot'))
        phase=(t+(0 if sign==1 else .5))%1
        # Swing in the sagittal plane. Reorient each rest arm before the swing,
        # since the source meshes have different A poses and forearm bends.
        set_joint(shoulder,orientations['chest'])
        angle=math.radians((28 if running else 17)*sign*swing + (5 if running else 2))
        upper=np.array([sign*.057,-math.cos(angle),-math.sin(angle)])
        upper_rot=aim(at(elbow)-at(arm),upper)
        set_joint(arm,upper_rot)
        bend=math.radians((66 if running else 17)-(11 if running else 7)*sign*swing)
        fore=np.array([sign*.026,-math.cos(angle-bend),-math.sin(angle-bend)])
        fore_rot=aim(upper_rot.apply(at(hand)-at(elbow)),fore)*upper_rot
        set_joint(elbow,fore_rot)
        set_joint(hand,fore_rot)

        hip=locations['hips']+orientations['hips'].apply(at(thigh)-at('hips'))
        ahead=0; lift=0; roll=0
        if moving:
            if phase<support:
                u=phase/support
                ahead=stride*(support*.5-phase)
                toe=max(0,(u-.67)/.33)
                roll=math.radians(24*toe*toe-8*max(0,1-u/.16))
                lift=.135*length*max(0,math.sin(roll))
            else:
                u=(phase-support)/(1-support)
                # Cubic swing joins the supporting foot's rearward velocity at both ends.
                smooth=u*u*(3-2*u)
                ahead=stride*(-support*.5+smooth-(1-support)*u)
                lift=length*((.23 if running else .13)*math.sin(math.pi*u)**1.5+.055*(1-u)**2)
                roll=math.radians(24*(1-u)-8*u)
        ankle=np.array([at(thigh)[0]*.83,at(foot)[1]+lift,at(thigh)[2]+ahead])
        line=ankle-hip
        upper_len=np.linalg.norm(at(knee)-at(thigh));lower_len=np.linalg.norm(at(foot)-at(knee))
        d=np.clip(np.linalg.norm(line),abs(upper_len-lower_len)+.002,upper_len+lower_len-.002)
        forward=np.array([0.,0.,1.]);axis=unit(line)
        pole=unit(forward-axis*forward.dot(axis))
        proj=(upper_len**2+d*d-lower_len**2)/(2*d)
        hinge=hip+axis*proj+pole*math.sqrt(max(0,upper_len**2-proj**2))
        set_joint(thigh,aim(at(knee)-at(thigh),hinge-hip))
        set_joint(knee,aim(at(foot)-at(knee),hip+axis*d-hinge))
        set_joint(foot,Rotation.from_euler('x',roll))
    return local,shift
