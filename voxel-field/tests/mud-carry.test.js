'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {roadMud,roadMudAt,layRoadMud,ageRoadMud}=require('../walk/mud-carry.js');
test('Грязь на асфальте: лежит там, где проехали, дождь её смывает, память не растёт',()=>{
    assert.equal(roadMudAt(3,4),0);
    layRoadMud(3,4,.8);
    assert.ok(roadMudAt(3.1,4.1)>.75&&roadMudAt(5,4)===0);
    layRoadMud(3,4,.2);assert.ok(roadMudAt(3,4)>.75,'чистое колесо не стирает грязь');
    ageRoadMud(60);const dry=roadMudAt(3,4);
    ageRoadMud(60,1);const rain=roadMudAt(3,4);
    assert.ok(dry>.6&&rain<dry*.3,'сухо '+dry.toFixed(2)+', после дождя '+rain.toFixed(2));
    for(let i=0;i<7000;i++)layRoadMud(i,-900,.5);
    assert.equal(roadMud.cells.size,roadMud.limit);
    for(const [x,z] of [[-512.4,700],[300,-300]]){layRoadMud(x,z,.5);assert.ok(roadMudAt(x,z)>.4);}
});
