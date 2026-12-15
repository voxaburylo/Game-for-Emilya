'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {inflateSync}=require('node:zlib');

// Both the old grayscale icon and the colour replacement are 8-bit PNGs with alpha.
function* pixels(png){
    const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
    assert.ok(png[24]===8 && [4,6].includes(png[25]) && png[28]===0);
    const channels=png[25]===4?2:4,stride=width*channels,parts=[];
    for(let i=8;i<png.length;){
        const size=png.readUInt32BE(i);
        if(png.toString('ascii',i+4,i+8)==='IDAT')parts.push(png.subarray(i+8,i+8+size));
        i+=size+12;
    }
    const data=inflateSync(Buffer.concat(parts));
    assert.equal(data.length,height*(stride+1));
    let prev=Buffer.alloc(stride);
    for(let i=0;i<data.length;i+=stride+1){
        const filter=data[i],row=data.subarray(i+1,i+1+stride);
        assert.ok(filter<=4);
        for(let j=0;j<stride;j++){
            const a=row[j-channels]||0,b=prev[j],c=prev[j-channels]||0;
            const pa=Math.abs(b-c),pb=Math.abs(a-c),pc=Math.abs(a+b-2*c);
            const paeth=pa<=pb&&pa<=pc?a:pb<=pc?b:c;
            row[j]+=[0,a,b,(a+b)>>1,paeth][filter];
        }
        for(let j=0;j<stride;j+=channels){
            yield channels===4?row.subarray(j,j+4):[row[j],row[j],row[j],row[j+1]];
        }
        prev=row;
    }
}

test('На прозрачном значке урожая малины видны красная ягода и зелёные чашелистики',()=>{
    const file=require.resolve('../walk/models/harvest-raspberry.png');
    let total=0,clear=0,red=0,green=0;
    for(const [r,g,b,a] of pixels(fs.readFileSync(file))){
        total++;
        if(!a)clear++;
        if(a<128)continue;
        if(r>100 && r>g+40 && r>b+25)red++;
        if(g>60 && g>r+10 && g>b+20)green++;
    }
    assert.ok(clear>total*.1,'Нужен прозрачный фон');
    assert.ok(red>total*.15,'Красных пикселей ягоды: '+red+' из '+total);
    assert.ok(green>total*.005,'Зелёных пикселей чашелистиков: '+green+' из '+total);
});
