'use strict';
// Как машина держит дорогу на сухом, мокром, в луже, на снегу и с грязью на шинах. Расчёт на той же физике, что в игре.
// node voxel-field/tools/road-grip.cjs [модель …]
const {bench}=require('../tests/road-grip-bench.cjs');
(async()=>{
    for(const model of process.argv.length>2?process.argv.slice(2):['hatchback','suv','supercar'])
        for(const [name,o] of Object.entries({'сухо':{},'мокро':{wet:1},'лужа':{wet:1,pool:true},'снег':{snow:.9},'укатан':{pack:true},'грязь':{caked:1},'грязь+дождь':{caked:1,wet:1}})){
            const r=await bench(model,o);
            console.log(model.padEnd(10),name.padEnd(12),'тормозной путь с 60 км/ч',r.stop.toFixed(1),'м · круг на 43 км/ч радиус',r.radius.toFixed(1),'м · занос',r.drift.toFixed(0)+'° · 0–50 км/ч',r.launch.toFixed(1),'с · волчок',r.spun);
        }
})();
