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

test('E1: у каждого здания города своя картинка на вывеске, картинка рисуется внутри квадрата',()=>{
    const styles=['shop','cafe','bakery','hospital','police','fire','school','post','office'];
    const kinds=styles.map(s=>signs.pictureFor(s,''));
    assert.deepEqual(kinds,styles,'каждый вид здания получает свою картинку');
    assert.equal(new Set(kinds).size,styles.length,'две разные вывески не делят одну картинку');
    assert.equal(signs.pictureFor('house',''),'','у жилого дома нет картинки');
    assert.equal(signs.pictureFor('shop','Кафе у фонтана'),'cafe');
    assert.equal(signs.pictureFor('shop','Автосервис'),'garage');
    let box=null;
    const point=(x,y)=>{box.push([x,y]);};
    const g={save(){},restore(){},translate(){},scale(){},rotate(){},fillRect(x,y,w,h){point(x,y);point(x+w,y+h);},strokeRect(x,y,w,h){point(x,y);point(x+w,y+h);},
        beginPath(){},closePath(){},fill(){},stroke(){},moveTo:point,lineTo:point,arc(x,y,r){point(x-r,y-r);point(x+r,y+r);},
        ellipse(x,y,rx,ry){point(x-rx,y-ry);point(x+rx,y+ry);},quadraticCurveTo(a,b,x,y){point(x,y);},bezierCurveTo(a,b,c,d,x,y){point(x,y);}};
    for(const k of [...styles,'garage','tractor']){
        box=[];
        assert.ok(signs.picture(g,k,0,0,100,'#123456'),k);
        assert.ok(box.length>3,k+' рисует что-то');
        if(k!=='garage'&&k!=='tractor')for(const [x,y] of box)assert.ok(x>=-8&&x<=108&&y>=-8&&y<=108,k+' не вылезает за квадрат: '+x+','+y);
    }
    assert.equal(signs.picture(g,'nothing',0,0,100,'#000'),false);
});
