'use strict';
// node tools/landscape-audit.js > survey.json. Coordinates in metres, slopes in %.
// Sample the triangulated surface, not just the survey points in city-roads.js.
const {load,WALK}=require('./harness');
const vm=require('node:vm'),fs=require('node:fs');
function stock(){
    const c=vm.createContext({console});
    vm.runInContext(fs.readFileSync(WALK+'/tractor.js','utf8'),c);
    return [['tractor',1.05,2.03],['jcb',1,2.7],['trailer',1.2325,1.8125]].map(([type,hw,hd])=>{
        const {x,z,yaw}=c.displayParking(type);
        return {x,z,rot:yaw,hw,hd,type};
    });
}
function gap(p,x,z){
    const dx=x-p.x,dz=z-p.z;
    if(p.hw==null)return Math.hypot(dx,dz)-(p.r??p.radius??.45);
    const a=Math.cos(p.rot||0),b=Math.sin(p.rot||0);
    return Math.hypot(Math.max(0,Math.abs(a*dx-b*dz)-p.hw),Math.max(0,Math.abs(b*dx+a*dz)-p.hd));
}
function routes({plan}){
    const streets=plan.live.roads.filter(r=>['lane','asphalt','dirt'].includes(r.kind));
    return [...plan.roads,...streets];
}
const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
function survey(game,roads=routes(game),placed=[]){
    const {field,world}=game;
    const cells=new Map(),obstacles=[...stock(),...placed];
    for(const [x,z,type] of world.plants)if(/^(forest_|wild_rock)/.test(type))obstacles.push({x,z,type});
    const round=x=>Math.round(x*1000)/1000;
    function blockers(x,z){
        const i=Math.floor(x/8),j=Math.floor(z/8),k=i+8192*j;
        if(!cells.has(k)){
            const list=obstacles.filter(o=>Math.abs(x-o.x)<12+(o.hw||0)+(o.hd||0)&&Math.abs(z-o.z)<12+(o.hw||0)+(o.hd||0));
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
                const hit=blockers(x,z).find(o=>gap(o,x,z)<1.05);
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
module.exports={survey,routes,stock};
if(require.main===module){
    const placed=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2],'utf8')):[];
    console.log(JSON.stringify(survey(load({access:true}),undefined,placed)));
}
