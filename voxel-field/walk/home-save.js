'use strict';
// Keep the v1 wire formats. Take one immutable local snapshot before the
// first change by 19.1. Refuse to replace a newer value from another tab.
function writeHomeSave(key,previous,value){
    if(localStorage.getItem(key)!==previous)throw new Error('Сохранение изменилось. Перезагрузи игру.');
    const next=JSON.stringify(value);
    if(next===previous)return previous;
    const backup=key+'.before-19.1';
    if(previous!==null&&localStorage.getItem(backup)===null)localStorage.setItem(backup,previous);
    localStorage.setItem(key,next);
    return next;
}

function furnitureRecords(data){
    if(!Array.isArray(data)||data.some(row=>!row||typeof row.id!=='string'||!row.id))
        throw new Error('Неизвестный формат мебели. Сохранение оставлено без изменений.');
    return data;
}
