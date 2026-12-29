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
if(process.env.AUTO_WEAK)sandbox.navigator={hardwareConcurrency:4,deviceMemory:4};
sandbox.window=sandbox;const context=vm.createContext(sandbox);vm.runInContext(scripts[0],context);
const Renderer=class{constructor(){if(process.env.NO_WEBGL)throw Error('test WebGL unavailable');this.domElement=element('canvas');this.shadowMap={};}setPixelRatio(){}setSize(){}render(s,c){s.updateMatrixWorld(true);c.updateMatrixWorld(true);if(true){const T=sandbox.THREE,f=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));let calls=0,triangles=0,instances=0;s.traverseVisible(o=>{if(!o.isMesh&&!o.isLineSegments)return;if(o.frustumCulled&&!f.intersectsObject(o))return;const n=o.isInstancedMesh?o.count:1;if(n<=0)return;calls++;instances+=n;triangles+=n*((o.geometry.index?.count||o.geometry.attributes.position.count)/3);});this.stats={calls,triangles:Math.round(triangles),instances};}}};sandbox.THREE.WebGLRenderer=Renderer;
const tested=scripts[1].replace(/}\s*$/, 'globalThis.__testRun=source=>eval(source);\n}');
try{vm.runInContext(tested,context,{timeout:120000});}catch(e){console.error(e.stack);process.exit(2);}
const run=s=>sandbox.__testRun(s);
// Actual embedded Three.js geometry, scene transforms and game logic; mock renderer only.
// No real GPU rendering, screenshots, FPS, or mobile-device measurements are implied.
let tests=0,failed=0;
function check(name,fn){tests++;try{let r=fn();console.log('PASS',name,r===undefined?'':JSON.stringify(r));}catch(e){failed++;console.error('FAIL',name,e.stack||e.message||e);}}
const read=expr=>JSON.parse(run('JSON.stringify(('+expr+'))'));
function configureMap(l,quality='hd',m=21,w=0){
 return run(`setPerformance('${quality}',false);level=${l};urban=level===0;race=level===1;model=${m};density=1;configure();garage(false);setWeather(${w});draw();true`);
}
const cityMaps=[0,11,12];

check('compact road paint uses depth bias and no overlaps',()=>{const result=read(`(()=>{let by={};for(let m of roadSurfaceState.markingMeshes){if(!m.material.polygonOffset||m.material.polygonOffsetFactor>=0||m.renderOrder!==2)throw Error('paint depth bias absent');let p=m.geometry.attributes.position,map=Number(m.name.split(' ')[3]);let a=by[map]??=[];for(let i=0;i<p.count;i+=4)a.push([p.getX(i),p.getZ(i),p.getX(i+2),p.getZ(i+2)]);}let result={};for(let [map,a] of Object.entries(by)){let grid=new Map(),hits=0,unique=new Set();for(let i=0;i<a.length;i++){let r=a[i],c=10;for(let x=Math.floor(r[0]/c);x<=Math.floor(r[2]/c);x++)for(let z=Math.floor(r[1]/c);z<=Math.floor(r[3]/c);z++){let k=x+','+z,b=grid.get(k)||[];for(let j of b){let q=a[j],dx=Math.min(r[2],q[2])-Math.max(r[0],q[0]),dz=Math.min(r[3],q[3])-Math.max(r[1],q[1]);if(dx>.001&&dz>.001&&!unique.has(j+':'+i)){unique.add(j+':'+i);hits++;}}b.push(i);grid.set(k,b);}}result[map]={rectangles:a.length,overlap:hits};}return result;})()`);
 for(let r of Object.values(result))assert.equal(r.overlap,0);return result;
});
check('all crosswalks retained with compact bands and stop lines behind crossings',()=>{let q=read(`(()=>{let result={};for(let map of [0,11,12]){let p=roadCrosswalks[map],s=roadStopLines[map],bad=0;for(let r of s){let axis=r.axis==='x'?'z':'x',zeb=p.filter(c=>c.axis===axis&&c.signalX===r.signalX&&c.signalZ===r.signalZ&&Math.sign(r.axis==='x'?c.x-c.signalX:c.z-c.signalZ)===r.approach);if(zeb.length!==1){bad++;continue;}let c=zeb[0],offset=Math.abs(r.axis==='x'?c.x-c.signalX:c.z-c.signalZ),clear=r.offset-offset-c.paintDepth/2-.13;if(clear<.4)bad++;}result[map]={crosswalks:p.length,stops:s.length,bad};}return result;})()`);
 assert.deepEqual(Object.values(q).map(r=>r.crosswalks),[196,100,60]);for(let r of Object.values(q)){assert.equal(r.stops,r.crosswalks);assert.equal(r.bad,0);}return q;
});
check('Town red light aligns the car front before painted line',()=>{
 configureMap(0,'weak');let r=read(`(()=>{let done=[];for(let axis of [0,1]){let o=fleet.find(p=>p.axis===axis&&p.lane===0);for(let b of fleet)b.p.visible=b===o;o.broken=false;o.pos=-70;o.speed=15;o.wait=0;x=250;z=250;locate(o);for(let i=0;i<1200;i++){clock=12-axis*12;traffic(1/120);}done.push({axis,front:o.pos+2.19,speed:o.speed,expected:-roadStopOffsets.town-.33});}return done;})()`);
 for(let a of r){assert.ok(Math.abs(a.front-a.expected)<.08,JSON.stringify(a));assert.ok(a.speed<.1);}
 return r;
});
check('UK vertical and crossing traffic brake without covering zebra',()=>{
 configureMap(11,'weak');let r=read(`(()=>{let done=[];for(let axis of [0,1])for(let dir of [-1,1]){let o=ukFleet.find(p=>p.axis===axis&&p.dir===dir&&!p.bus);if(!o)continue;for(let b of ukFleet)b.p.visible=b===o;o.broken=false;o.split=false;o.speed=15;o.dwell=0;o.lastStop=null;x=280;z=480;ukLocate(o,-dir*75);let i=axis?ukCross.findIndex(z=>Math.abs(z-o.lane)<6):ukCross.indexOf(0);let clock=(24+(axis?5:16)-i*3)%24;for(let j=0;j<1200;j++){ukClock=clock;ukTick(1/120);}let coord=axis?o.p.position.x:o.p.position.z,offset=axis?roadStopOffsets.ukX:roadStopOffsets.ukZ;done.push({axis,dir,front:coord+dir*o.l,speed:o.speed,expected:-dir*(offset+.33)});}return done;})()`);
 assert.ok(r.length>=3);for(let a of r){assert.ok(Math.abs(a.front-a.expected)<.1,JSON.stringify(a));assert.ok(a.speed<.1,JSON.stringify(a));}return r;
});
check('road maps simulate normally after changes',()=>{let out=[];for(let map of [0,9,11,12]){configureMap(map,'weak');run('keys.KeyW=1;for(let i=0;i<60;i++)step(1/60);draw()');out.push(read('R.stats'));}return out;});
console.log('Road checks',tests,'failures',failed);if(failed)process.exit(1);
