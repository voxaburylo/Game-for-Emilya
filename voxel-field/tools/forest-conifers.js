'use strict';
// Offline builder of the spruce and the pine: a trunk with whole boughs (tools/forest-boughs.py).
// Every bough is a sheet of 3 x 3 points: folded along its midrib, bent along its length,
// with a second set of faces for the underside. Wood that is lost to the eye beyond 30 m
// (branches inside the pine crown) comes last in the index, see distantTree() in frontier.js.
const fs=require('node:fs'),path=require('node:path');
const {Vector3}=require('../walk/three.min.js');
const conifers=['spruce','pine'];
const SIZE=1148,BARK=164,CELL=[328,574],TOP=5;

function build(tree){
    const verts=[],wood=[],leaves=[],twigs=[];
    // Repeatable scatter: the same file on every run.
    let seed=tree==='spruce'?5:11;
    const rnd=(a,b)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return a+(b-a)*seed/4294967296;};
    const height=tree==='spruce'?8.5:9.4;
    function vertex(p,n,u,v){return verts.push([p.x,p.y,p.z,n.x,n.y,n.z,u,v])-1;}
    function tube(out,sides,rings,cap){
        const rows=rings.map(([x,y,z,r],i)=>{
            const a=rings[Math.max(0,i-1)],b=rings[Math.min(rings.length-1,i+1)];
            const t=new Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
            const u=new Vector3(Math.abs(t.x)>.9?0:1,0,Math.abs(t.x)>.9?1:0);u.addScaledVector(t,-u.dot(t)).normalize();
            const w=new Vector3().crossVectors(t,u),row=[];
            for(let j=0;j<=sides;j++){
                const q=j%sides*2*Math.PI/sides,n=u.clone().multiplyScalar(Math.cos(q)).addScaledVector(w,Math.sin(q));
                const wave=r*(1+(sides>5?.06*Math.sin(3*q+i*.7):0));
                // The strip runs to its far side and back again: no seam around the trunk.
                row.push(vertex(new Vector3(x,y,z).addScaledVector(n,wave),n,.007+.128*(1-Math.abs(1-2*j/sides)),
                    .01+.98*Math.max(0,Math.min(1,y/height))));
            }
            return row;
        });
        for(let i=1;i<rows.length;i++)for(let j=0;j<sides;j++){
            const a=rows[i-1][j],b=rows[i-1][j+1],c=rows[i][j+1],d=rows[i][j];
            // u, w and t are right-handed: the outside is a, b, c.
            out.push(a,b,c,a,c,d);
        }
        for(const [row,flip] of cap?[[rows[0],true],[rows.at(-1),false]]:[[rows[0],true],[rows.at(-1),false]])
            for(let j=1;j<sides-1;j++)out.push(...flip?[row[0],row[j+1],row[j]]:[row[0],row[j],row[j+1]]);
    }
    const crown=new Vector3(0,tree==='spruce'?3.2:6.2,0);
    // dir: heading of the bough; pitch at the socket; lift: how much its end turns up (+) or down (-).
    function bough(from,yaw,pitch,length,width,{lift=0,fold=.34,roll=0,cell=0,up=null}={}){
        const start=verts.length,x0=BARK+cell%3*CELL[0],y0=Math.floor(cell/3)*CELL[1];
        const out=new Vector3(Math.sin(yaw),0,Math.cos(yaw)),p=from.clone();
        for(let row=0;row<3;row++){
            const a=pitch+lift*row/2,t=out.clone().multiplyScalar(Math.cos(a));t.y=Math.sin(a);
            if(row)p.addScaledVector(t,length/2);
            const side=new Vector3(out.z,0,-out.x),n=new Vector3().crossVectors(t,side).normalize();
            if(n.y<0&&!up)n.negate();
            side.applyAxisAngle(t,roll);n.applyAxisAngle(t,roll);
            for(let col=-1;col<=1;col++){
                const q=p.clone().addScaledVector(side,col*width/2).addScaledVector(n,col?-fold*width/2:0);
                const soft=q.clone().sub(crown);soft.y*=.35;soft.normalize().multiplyScalar(.75).add(n.clone().multiplyScalar(.35));
                soft.addScaledVector(side,col*.25);soft.y=Math.max(.55,soft.y+.62);soft.normalize();
                vertex(q,soft,(x0+4+(CELL[0]-8)*(col+1)/2)/SIZE,1-(y0+CELL[1]-3-(CELL[1]-6)*row/2)/SIZE);
            }
        }
        for(const row of [0,1])for(const col of [0,1]){
            const a=start+row*3+col,b=a+1,c=a+4,d=a+3;
            // Fold and bend stay the same from both sides: one diagonal for both windings.
            leaves.push(a,b,c,a,c,d,c,b,a,d,c,a);
        }
    }
    const at=(rings,y)=>{
        for(let i=1;i<rings.length;i++)if(y<=rings[i][1]||i===rings.length-1){
            const a=rings[i-1],b=rings[i],k=(y-a[1])/(b[1]-a[1]);
            return new Vector3(a[0]+(b[0]-a[0])*k,y,a[2]+(b[2]-a[2])*k);
        }
    };
    const foot=-.52;
    if(tree==='spruce'){
        const trunk=[[0,foot,0,.37],[.01,.12,0,.235],[0,.6,.01,.19],[.02,2.6,-.02,.15],[.05,4.8,.02,.1],[.03,7.9,.01,.02]];
        tube(wood,8,trunk,true);
        const counts=[4,4,4,4,4,4,4,3,3,3,2,2];
        counts.forEach((n,i)=>{
            const k=i/(counts.length-1),y=2.15+5.55*Math.pow(k,.94),turn=i*2.4;
            for(let j=0;j<n;j++){
                const h=y+rnd(-.26,.26)*(1-k*.6),length=(.42+1.62*Math.pow(1-k,.82))*rnd(.88,1.12);
                bough(at(trunk,h),turn+j*2*Math.PI/n+rnd(-.2,.2),.34*k-.36*(1-k)+rnd(-.15,.12),length,length*rnd(.80,.92)+.1,
                    {lift:.26,fold:.42,roll:rnd(-.34,.34),cell:Math.floor(rnd(0,4.99))});
            }
        });
        for(const yaw of [.3,.3+Math.PI/2])bough(at(trunk,7.05),yaw,1.5,1.42,.78,{fold:0,cell:TOP,up:true});
    }else{
        const trunk=[[0,foot,0,.36],[.01,.12,0,.235],[.03,.7,-.03,.195],[.09,3.2,.04,.165],[.13,5.4,.1,.125],[.05,8.3,.2,.04]];
        tube(wood,8,trunk,true);
        const tips=11;
        for(let i=0;i<tips;i++){
            const k=i/(tips-1),y=4.05+3.9*k,yaw=i*2.4+rnd(-.25,.25),reach=(1.42-.95*k*k)*rnd(.8,1.15);
            const rise=.18+.55*k+rnd(-.1,.1),from=at(trunk,y),dir=new Vector3(Math.sin(yaw)*Math.cos(rise),Math.sin(rise),Math.cos(yaw)*Math.cos(rise));
            const mid=from.clone().addScaledVector(dir,reach*.55);mid.y-=.07;
            const end=from.clone().addScaledVector(dir,reach);
            const r=.062-.028*k;
            tube(twigs,4,[[from.x,from.y,from.z,r],[mid.x,mid.y,mid.z,r*.75],[end.x,end.y,end.z,r*.4]],true);
            const size=1.62-.34*k;
            for(const s of [-1,1])bough(from.clone().lerp(end,s<0?.62:.84),yaw+s*.42+rnd(-.1,.1),rise*.5+.10+(s>0?.34:0),size*rnd(.9,1.08),size*rnd(.92,1.05),
                {lift:.42,fold:.30,roll:s*.38,cell:Math.floor(rnd(0,4.99))});
        }
        for(let i=0;i<4;i++)bough(at(trunk,7.75+.1*i),i*1.6+.4,.85+.12*(i%2),1.35,1.3,{lift:.35,fold:.25,cell:i%2?TOP:i});
    }
    const index=[...wood,...leaves,...twigs];
    const out=Buffer.alloc(8+verts.length*32+index.length*2);
    out.writeUInt32LE(verts.length);out.writeUInt32LE(index.length,4);
    let o=8;
    for(const v of verts)for(const x of v)o=out.writeFloatLE(x,o);
    for(const i of index)o=out.writeUInt16LE(i,o);
    return out;
}

module.exports={conifers,build};
if(require.main===module)for(const tree of conifers){
    const file=path.join(__dirname,'../walk/forest_'+tree+'.mesh'),old=fs.readFileSync(file),data=build(tree);
    let box=[9,9,9,-9,-9,-9];
    for(let i=0;i<data.readUInt32LE(0);i++)for(let a=0;a<3;a++){const x=data.readFloatLE(8+i*32+a*4);box[a]=Math.min(box[a],x);box[a+3]=Math.max(box[a+3],x);}
    console.log(tree,old.readUInt32LE(4)/3,'→',data.readUInt32LE(4)/3,'triangles',box.map(x=>x.toFixed(2)).join(' '));
    if(process.argv.includes('--write'))fs.writeFileSync(file,data);
}
