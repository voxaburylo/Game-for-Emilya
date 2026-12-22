'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {WALK}=require('../tools/harness');

test('Касание воды (в том числе вплавь) не разбирает модели рыбалки, а только докачивает их',()=>{
    const src=fs.readFileSync(path.join(WALK,'river.js'),'utf8');
    const line=src.split('\n').find(l=>l.includes('FishingGame.offer('));
    assert.ok(line,'значок рыбалки над водой');
    assert.ok(line.includes('FishingGame.warm()'));
    assert.ok(!line.includes('FishingGame.preload()'),'preload на касании воды вызывал замирание');
});
