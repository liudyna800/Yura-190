const fs=require('fs'), vm=require('vm'), assert=require('node:assert/strict');
const input=process.argv[2]||require('path').join(__dirname,'..','index.html'), s=fs.readFileSync(input,'utf8'), scripts=[...s.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
// CPU-only logic smoke test. Three.js math and geometry are real; DOM, audio, and GPU renderer are mocked.
const noop=()=>{}, els=new Map(), all=[];
function element(tag='div',id=''){
 const c=new Set(), e={tagName:tag.toUpperCase(),id,children:[],dataset:{},hidden:false,textContent:'',style:{setProperty:noop},classList:{add:x=>c.add(x),remove:x=>c.delete(x),contains:x=>c.has(x),toggle(x,on){on??=!c.has(x);on?c.add(x):c.delete(x);return on;}},append(...xs){for(let x of xs){this.children.push(x);if(x.id)els.set(x.id,x);}},appendChild(x){this.append(x);return x},remove(){},addEventListener:noop,setAttribute:noop,setPointerCapture:noop,releasePointerCapture:noop,hasPointerCapture:()=>false,click(){this.onclick?.({})},getContext(){return new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]??noop});}};
 if(id)els.set(id,e);all.push(e);return e;
}
for(let m of s.split('<script>')[0].matchAll(/<([a-z]+)[^>]*\bid="([^"]+)"[^>]*>/gi))element(m[1],m[2]);
const get=id=>els.get(id)??element('div',id);
for(let m of s.split('<script>')[0].matchAll(/<button[^>]*data-(k|weather)="([^"]+)"[^>]*>/g)){let b=element('button');b.dataset[m[1]]=m[2];}
for(let id of ['carsTab','mapsTab'])get('tabs').append(get(id));
const body=element('body'), nav=element('nav'), listeners={};
const sandbox={console,innerWidth:390,innerHeight:844,devicePixelRatio:2,performance:{now:()=>0},requestAnimationFrame:noop,setTimeout:noop,clearTimeout:noop,addEventListener:(id,fn)=>{listeners[id]=fn;},location:{reload:noop},localStorage:{getItem:()=>null,setItem:noop},document:{body,hidden:false,visibilityState:'visible',getElementById:get,createElement:element,querySelector:q=>q==='nav'?nav:null,querySelectorAll:q=>q==='[data-k]'?all.filter(x=>x.dataset.k):q==='[data-weather]'?all.filter(x=>x.dataset.weather):[],addEventListener:(id,fn)=>{listeners[id]=fn;}}};
sandbox.window=sandbox;const context=vm.createContext(sandbox);vm.runInContext(scripts[0],context);
const Renderer=class{constructor(){if(process.env.NO_WEBGL)throw Error('test WebGL unavailable');this.domElement=element('canvas');this.shadowMap={};}setPixelRatio(){}setSize(){}render(s,c){s.updateMatrixWorld(true);c.updateMatrixWorld(true);}};sandbox.THREE.WebGLRenderer=Renderer;
const tested=scripts[1].replace(/}\s*$/, 'globalThis.__testRun=source=>eval(source);\n}');
try{vm.runInContext(tested,context,{timeout:120000});}catch(e){console.error(e.stack);process.exit(2);}
const run=s=>sandbox.__testRun(s);
if(process.env.NO_WEBGL){assert.equal(typeof sandbox.__testRun,'undefined');assert.ok(all.some(e=>e.textContent.includes('WebGL')));console.log('WebGL fallback: PASS');process.exit(0);}
console.log('initialized',run('[level,model,cars.length,tracks.length,menu]'));
let errors=[];
for(let l=0;l<12;l++){try{run(`level=${l};urban=level===0;race=level===1;model=21;configure();garage(false);keys.KeyW=1;for(let i=0;i<100;i++)step(1/120);if(![x,y,z,v,u,rpm].every(Number.isFinite))throw Error("nonfinite");draw();`);console.log('map',l,'ok',run('[x,z,v]'));}catch(e){errors.push('map '+l+' '+e.stack);}}
for(let m=0;m<24;m++){try{run(`model=${m};level=11;urban=race=false;configure();garage(false);keys.KeyW=1;for(let i=0;i<20;i++)step(1/120);if(![x,y,z,v,u,rpm].every(Number.isFinite))throw Error("nonfinite");draw();`);}catch(e){errors.push('model '+m+' '+e.stack);}}
console.log('model checks',24-errors.filter(x=>x.startsWith('model')).length,'/24');
for(let m of [21,22,23]){try{
  const passed=run(`model=${m};level=2;urban=race=false;configure();garage(false);v=15;hit(14,0,1);for(let i=0;i<30;i++)step(1/120);let damaged=damage>0&&[x,y,z,v,u,damage].every(Number.isFinite);reset();damaged&&damage===0&&impactCount===0&&!replay`);
  assert.ok(passed);console.log('impact and reset',m,'PASS');
}catch(e){errors.push('impact '+m+' '+e.stack);}}

for(let test of [
 ['blur before audio',`garage(false);keys.KeyW=1;onblur();paused&&!keys.KeyW`,true],
 ['reset during replay',`garage(false);capture();simClock+=.2;capture();replayButton.click();$('reset').click();replay===null&&replayButton.textContent==='Повтор'`,true],
 ['replay return exact current world',`garage(false);capture();simClock+=.2;capture();x+=.37;let actualX=x;replayButton.click();applyFrame(replay.frames[0]);stopReplay();actualX===x`,true],
 ['cancel touch input',`garage(false);let b=document.querySelectorAll('[data-k]')[0];b.onpointerdown({pointerId:1});let down=keys[b.dataset.k]===1;b.onpointercancel({pointerId:1});down&&!keys[b.dataset.k]`,true],
 ['muted first click',`muted=false;ctx=undefined;$('sound').click();muted`,true],
 ['quality switches',`setPerformance('weak');setPerformance('eco');setPerformance('hd');qualityMode`,'hd'],
 ['pause clears throttle',`garage(false);keys.KeyW=1;$('pause').click();paused&&!keys.KeyW`,true],
 ['pause rejects movement input',`onkeydown({code:'KeyW',repeat:false,preventDefault:()=>{}});!keys.KeyW`,true],
 ['touch release after resume',`garage(false);let b=document.querySelectorAll('[data-k]')[4];b.onpointerdown({pointerId:1});let down=keys[b.dataset.k]===1;b.onpointerup({pointerId:1});down&&!keys[b.dataset.k]`,true]
])try{let actual=run(test[1]);assert.equal(actual,test[2]);console.log(test[0],'PASS')}catch(e){errors.push(test[0]+' '+e.stack)}
console.log('errors',errors);if(errors.length)process.exitCode=1;
