'use strict';
// Снимки окна гаража (walk/garage-thumbs/): у каждой машины и у техники есть настоящий снимок
// для каждой кнопки, иначе в окне останется плоский рисунок. Переснять всё одной командой:
//   python3 voxel-field/tools/garage-thumbs.py voxel-field/walk/garage-thumbs
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const walk=path.join(__dirname,'../walk'),dir=path.join(walk,'garage-thumbs');
const garage=fs.readFileSync(path.join(walk,'garage.js'),'utf8');
const race=fs.readFileSync(path.join(walk,'race-garage.js'),'utf8');
const physics=fs.readFileSync(path.join(walk,'car-physics.js'),'utf8');
const index=JSON.parse(fs.readFileSync(path.join(dir,'index.json'),'utf8'));

// Цвета и наборы берём прямо из кода гаража: новая краска без снимка — тест падает.
const list=name=>{const m=new RegExp('const '+name+'=\\[([^\\]]+)\\]').exec(garage);assert.ok(m,'нет '+name+' в garage.js');
    return m[1].split(',').map(s=>Number(s.trim()).toString(16).padStart(6,'0'));};
const paints=list('paints'),rims=list('rims'),neons=list('neons');
const farmKits=Object.fromEntries([...(/farmKits=\{([^}]+)\}/.exec(garage)[1]).matchAll(/(\w+):\[([^\]]*)\]/g)].map(m=>[m[1],m[2].match(/\w+/g)||[]]));
const kits=/\['bull','winch','rack','snork','flares','sliders','rear'\]/.test(garage)?['bull','winch','rack','snork','flares','sliders','rear']:null;
const sets=[...(/const sets=\{([^]*?)\n\};/.exec(race)[1]).matchAll(/^\s*(\w+):\{/gm)].map(m=>m[1]);
const carModels=[...(/var carSpecs=\{([^]*?)\};/.exec(physics)[1]).matchAll(/^\s*(\w+):\{/gm)].map(m=>m[1]);

function carIds(){
    const ids=['base',...paints.map(c=>'paint-'+c),...rims.map((_,i)=>'rim-'+i),'tyre-0','tyre-1','tyre-2','race-1','race-2',
        'brake-0','brake-1','brake-2','engine-0','engine-1','engine-2','engine-3','lift--1','lift-0','lift-1','drive-0','drive-1','drive-2',
        ...kits.map(k=>'kit-'+k),'neon-0',...neons.map(c=>'neon-'+c),'wing-0','wing-1',...sets.map(k=>'set-'+k)];
    for(let n=0;n<10;n++)ids.push('num-'+n);
    return ids;
}
const farmIds=k=>['base',...paints.map(c=>'paint-'+c),'tyre-0','tyre-1','tyre-2',...farmKits[k].map(x=>'kit-'+x)];
const webp=f=>{const b=fs.readFileSync(f);return b.length>2000&&b.toString('latin1',0,4)==='RIFF'&&b.toString('latin1',8,12)==='WEBP';};

test('код гаража прочитан: цвета, обвес, наборы, машины',()=>{
    assert.equal(paints.length,12);assert.equal(rims.length,6);assert.equal(neons.length,5);
    assert.ok(kits);assert.deepEqual(sets,['mud','ring','drift']);
    assert.deepEqual(Object.keys(farmKits),['tractor','jcb','tipper']);
    assert.deepEqual(carModels,['hatchback','Hybrid','suv','niva','zhiguli','muscle','coupe','supercar']);
});
test('каждая машина игры снята со всеми деталями',()=>{
    for(const m of carModels){
        assert.ok(index[m],`у машины ${m} нет снимков — запусти tools/garage-thumbs.py`);
        for(const id of carIds()){
            assert.ok(index[m].includes(id),`${m}: нет снимка ${id}`);
            assert.ok(webp(path.join(dir,m,id+'.webp')),`${m}/${id}.webp нет или битый`);
        }
    }
});
test('трактор, JCB и самосвал сняты: цвет, шины, мигалка, фары, балласт',()=>{
    for(const k of Object.keys(farmKits)){
        const m='farm-'+k;
        assert.ok(index[m],`нет снимков техники ${m}`);
        for(const id of farmIds(k)){
            assert.ok(index[m].includes(id),`${m}: нет снимка ${id}`);
            assert.ok(webp(path.join(dir,m,id+'.webp')),`${m}/${id}.webp нет или битый`);
        }
    }
});
test('окно гаража берёт снимки и для техники, рисунок — только если снимка нет',()=>{
    assert.match(garage,/pic\('tyre-'\+n,farmTyreArt\(n\)\)/);
    assert.match(garage,/pic\('kit-'\+k,farmArt\(k\)\)/);
    assert.match(garage,/garage-thumbs\/index\.json/);
    assert.doesNotMatch(garage,/hasPics=c=>!!c&&!c\.farm/,'техника снова без снимков');
});
