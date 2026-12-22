// t = 0..1 по сцене. Камеры в игровых метрах.
const lerp=(a,b,t)=>a+(b-a)*t;
module.exports={
 river:{hero:[9.5,38],yaw:3.02,run:true,sim:200,cam:"t=>[L(-5,-2.5,t),L(11.2,12.4,t),L(47,43,t),L(8,10,t),L(8.8,8.8,t),L(14,10,t),L(46,50,t)]"},
 square:{hero:[57.4,-2.6],yaw:1.5708,run:true,sim:300,cam:"t=>[L(55.4,57.2,t),L(11,11.8,t),L(-1.2,-2.4,t),L(64.5,66,t),L(10.9,10.8,t),L(-7.5,-8,t),48]"},
 park:{hero:[259.8,75.8],yaw:0,run:true,sim:260,cam:"t=>[L(261.5,260,t),L(10.9,11.9,t),L(73.5,80,t),L(259,258.6,t),L(12.9,14.2,t),98,54]"},
 race:{ring:true,sim:240,cam:"t=>{const d=__g.raceLife.drivers.find(d=>d.track==='ring'&&d.car);const c=d.car,r=c.yaw??c.mesh.rotation.y,y=__g.ground(c.x,c.z),a=L(.9,-.35,t),D=L(8.5,6.4,t);return [c.x+Math.sin(r+a)*D,y+L(1.7,1.5,t),c.z+Math.cos(r+a)*D,c.x,y+.85,c.z,48];}"},
};
