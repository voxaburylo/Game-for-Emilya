const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
test('market dispose leaves its group in root so city-parts frees it',()=>{
    const src=fs.readFileSync(path.join(__dirname,'../walk/market.js'),'utf8');
    const body=src.slice(src.indexOf('function dispose()'),src.indexOf('return {update,obstacles'));
    assert.ok(!/group\.removeFromParent\(\)/.test(body));
});
