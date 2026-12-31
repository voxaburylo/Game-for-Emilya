const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const src=fs.readFileSync(path.join(__dirname,'../walk/resident-surface.js'),'utf8');
const relax=vm.runInNewContext(src+'\nrelaxShoulders',{THREE});
const Q=()=>new THREE.Quaternion();
// Рука, повёрнутая от позы с разведёнными руками на угол вокруг оси «вперёд».
const clip=(name,turn)=>new THREE.AnimationClip(name,1,[new THREE.QuaternionKeyframeTrack('upperarml.quaternion',[0,1],
    [0,1].flatMap(()=>Q().setFromAxisAngle(new THREE.Vector3(0,0,1),turn).toArray()))]);
const read=(c,n)=>{const t=c.tracks.find(t=>t.name===n+'.quaternion');return t?Q().fromArray(t.values):null;};
const angle=q=>2*Math.acos(Math.min(1,Math.abs(q.w)));

test('Hanging arms lower the collarbones while the arm keeps its direction',()=>{
    const c=clip('Idle',-.78),before=read(c,'upperarml');relax(c);
    const blade=read(c,'shoulderl');
    assert.ok(angle(blade)>.2&&angle(blade)<.25&&blade.z<0,'left shoulder goes down');
    assert.ok(blade.clone().multiply(read(c,'upperarml')).angleTo(before)<1e-3);
    const once=blade.clone();relax(c);
    assert.ok(read(c,'shoulderl').angleTo(once)<1e-6,'shared clips are corrected only once');
});

test('Raised arms and seated palms stay where they were',()=>{
    const up=clip('Wave',2);relax(up);assert.ok(angle(read(up,'shoulderl'))<.01);
    const sit=clip('Sit_Chair_Idle',-.78);relax(sit);assert.equal(read(sit,'shoulderl'),null);
});
