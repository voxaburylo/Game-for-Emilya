// Собирает игру из voxel-field/ в приложение: все файлы игры уходят внутрь установочного пакета.
//   www/                               — стартовая страница и мостик к телефону (основной модуль)
//   android/game/src/main/assets/public — вся игра (пакет ресурсов Google Play, ставится вместе с приложением)
// Сама игра не меняется: в её страницы только добавляются строки <script>.
import {cpSync,existsSync,mkdirSync,readFileSync,readdirSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {dirname,join,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {crc32} from 'node:zlib';
import {execFileSync} from 'node:child_process';

const here=dirname(fileURLToPath(import.meta.url));
// Нужны только сайту или разработке. index.html лежит в www/: один путь в двух модулях запрещён.
const SKIP=new Set(['district','tests','tools','api','supabase','.well-known','vercel.json','index.html','walk/sw.js']);
export const wanted=path=>!SKIP.has(path)&&!/(^|\/)\.[^/]*$|\.md$|\.sql$/.test(path);
// Что телефон никогда не откроет: на качество картинки не влияет, а приложение легче на десятки мегабайт.
//  - обычная картинка, у которой есть сжатый двойник .ktx2: игра берёт двойника, а обычную — только если он не скачался
//    (в приложении все файлы на месте). Правило, у кого есть двойник, берём у самой игры (walk/ktx2-textures.js);
//  - рельеф стен для компьютера: на Android игра всегда берёт свой, с окончанием -s (walk/decor-data.js).
export function neverOpened(source){
    const THREE={TextureLoader:class{load(){}}};
    vm.runInNewContext(readFileSync(join(source,'walk/ktx2-textures.js'),'utf8'),{THREE});
    const has=path=>existsSync(join(source,path));
    return path=>{
        if(!path.startsWith('walk/'))return false;
        const file=path.slice(5);
        if(/^decor\/relief\/.*\.webp$/.test(file)&&!/-(?:ao|s)\.webp$/.test(file))return has(path.replace(/\.webp$/,'-s.webp'));
        // Миниатюры в меню показываются обычными картинками, здесь лишний как раз двойник.
        if(/^decor\/thumb-/.test(file))return file.endsWith('.ktx2')&&has(path.replace('.ktx2','.jpg'));
        // У этих моделей есть облегчённая пара для телефона, на Android берётся только она.
        const pair=/^(city\/(?:ua|inside)\/[\w-]+)\.glb$/.exec(file);
        if(pair&&!pair[1].endsWith('-lite'))return has('walk/'+pair[1]+'-lite.glb');
        // Прочие картинки из models/ нужны меню и странице карьера (она двойников не знает): их не трогаем.
        const twin=/^mh\/[^/]+\.webp$/.test(file)?file.replace(/\.webp$/,'.ktx2'):
            file.startsWith('models/')&&!/^models\/(?:forest-(?:oak|pine|spruce|birch)|river-sand|wild-plants)\./.test(file)?null:THREE.KTX2Twin(file);
        return !!twin&&has('walk/'+twin);
    };
}
export const PAGES=['walk/index.html','walk/people.html','walk/quarry.html'];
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
    const spare=neverOpened(source);
    cpSync(source,pack,{recursive:true,filter:from=>{
        const path=relative(source,from).split(sep).join('/');
        return !path||wanted(path)&&!spare(path);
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
// Маленький установщик: код и меню внутри, тяжёлое (модели, картинки, звуки, ролики) — списком files.txt.
// Берёт уже собранную игру. commit — откуда докачать то, что на сайте успели заменить.
const HEAVY=/^walk\/.*\.(?:glb|ktx2|webp|jpg|png|mp4|mp3|bin|mesh|rig)$/;
const KEEP=/^walk\/loading-(?:valley|river|logo|dog)\.webp$/;
export function prepareSmall({commit,site,repo,pack=join(here,'android/game/src/main/assets/public'),out=join(here,'android/small/assets')}){
    rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
    const list=[`https://${site}/ https://raw.githubusercontent.com/${repo}/${commit}/voxel-field/`];
    let bytes=0;
    cpSync(pack,join(out,'public'),{recursive:true,filter:from=>{
        const path=relative(pack,from).split(sep).join('/');
        if(!HEAVY.test(path)||KEEP.test(path))return true;
        const data=readFileSync(from);
        bytes+=data.length;list.push(`${data.length} ${crc32(data).toString(16)} ${path}`);
        return false;
    }});
    cpSync(join(here,'first-run.html'),join(out,'public/index.html'));
    writeFileSync(join(out,'files.txt'),list.join('\n')+'\n');
    return {files:list.length-1,bytes};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
    if(!existsSync(join(here,'node_modules')))throw new Error('Сначала npm ci');
    const {bytes,files}=prepare();
    console.log(`Игра внутри приложения: файлов ${files}, ${Math.round(bytes/1e6)} МБ`);
    if(process.argv.includes('--small')){
        const git=(...args)=>execFileSync('git',args,{cwd:here,encoding:'utf8'}).trim();
        // Коммит main, с которого взята игра: он уже есть на GitHub.
        const commit=git('merge-base','HEAD','origin/main');
        if(git('diff','--name-only',commit,'--','../voxel-field'))throw new Error('Игра отличается от origin/main: докачивать будет нечего');
        const {hostname}=JSON.parse(readFileSync(join(here,'capacitor.config.json'),'utf8')).server;
        const s=prepareSmall({commit,site:hostname,repo:'voxaburylo/game-for-emilya'});
        console.log(`Маленький установщик: докачает файлов ${s.files}, ${Math.round(s.bytes/1e6)} МБ`);
    }
}
