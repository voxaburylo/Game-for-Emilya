// t = 0..1 по сцене. Камеры в игровых метрах, L — середина между двумя числами.
// Порядок сцен в ролике — в join.sh; для переходов между территориями это же время записано в walk/zones.js.
module.exports={
 // Домик строится прямо в памяти стенда (house.js), в игру он не попадает.
 home:{hero:[-18,42],yaw:Math.PI,run:true,sim:200,build:'house.js',cam:"t=>[L(-11.6,-14.2,t),G(-13,40.5)+L(1.25,1.6,t),L(41,41.6,t),L(-17.6,-18,t),G(-18,30)+L(1.75,1.7,t),29.5,50]"},
 river:{hero:[9.4,43.6],yaw:Math.PI,run:true,sim:200,cam:"t=>[L(8,6.4,t),G(8,46)+L(1.35,2.1,t),L(46.4,45,t),L(8.6,8.4,t),G(9,20)+L(1.7,1.9,t),20,50]"},
 square:{hero:[57.4,-2.6],yaw:1.5708,run:true,sim:300,cam:"t=>[L(55.4,57.2,t),L(11,11.8,t),L(-1.2,-2.4,t),L(64.5,66,t),L(10.9,10.8,t),L(-7.5,-8,t),48]"},
 race:{ring:true,sim:240,cam:"t=>{const d=__g.raceLife.drivers.find(d=>d.track==='ring'&&d.car);const c=d.car,r=c.yaw??c.mesh.rotation.y,y=__g.ground(c.x,c.z),a=L(.5,-.4,t),D=L(7.6,6.2,t);return [c.x+Math.sin(r+a)*D,y+L(1.7,1.5,t),c.z+Math.cos(r+a)*D,c.x,y+.85,c.z,48];}"},
 quarry:{hero:[322,110],yaw:1.5,sim:420,cam:"t=>[L(317,320.5,t),G(318,99)+L(2.6,1.9,t),L(100.5,98,t),L(330,331.5,t),G(331,80)+L(1.6,1.9,t),80,48]"},
};
