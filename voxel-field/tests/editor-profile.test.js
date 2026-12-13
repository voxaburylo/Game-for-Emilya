'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../walk/person-look.js'),'utf8');
test('Редактор сохраняет имя, модель и внешность вместе и разрешает повтор после нехватки места',()=>{
    const map=new Map([['riverside.resident','resident'],['riverside.nick','Лена']]);
    const before=new Map(map);
    const localStorage={
        getItem:key=>map.get(key)??null,
        setItem(key,val){
            if(key===this.fail)throw Error('Quota');
            map.set(key,val);
        },
        removeItem:key=>map.delete(key)
    };
    const look=vm.runInNewContext(source+'\nPersonLook',{localStorage});
    const state={base:'mark',name:' <Марк> ',shape:{nose_size:.2}};
    for(const key of ['riverside.look','riverside.resident','riverside.nick']){
        localStorage.fail=key;
        assert.equal(look.saveProfile(state),false);
        assert.deepEqual(map,before);
    }
    localStorage.fail=null;
    assert.ok(look.saveProfile(state));
    assert.equal(map.get('riverside.nick'),'Марк');
    assert.equal(map.get('riverside.resident'),'mark');
    assert.equal(look.mine().shape.nose_size,.2);
    assert.equal(look.saveProfile({base:'missing'}),false);
    assert.equal(look.mine().base,'mark');
});
