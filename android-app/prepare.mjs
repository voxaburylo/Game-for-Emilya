// Собирает игру из voxel-field/ в приложение: все файлы игры уходят внутрь установочного пакета.
//   www/                               — стартовая страница и мостик к телефону (основной модуль)
//   android/game/src/main/assets/public — вся игра (пакет ресурсов Google Play, ставится вместе с приложением)
// Сама игра не меняется: в две её страницы только добавляются строки <script>.
import {cpSync,existsSync,mkdirSync,readFileSync,readdirSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {dirname,join,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const here=dirname(fileURLToPath(import.meta.url));
// Нужны только сайту или разработке. index.html лежит в www/: один путь в двух модулях запрещён.
const SKIP=new Set(['tests','tools','api','supabase','.well-known','vercel.json','index.html','walk/sw.js']);
export const wanted=path=>!SKIP.has(path)&&!/(^|\/)\.[^/]*$|\.md$|\.sql$/.test(path);
export const PAGES=['walk/index.html','walk/people.html'];
const TAGS='<script src="/capacitor.js"></script><script src="/app-shell.js"></script>';
export function withShell(html){
    const out=html.replace(/<head[^>]*>/i,m=>m+TAGS);
    if(out===html)throw new Error('На странице нет <head>');
    return out;
}
// Предел Google Play: 1,5 ГБ на пакет ресурсов, 4 ГБ на всё приложение.
const LIMIT=1.5e9;

export function prepare({source=join(here,'../voxel-field'),www=join(here,'www'),pack=join(here,'android/game/src/main/assets/public')}={}){
    for(const dir of [www,pack]){rmSync(dir,{recursive:true,force:true});mkdirSync(dir,{recursive:true});}
    cpSync(source,pack,{recursive:true,filter:from=>{
        const path=relative(source,from).split(sep).join('/');
        return !path||wanted(path);
    }});
    for(const page of PAGES){const file=join(pack,page);writeFileSync(file,withShell(readFileSync(file,'utf8')));}
    cpSync(join(source,'index.html'),join(www,'index.html'));
    cpSync(join(here,'shell'),www,{recursive:true});
    cpSync(join(here,'node_modules/@capacitor/core/dist/capacitor.js'),join(www,'capacitor.js'));
    let bytes=0,files=0;
    for(const name of readdirSync(pack,{recursive:true})){
        const s=statSync(join(pack,name));
        if(s.isFile()){bytes+=s.size;files++;}
    }
    if(bytes>LIMIT)throw new Error('Игра больше 1,5 ГБ, Google Play не примет один пакет');
    return {bytes,files};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
    if(!existsSync(join(here,'node_modules')))throw new Error('Сначала npm ci');
    const {bytes,files}=prepare();
    console.log(`Игра внутри приложения: файлов ${files}, ${Math.round(bytes/1e6)} МБ`);
}
