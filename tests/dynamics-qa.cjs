const fs=require('fs'), vm=require('vm'), assert=require('node:assert/strict');
const input=process.argv[2]||require("path").join(__dirname,"..","index.html"), s=fs.readFileSync(input,'utf8'), scripts=[...s.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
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
const Renderer=class{constructor(){if(process.env.NO_WEBGL)throw Error('test WebGL unavailable');this.domElement=element('canvas');this.shadowMap={};}setPixelRatio(){}setSize(){}render(s,c){s.updateMatrixWorld(true);c.updateMatrixWorld(true);if(process.env.PERF){const T=sandbox.THREE,f=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));let calls=0,triangles=0,instances=0;s.traverseVisible(o=>{if(!o.isMesh&&!o.isLineSegments)return;if(o.frustumCulled&&!f.intersectsObject(o))return;const n=o.isInstancedMesh?o.count:1;if(n<=0)return;calls++;instances+=n;triangles+=n*((o.geometry.index?.count||o.geometry.attributes.position.count)/3);});this.stats={calls,triangles:Math.round(triangles),instances};}}};sandbox.THREE.WebGLRenderer=Renderer;
const tested=scripts[1].replace(/}\s*$/, 'globalThis.__testRun=source=>eval(source);\n}');
try{vm.runInContext(tested,context,{timeout:120000});}catch(e){console.error(e.stack);process.exit(2);}
const run=s=>sandbox.__testRun(s);
function check(name,fn){let r=fn();console.log(name,JSON.stringify(r));return r;}
const read=expr=>JSON.parse(run('JSON.stringify(('+expr+'))'));
const parking=check('Parking, reverse, 100kmh curves',()=>read(`(()=>{
  const rows=[];
  for(let m of [3,12,21,22,23]){
   const s=cars[m],wb=chassisWheelbase(s),weight=chassisFrontShare(s);
   for(let speed of [1.4,5,15,27.78,-2.5,-7]){
    let vv=speed,ss=0,yy=0,w=chassisSteeringAngle(s,Math.abs(speed),1,1),curr;
    const f=9.81*Math.min(1.12,.94*s.grip)*weight,r=9.81*Math.min(1.12,.94*s.grip)*(1-weight);
    for(let n=0;n<480;n++){curr=chassisIntegrate(1/120,s,vv,ss,yy,w,f,r,.1,.05,0,false,false);vv=speed;ss=curr.u;yy=curr.yaw;}
    rows.push({m,speed,w,yy,ss,radius:Math.abs(speed/yy),ay:Math.abs(curr.front+curr.rear)});
   }
  }return rows;
})()`));
for(const r of parking){assert.ok(Number.isFinite(r.radius)&&Number.isFinite(r.yy)&&Number.isFinite(r.ss));if(r.m===21){assert.ok(r.yy*r.speed>0);assert.ok(r.ay<10);if(r.speed===1.4)assert.ok(r.radius>3.1&&r.radius<7.2,JSON.stringify(r));if(r.speed===27.78)assert.ok(r.radius>80&&r.radius<220,JSON.stringify(r));}}
const result=check('Pure force equilibrium, handbrake yaw and timestep consistency',()=>read(`(()=>{
 const s=cars[21],weight=chassisFrontShare(s),front=9.81*weight,rear=9.81*(1-weight);
 let rows=[];
 for(const hz of [60,120,240])for(const locked of [false,true]){
  let v=16,u=0,y=0,angle=chassisSteeringAngle(s,16,1,1),q;
  let maxSlip=0;
  for(let i=0;i<2*hz;i++){q=chassisIntegrate(1/hz,s,v,u,y,angle,front,rear*(locked?.72:1),0,locked?-rear*.72*.97:0,0,locked,locked);v=q.v;u=q.u;y=q.yaw;maxSlip=max(maxSlip,abs(q.frontSlip),abs(q.rearSlip));}
  rows.push({hz,locked,v,u,y,maxSlip});
 }
 return rows;
})()`));
for(const row of result)assert.ok([row.v,row.u,row.y,row.maxSlip].every(Number.isFinite));
assert.ok(result[1].maxSlip>result[0].maxSlip&&result[1].v<result[0].v);
assert.ok(Math.abs(result[0].y-result[4].y)<.03,JSON.stringify(result));
console.log('CHASSIS TESTS PASSED');
