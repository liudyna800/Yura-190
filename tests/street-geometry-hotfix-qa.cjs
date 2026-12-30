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

const boxSummary=String.raw`
 const M=new T.Matrix4(),world=new T.Matrix4(),a=new V(-.5,-.5,-.5),b=new V(.5,.5,.5);
 ukCity.updateMatrixWorld(true);const boxes=[];
 for(const o of ukCity.children)if(o.isInstancedMesh&&o.geometry===cube)
  for(let i=0;i<o.count;i++){
   o.getMatrixAt(i,M);world.multiplyMatrices(o.matrixWorld,M);
   const bb=new T.Box3(a.clone(),b.clone()).applyMatrix4(world),c=new T.Color();if(o.instanceColor)o.getColorAt(i,c);
   boxes.push({a:bb.min,b:bb.max,mid:bb.getCenter(new V()),size:bb.getSize(new V()),col:c.getHex()});
  }
 const closeTo=(a,b,e=.002)=>Math.abs(a-b)<=e;
`;
check('8 bus-stop route signs have front-facing text on both approaches; the reverse is not mirrored',()=>{
 const a=read(String.raw`(()=>{
  const m=new T.Matrix4(),w=new T.Matrix4(),p=new V(),faces=[];
  ukCity.updateMatrixWorld(true);
  for(const inst of ukCity.children)if(inst.isInstancedMesh&&inst.geometry.name==='Correctly wound UK sign faces 0'){
   if(inst.material.side!==T.FrontSide)throw Error('Both sides still share one flipped face');
   for(let i=0;i<inst.count;i++){
    inst.getMatrixAt(i,m);w.multiplyMatrices(inst.matrixWorld,m);
    const face=new T.Mesh(inst.geometry,inst.material);face.matrixAutoUpdate=false;face.matrixWorld.copy(w);
    const c=p.setFromMatrixPosition(w).clone(),normal=new V(0,0,1).transformDirection(w),localX=new V(1,0,0).transformDirection(w),rw={};
    for(const side of [1,-1]){
     const eye=c.clone().addScaledVector(normal,side*2),dir=normal.clone().multiplyScalar(-side);
     const left=new T.Raycaster(eye.clone().addScaledVector(localX,-side*.35),dir).intersectObject(face)[0];
     const right=new T.Raycaster(eye.clone().addScaledVector(localX,side*.35),dir).intersectObject(face)[0];
     const higher=new T.Raycaster(eye.clone().add(new V(0,.18,0)),dir).intersectObject(face)[0];
     const lower=new T.Raycaster(eye.clone().add(new V(0,-.18,0)),dir).intersectObject(face)[0];
     if(!left||!right||!higher||!lower||right.uv.x-left.uv.x<.20||higher.uv.y-lower.uv.y<.08)throw Error('Face invisible or UV flipped at '+c.toArray()+' side '+side);
     rw[side]={du:right.uv.x-left.uv.x,dv:higher.uv.y-lower.uv.y};
    }
    faces.push({x:c.x,z:c.z,approachUV:rw});
   }
  }
  return faces;})()`);
 assert.equal(a.length,8);return {signs:a.length,rayChecks:a.length*8,minHorizontalU:Math.min(...a.map(x=>Math.min(x.approachUV[1].du,x.approachUV[-1].du)))};
});
check('Yard fences contact the actual grass without moving into streets or walks',()=>{
 const a=read(`(()=>{${boxSummary}
  const walls=boxes.filter(o=>o.col===0x78838a&&closeTo(o.size.x,5)&&closeTo(o.size.z,.13));
  const ends=boxes.filter(o=>o.col===0x737f85&&closeTo(o.size.x,.21)&&closeTo(o.size.z,.22));
  let bad=0,supportGap=0,andNoPost=0;
  for(const f of walls){
   const h=streetSupportHeight(11,f.mid.x,f.mid.z);
   if(f.a.y>h+.001||f.a.y<h-.025)supportGap++;
   if(!closeTo(h,-.045))bad++;
   for(const x of [f.a.x,f.b.x])if(!ends.some(q=>closeTo(q.mid.x,x)&&closeTo(q.mid.z,f.mid.z)&&q.a.y<=h+.001&&q.b.y>=f.b.y))andNoPost++;
  }
  return {panelCount:walls.length,postCount:ends.length,supportGap,bad,andNoPost};})()`);
 assert.ok(a.panelCount>100);assert.equal(a.postCount,a.panelCount*2);assert.equal(a.supportGap,0);assert.equal(a.bad,0);assert.equal(a.andNoPost,0);return a;
});
check('All 8 shelter roofs, benches, route signs and bins are supported; pedestrian lane stays open',()=>{
 const a=read(`(()=>{${boxSummary}
  function one(desc,fn){const o=boxes.find(fn);if(!o)throw Error('missing '+desc);return o;}
  function contact(o){return Math.abs(o.a.y-streetSupportHeight(11,o.mid.x,o.mid.z))<=.016;}
  const reports=[];
  for(let s of [-1,1])for(let z of ukStops){
   const roof=one('roof',q=>q.col===0x4b8db0&&closeTo(q.mid.x,s*15.4)&&closeTo(q.mid.z,z));
   const seat=one('bench seat',q=>q.col===0x92734c&&closeTo(q.mid.x,s*16.15)&&closeTo(q.mid.z,z)&&closeTo(q.size.z,2.25));
   const supports=[];
   for(let dz of [-3.45,3.45]){
    const post=one('roof support',q=>q.col===0x586e79&&closeTo(q.mid.x,s*14)&&closeTo(q.mid.z,z+dz));
    if(!contact(post)||post.b.y<roof.a.y)throw Error('detached roof support');
   }
   for(let dz of [-.91,.91]){
    const foot=one('bench foot',q=>q.col===0x343f44&&closeTo(q.mid.x,s*16.15)&&closeTo(q.mid.z,z+dz));
    if(!contact(foot)||foot.b.y<seat.a.y)throw Error('floating bench');
   }
   const signPost=one('route sign mount',q=>q.col===0x727c82&&closeTo(q.mid.x,s*(13.8-.07))&&closeTo(q.mid.z,z));
   const signFrame=one('route sign faceplate',q=>q.col===0xa0a7ac&&closeTo(q.mid.x,s*13.8)&&closeTo(q.mid.z,z)&&closeTo(q.size.z,1.374));
   if(!contact(signPost)||signPost.b.y<signFrame.a.y||Math.min(signPost.b.x,signFrame.b.x)<Math.max(signPost.a.x,signFrame.a.x))throw Error('floating route sign');
   const bin=one('stop bin',q=>q.col===0x586d63&&closeTo(q.mid.x,s*17.75)&&closeTo(q.mid.z,z-4.7));
   if(!contact(bin))throw Error('floating stop bin');
   if(boxes.some(q=>q.a.y<1.90&&q.b.y>.201&&Math.min(q.b.x,s*15+.52)>Math.max(q.a.x,s*15-.52)&&Math.min(q.b.z,z+3.6)>Math.max(q.a.z,z-3.6)))throw Error('object blocked the open pavement through a stop');
   const col=ukWalls.filter(w=>closeTo(w.x,s*16.83)&&closeTo(w.z,z)&&closeTo(w.w,.13)&&closeTo(w.d,7.2)&&closeTo(w.h,2.5));
   if(col.length!==1)throw Error('shelter rear collision changed');
   reports.push({x:s*15.4,z,benchY:seat.a.y});
  }
  return reports;})()`);
 assert.equal(a.length,8);return {shelters:a.length,allRetainRearCollider:true};
});
check('The rebuilt shelter contains real, visible rear glazing, rather than glass blocked by a solid box',()=>{
 const a=read(String.raw`(()=>{
  ukCity.updateMatrixWorld(true);const target=[];
  const ray=new T.Raycaster();
  for(let s of [-1,1])for(let z of ukStops)for(let dz of [-2.3,0,2.3]){
   ray.set(new V(s*19,1.68,z+dz),new V(-s,0,0));ray.far=3.3;
   const hits=ray.intersectObjects(ukCity.children.filter(o=>o.isInstancedMesh&&o.geometry===cube),false);
   const h=hits[0];
   if(!h||!h.object.material.transparent||Math.abs(h.point.x-s*(16.83+.016))>.01)throw Error('glass absent/occluded '+[s,z,dz,h?.point?.x,h?.object?.material?.transparent]);
   target.push(h.point.x);
  }
  return {glassRayHits:target.length};})()`);
 assert.equal(a.glassRayHits,24);return a;
});
check('Actual Ukrainian road paint is supported by asphalt, including the screenshots’ arterial junctions',()=>{
 const a=read(String.raw`(()=>{
  const roads=ukCity.children.filter(o=>o.userData.asphaltSurface);
  const boxes=roads.map(o=>{o.updateWorldMatrix(true,false);return new T.Box3().setFromObject(o);});
  let samples=0,unsupported=0;
  for(const o of roadSurfaceState.markingMeshes.filter(o=>o.parent===ukCity)){
   const p=o.geometry.attributes.position;
   for(let i=0;i<p.count;i+=4){
    const x0=p.getX(i),x1=p.getX(i+2),z0=p.getZ(i),z1=p.getZ(i+2),y=p.getY(i);
    for(let x of [x0,(x0+x1)/2,x1])for(let z of [z0,(z0+z1)/2,z1]){
     samples++;
     if(!boxes.some(b=>x>=b.min.x-.001&&x<=b.max.x+.001&&z>=b.min.z-.001&&z<=b.max.z+.001&&y-b.max.y>.008&&y-b.max.y<.016))unsupported++;
    }
   }
  }
  return {asphaltMeshes:boxes.length,samples,unsupported};})()`);
 assert.ok(a.samples>8000);assert.equal(a.unsupported,0);return a;
});
console.log('QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,renderer:'mock; real Three.js raycasting, scene triangles, and transforms'}));process.exitCode=failed?1:0;
