'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const signs=vm.runInNewContext(fs.readFileSync(require.resolve('../ui/signs.js'),'utf8')+'\nWalkSigns');
test('заголовки, цены и широкие имена остаются внутри таблички',()=>{
    const lines=[];
    const g={canvas:{width:512,height:256},
        save(){},restore(){},translate(){},scale(){},fillRect(){},beginPath(){},arc(){},fill(){},moveTo(){},lineTo(){},
        measureText(t){return {width:t.length*Number(this.font.split(' ')[1].slice(0,-2))*.94};},
        fillText(t,x,y,maxWidth){
            const w=Math.min(this.measureText(t).width,maxWidth);
            assert.ok(x-w/2>=12&&x+w/2<=500&&y>=20&&y<=236,t);
            lines.push(t);
        }};
    for(const [kind,title,...rows] of [
        ['tractor','Сельхозтехника','Трактор · ₵ 400','Прицеп · ₵ 120'],
        ['home','УЧАСТОК','Щ'.repeat(16)],['market','ПОД БИЗНЕС','участок · 200 ₵'],
        ['bin','Свалка','Сдай мусор здесь']
    ]){
        signs.board(g,kind,title,rows);
        assert.deepEqual(lines.splice(0),[title,...rows]);
    }
});
