'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const storage=new Map();
const ctx=vm.createContext({localStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)}});
const Look=vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/person-look.js'),'utf8')+'\nPersonLook',ctx);

test('Улыбка и брови сохраняются для каждой модели, временная эмоция остаётся в редакторе',()=>{
    for(const base of Object.keys(Look.BASES)){
        Look.save({base,name:'Миша',preview:'angry',shape:{smile:.76,browLift:.34,wink:1,open:1}});
        const look=Look.mine();
        assert.equal(look.shape.smile,.76,base);
        assert.equal(look.shape.browLift,.34,base);
        assert.ok(!('preview' in look) && !('wink' in look.shape) && !('open' in look.shape));
        assert.deepEqual(Look.clean(JSON.parse(JSON.stringify(look))),look);
    }
    for(const preset of Look.presets){
        const shape=Look.clean({...preset,shape:{...preset.shape,smile:2,browLift:-1}}).shape;
        assert.equal(shape.smile,1,preset.name);
        assert.equal(shape.browLift??0,0,preset.name);
        for(const [key,value] of Object.entries(preset.shape))assert.equal(shape[key]??0,value,preset.name);
    }
});

test('Возврат к старому облику сбрасывает мимику, сохраняя форму лица',async()=>{
    const values={},noop=()=>{};
    const p={names:['cheeks'],set:(key,value)=>values[key]=value,
        resetSkin:noop,hair:noop,cloth:noop,makeup:noop,wardrobe:noop,dress:noop};
    const old=Look.clean({base:'lina',shape:{cheeks:.4}});
    await Look.apply(p,Look.clean({...old,shape:{smile:.88,browLift:.26}}));
    assert.equal(values.smile,.88);
    assert.equal(values.browLift,.26);
    await Look.apply(p,old);
    assert.equal(values.smile,0);
    assert.equal(values.browLift,0);
    assert.equal(values.cheeks,.4*1.3);
});
