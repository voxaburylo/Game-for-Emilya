'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');

test('Дорожки города ведут от места к месту: ни одна не обрывается в траве и не идёт напрямик',()=>{
    const {plan:P}=load(),paths=P.live.roads.filter(r=>r.kind==='path');
    assert.ok(paths.length>=8);
    assert.ok(!P.live.roads.some(r=>r.kind==='trail'));
    for(const r of paths)for(const e of [r.samples[0],r.samples.at(-1)]){
        const joined=P.live.roads.some(q=>q!==r&&P.lineGap(q.samples,e.x,e.z)<q.half+.1)||
            P.live.areas.some(({item:a})=>P.rectGap(a,a.w,a.d,e.x,e.z)<.2)||P.near(e.x,e.z).some(q=>q.d<q.road.half)||
            cityLot(P,e);
        assert.ok(joined,r.item.id+' '+[e.x,e.z]);
    }
    // Две дорожки не лежат одна на другой: встречаются только у развилки.
    for(const r of paths)for(const q of paths)if(q!==r)
        assert.ok(r.samples.filter(p=>P.lineGap(q.samples,p.x,p.z)<1).length<=4,r.item.id+' / '+q.item.id);
});
// Вход в парк по сезонам и общие стройки: дальше пол кладут они сами.
const cityLot=(P,e)=>[[182,70],[158.4,1.5],[142.2,.6],[246,63.4]].some(([x,z])=>Math.abs(e.x-x)<.3&&Math.abs(e.z-z)<.3);

test('Щитки стоят у стены дома, вазоны и лавочки не перегораживают тротуар',()=>{
    const {plan:P}=load(),size={planter:[.75,.32],bench:[.88,.32],bin:[.3,.3],utilitybox:[.28,.24],utilitybox2:[.48,.24]};
    for(const o of P.layout.items){
        const s=size[o.t];if(!s)continue;
        if(o.t.startsWith('utility')){
            const wall=P.live.houses.some(({item:h})=>!['gazebo','rotunda','monument'].includes(h.m)&&P.rectGap(h,P.dims(h).w,P.dims(h).d,o.x,o.z)<.5);
            assert.ok(wall,o.id);
        }
        const reach=turn=>Math.abs(s[0]*Math.cos(turn))+Math.abs(s[1]*Math.sin(turn));
        for(const {item:a} of P.live.areas){
            if(Math.min(a.w,a.d)>4||P.rectGap(a,a.w,a.d,o.x,o.z)>0)continue;
            const [u,v]=P.rot(o.x-a.x,o.z-a.z,-(a.r||0)),t=(o.r||0)-(a.r||0),wide=a.w>a.d;
            const free=(wide?a.d/2+Math.abs(v):a.w/2+Math.abs(u))-reach(wide?t-Math.PI/2:t);
            assert.ok(free>.75,[o.t,o.id,a.id,free.toFixed(2)].join(' '));
        }
    }
});
