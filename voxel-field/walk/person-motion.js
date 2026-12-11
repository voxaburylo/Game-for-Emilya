'use strict';
// Движения жителя: базовые клипы модели (стоять, идти, сидеть) плюс позы,
// которые подстраивают руки, голову и корпус под конкретный предмет (обратная кинематика рук).
const Motion=(()=>{
    const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
    const tmpQ=new THREE.Quaternion(),tmpQ2=new THREE.Quaternion(),tmpV=V(),tmpV2=V();
    const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
    function attach(person){
        const {scene,bones,mixer,clips}=person;
        const rest={};
        for(const [name,bone] of Object.entries(bones)){
            const child=bone.children.find(c=>c.isBone&&!/rod|tool|seed/.test(c.name)&&(name.startsWith('hand')?/middle1/.test(c.name):true));
            rest[name]=child?child.position.clone().normalize():V(0,1,0);
        }
        const len=side=>[bones['lowerarm'+side].position.length(),bones['hand'+side].position.length()];
        const sceneQ=new THREE.Quaternion(),sceneInv=new THREE.Matrix4();
        function localQ(obj,out){
            obj.updateWorldMatrix(true,false);
            obj.getWorldQuaternion(out);
            scene.getWorldQuaternion(sceneQ);
            return out.premultiply(sceneQ.invert());
        }
        function pos(obj,out=V()){
            obj.updateWorldMatrix(true,false);
            out.setFromMatrixPosition(obj.matrixWorld);
            sceneInv.copy(scene.matrixWorld).invert();
            return out.applyMatrix4(sceneInv);
        }
        // Повернуть кость так, чтобы она смотрела в направлении dir (в координатах модели).
        function aim(name,dir,w=1){
            const bone=bones[name];
            const parentQ=localQ(bone.parent,tmpQ);
            const want=tmpQ2.setFromUnitVectors(rest[name],tmpV.copy(dir).normalize());
            const local=parentQ.invert().multiply(want);
            bone.quaternion.slerp(local,w);
        }
        function turn(name,x=0,y=0,z=0,w=1){
            const q=tmpQ.setFromEuler(new THREE.Euler(x*Math.PI/180,y*Math.PI/180,z*Math.PI/180));
            bones[name].quaternion.slerp(tmpQ2.copy(bones[name].quaternion).multiply(q),w);
        }
        // Двухзвенная обратная кинематика руки: кисть идёт к точке target, локоть смотрит в сторону pole.
        function reach(side,target,pole,w=1,handDir=null){
            const ua='upperarm'+side,la='lowerarm'+side,hd='hand'+side;
            const [L1,L2]=len(side);
            const S=pos(bones[ua]);
            const d=V().subVectors(target,S);
            const dist=Math.min(Math.max(d.length(),.05),L1+L2-.002);
            d.normalize();
            const a=(L1*L1-L2*L2+dist*dist)/(2*dist),h=Math.sqrt(Math.max(0,L1*L1-a*a));
            const p=V().copy(pole).sub(V().copy(d).multiplyScalar(pole.dot(d))).normalize();
            const E=V().copy(S).addScaledVector(d,a).addScaledVector(p,h);
            const T=V().copy(S).addScaledVector(d,dist);
            aim(ua,V().subVectors(E,S),w);
            aim(la,V().subVectors(T,pos(bones[la])),w);
            if(handDir)aim(hd,handDir,w);
        }
        const play=(name,fade=.35,speed=1)=>{
            const clip=clips.get(name);const action=mixer.clipAction(clip);
            if(current===action){action.timeScale=speed;return action;}
            action.reset().setEffectiveWeight(1).play();action.timeScale=speed;
            if(current)current.crossFadeTo(action,fade,false);
            current=action;return action;
        };
        let current=null;
        return {aim,turn,reach,pos,play,bones,rest,ease,
            joint:(name)=>pos(bones[name]),
            get action(){return current;}};
    }
    return {attach,ease};
})();
