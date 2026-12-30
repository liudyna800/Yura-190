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
// CPU integration tests for the selected Solaris model. This harness executes embedded
// Three.js (real meshes, matrices, frustum, skin and damage math) but substitutes the
// WebGL renderer, canvas and audio. It cannot claim actual device FPS or visual fidelity.
let failed=0, tests=0;
const baseline=process.env.BASELINE==='1';
function check(name,fn){tests++;try {const info=fn();if(info!==undefined)console.log('PASS',name,JSON.stringify(info));else console.log('PASS',name);}catch(e){failed++;console.error('FAIL',name,e.stack||e.message||e);}}
function config(model=21,quality='hd',level=11){
 return run(`setPerformance('${quality}',false);level=${level};urban=level===0;race=level===1;density=1;model=${model};configure();garage(false);draw();true`);
}
function geometryAudit(expr){return JSON.parse(run(`JSON.stringify((()=>{
 const root=(${expr}), stats={meshes:0,verts:0,triangles:0,indexed:0,boxes:0,cuboids:0,invalid:0,zeroNormals:0,degenerate:0,materials:0}, materials=new Set;
 root.updateMatrixWorld(true);
 root.traverseVisible(m=>{
  if(!m.isMesh)return;
  const g=m.geometry, p=g?.attributes?.position,n=g?.attributes?.normal,idx=g?.index?.array;
  stats.meshes++;materials.add(m.material?.uuid||m.material?.type||'unknown');
  if(!p||p.itemSize!==3||!p.count||!n||n.count!==p.count||n.itemSize!==3||!p.array.every(Number.isFinite)||!n.array.every(Number.isFinite)||!m.matrixWorld.elements.every(Number.isFinite)){stats.invalid++;return;}
  stats.verts+=p.count;stats.triangles+=(idx?idx.length:p.count)/3;stats.indexed+=!!idx;stats.boxes+=g.type==='BoxGeometry';if(g.type==='BoxGeometry'){let axis=0;for(let i=0;i<n.count;i++)if(Math.max(Math.abs(n.getX(i)),Math.abs(n.getY(i)),Math.abs(n.getZ(i)))>.999)axis++;if(axis/n.count>.99)stats.cuboids++;}
  if(idx&&Array.from(idx).some(i=>i<0||i>=p.count||!Number.isInteger(i)))stats.invalid++;
  for(let i=0;i<n.count;i++){let a=n.getX(i),b=n.getY(i),c=n.getZ(i),len=Math.hypot(a,b,c);if(len<1e-6)stats.zeroNormals++;else if(len<.85||len>1.15)stats.invalid++;}
  for(let i=0;i<(idx?idx.length:p.count);i+=3){let a=idx?idx[i]:i,b=idx?idx[i+1]:i+1,c=idx?idx[i+2]:i+2;
   let ax=p.getX(a),ay=p.getY(a),az=p.getZ(a),bx=p.getX(b)-ax,by=p.getY(b)-ay,bz=p.getZ(b)-az,cx=p.getX(c)-ax,cy=p.getY(c)-ay,cz=p.getZ(c)-az;if(Math.hypot(by*cz-bz*cy,bz*cx-bx*cz,bx*cy-by*cx)<1e-10)stats.degenerate++;}
 });
 stats.materials=materials.size;return stats;
})())`));}

function test(name,source){check(name,()=>assert.equal(run(source),true));}

config(21,'hd',2);
test('camera defaults and sanitization',`(()=>{const p=cameraPrefsSanitize({shake:'weird',fov:'extra',speed:'no'});return p.shake==='normal'&&p.fov==='normal'&&p.speed==='on'})()`);
test('wide and narrow comfort settings affect actual camera without asymmetry',`(()=>{mode=0;a=.8;v=0;setCameraPreference('fov','normal',false);resetCameraView();draw();const normal=C.fov;setCameraPreference('fov','wide',false);resetCameraView();draw();const wide=C.fov;setCameraPreference('fov','narrow',false);resetCameraView();draw();const narrow=C.fov;return wide>normal&&narrow<normal&&abs((C.position.x-x)*cos(a)+(C.position.z-z)*sin(a))<1e-7})()`);
test('speed FOV option clamps and fully disables speed enhancement',`(()=>{setCameraPreference('fov','wide',false);setCameraPreference('speed','on',false);const high=cameraTargetFov(.5,150);const low=cameraTargetFov(.5,0);setCameraPreference('speed','off',false);return high>low&&high<=88&&cameraTargetFov(.5,150)===low})()`);
test('camera shake preference can disable the visual shake completely',`(()=>{setCameraPreference('shake','normal',false);const n=cameraShakeFactor();setCameraPreference('shake','soft',false);const s=cameraShakeFactor();setCameraPreference('shake','off',false);return n===1&&s>0&&s<n&&cameraShakeFactor()===0})()`);
test('camera options stay independent through car/map change and reset',`(()=>{setCameraPreference('fov','wide',false);setCameraPreference('shake','off',false);setCameraPreference('speed','off',false);model=2;level=11;urban=race=false;configure();garage(false);reset();draw();return cameraPrefs.fov==='wide'&&cameraPrefs.shake==='off'&&cameraPrefs.speed==='off'&&Number.isFinite(C.fov)})()`);
test('wall ray parallel to slabs does not intersect a wall outside its plane',`(()=>{mode=0;a=0;resetCameraView();v=0;const orig=nearbyWalls;try{nearbyWalls=()=>[{x:x+4,z:z+3,w:1,d:3,h:6,race:false}];draw();return cameraWallScale===1}finally{nearbyWalls=orig}})()`);
test('thermal telemetry reflects live physics and hides during replay/garage',`(()=>{const saved={...brakeThermals},m=menu,r=replay;try{menu=false;replay=null;Object.assign(brakeThermals,{front:540,rear:310,efficiency:.73});thermalGauge();if($('brakeHeat').hidden||!$('brakeHeatText').textContent.includes('540 / 310 °C · 73%'))return false;replay={};thermalGauge();if(!$('brakeHeat').hidden)return false;replay=null;menu=true;thermalGauge();return $('brakeHeat').hidden}finally{Object.assign(brakeThermals,saved);menu=m;replay=r}})()`);
console.log('CAMERA COMFORT SUMMARY',JSON.stringify({tests,failed}));process.exitCode=failed?1:0;
