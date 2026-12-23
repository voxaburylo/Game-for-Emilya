'use strict';
// node tools/landscape-audit.js > survey.json. Coordinates in metres, slopes in %.
// Sample the triangulated surface, not just the survey points in city-roads.js.
const {load}=require('./harness');
function routes({plan}){
    const streets=plan.live.roads.filter(r=>['lane','asphalt','dirt'].includes(r.kind));
    return [...plan.roads,...streets,...(plan.drives||[])];
}
const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
function survey(game,roads=routes(game),placed=[]){
    const {field,world}=game;
    const cells=new Map(),obstacles=[...placed];
    for(const [x,z,type] of world.plants)if(/^(forest_|wild_rock)/.test(type))obstacles.push({x,z,type});
    const round=x=>Math.round(x*1000)/1000;
    function blockers(x,z){
        const i=Math.floor(x/8),j=Math.floor(z/8),k=i+8192*j;
        if(!cells.has(k)){
            const list=obstacles.filter(o=>Math.abs(x-o.x)<12&&Math.abs(z-o.z)<12);
            for(let u=i-1;u<=i+1;u++)for(let v=j-1;v<=j+1;v++){
                const p=field.prop(u,v);
                if(p)list.push(p);
                list.push(...field.extras(u,v));
            }
            cells.set(k,list);
        }
        return cells.get(k);
    }
    return roads.map((r,index)=>{
        const limit=r.kind==='dirt'?15:10,points=[],issues=[],s=r.samples;
        let run=0,max=0,cross=0;
        for(let i=1;i<s.length;i++){
            const a=s[i-1],b=s[i],d=distance(a,b),n=Math.ceil(d*4),dx=(b.x-a.x)/d,dz=(b.z-a.z)/d;
            for(let j=0;j<n;j++){
                const t=j/n,x=a.x+t*d*dx,z=a.z+t*d*dz,h=field.height(x,z);
                const delta=field.height(x+dx*d/n,z+dz*d/n)-h;
                const grade=round(100*Math.abs(delta)*n/d);
                const side=round(50*Math.abs(field.height(x-dz,z+dx)-field.height(x+dz,z-dx)));
                const offset=round(a.y==null?0:a.y+(b.y-a.y)*t-h);
                const flags=[];
                if(grade>limit)flags.push('grade');
                if(Math.abs(delta)>.06)flags.push('step');
                if(Math.abs(offset)>.08)flags.push(offset>0?'above':'below');
                if(side>6)flags.push('cross');
                const hit=blockers(x,z).find(o=>Math.hypot(o.x-x,o.z-z)<1.1+(o.radius??.45));
                if(hit)flags.push(hit.type||'obstacle');
                const p={m:round(run+j*d/n),x:round(x),z:round(z),grade,side,offset,flags};
                max=Math.max(max,grade);cross=Math.max(cross,side);points.push(p);
            }
            run+=d;
        }
        let a=0,b=0;
        for(let i=0;i<points.length;i++){
            const p=points[i];
            while(a<i&&points[a+1].m<=p.m-3)a++;
            while(b<points.length-1&&points[b].m<p.m+3)b++;
            const l=points[a],h=points[b];
            if(p.m-l.m>=3&&h.m-p.m>=3){
                const angle=Math.atan2(p.x-l.x,p.z-l.z)-Math.atan2(h.x-p.x,h.z-p.z);
                if(Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle)))>6/4.8)p.flags.push('turn');
            }
            if(p.flags.length)issues.push(p);
        }
        return {id:r.to||r.item?.id||index,limit,max,cross,issues,points};
    });
}
module.exports={survey,routes};
if(require.main===module)console.log(JSON.stringify(survey(load())));
