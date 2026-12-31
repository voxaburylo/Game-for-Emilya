'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');
const S=require('../walk/city-streets.js');
const {plan:P}=load();
const corners=S.findCorners(P.live,P.rectGap);
const inside=(t,x,z)=>{
    let plus=false,minus=false;
    for(let i=0;i<3;i++){const a=t[i],b=t[(i+1)%3],k=(b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0]);if(k>1e-7)plus=true;if(k<-1e-7)minus=true;}
    return !(plus&&minus);
};

test('На каждом углу с тротуарами с двух сторон нет дыр: везде плитка, бордюр или асфальт',()=>{
    assert.ok(corners.length>=15,'углов '+corners.length);
    let walls=0;
    for(const c of corners){
        const rects=S.cornerRects(P,c),shape=S.cornerShape(c,rects),all=[...shape.asphalt,...shape.tile,...shape.kerb];
        const holes=[];
        for(let x=c.box[0];x<c.box[1];x+=.07)for(let z=c.box[2];z<c.box[3];z+=.07){
            const p=c.parts(x,z);
            if(!p||p.road<.02||p.zone<.05||p.back<.03||rects.some(s=>s.every(h=>h(x,z)<.02)))continue;
            if(!all.some(t=>inside(t,x,z)))holes.push([x.toFixed(2),z.toFixed(2),JSON.stringify(p)]);
        }
        assert.ok(holes.length<=2,`угол ${c.x.toFixed(1)},${c.z.toFixed(1)}: дыр ${holes.length} ${holes.slice(0,3)}`);
        walls+=shape.wall.length>4;
    }
    assert.ok(walls>=10,'с новым бордюром '+walls);
});
test('Плитка угла не ложится на проезжую часть, на соседний тротуар и в дом',()=>{
    for(const c of corners){
        const rects=S.cornerRects(P,c),shape=S.cornerShape(c,rects);
        for(const t of [...shape.tile,...shape.kerb]){
            const x=(t[0][0]+t[1][0]+t[2][0])/3,z=(t[0][1]+t[1][1]+t[2][1])/3;
            assert.ok(P.liveAt(x,z,9).roadGap>.05,'на дороге '+x+' '+z);
            assert.ok(!rects.some(s=>s.every(h=>h(x,z)<-.03)),'на соседе '+x+' '+z);
        }
    }
});
test('На углу стоят на высоте тротуара, на асфальте поворота — на высоте дороги',()=>{
    const c=corners.find(c=>c.x>120&&c.z>20);let walk=0,road=0;
    for(let x=c.box[0];x<c.box[1];x+=.2)for(let z=c.box[2];z<c.box[3];z+=.2){
        const p=c.parts(x,z),y=S.cornerLift(corners,x,z,.14,.05);
        if(p&&p.edge>.3&&p.back>.1&&p.zone>.1){assert.equal(y,.14);walk++;}
        if(p&&p.road>.05&&p.edge<.1){assert.equal(y,.05);road++;}
    }
    assert.ok(walk>5&&road>2,walk+' '+road);
});
test('Углы ищутся быстро и второй раз берутся готовыми',()=>{
    assert.equal(S.findCorners(P.live,P.rectGap),corners);
    const t=performance.now();S.findCorners({...P.live,areas:P.live.areas.slice(1)},P.rectGap);
    assert.ok(performance.now()-t<600);
});
test('Расстояние до дороги по клеткам совпадает с честным рядом с дорогой',()=>{
    const I=S.roadIndex(P.live.roads);let n=0;
    for(const r of P.live.roads.filter(r=>['asphalt','lane','path'].includes(r.kind)))for(let i=0;i<r.samples.length;i+=3)for(const [dx,dz] of [[0,0],[1.7,.6],[-2.1,3.1],[4,-3]]){
        const x=r.samples[i].x+dx,z=r.samples[i].z+dz,honest=P.lineGap(r.samples,x,z)-r.half;
        if(honest<3.4){assert.ok(Math.abs(I.gap(r,x,z)-honest)<1e-9);n++;}
    }
    assert.ok(n>200);
});
