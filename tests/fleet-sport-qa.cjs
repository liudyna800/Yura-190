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
const injection=process.env.FLEET_INTERIM?fs.readFileSync(process.env.FLEET_INTERIM,'utf8'):'';
const tested=scripts[1].replace(/}\s*$/, insertion=>injection+'\n globalThis.__testRun=source=>eval(source);\n}');
try{vm.runInContext(tested,context,{timeout:120000});}catch(e){console.error(e.stack);process.exit(2);}
const run=s=>sandbox.__testRun(s);


const ids=[0,1,4,7,12,17,19];
const wingParams={1:[.38,.922,1.94],12:[.48,.943,2.025],17:[.31,.901,2.03],19:[.28,.942,1.993]};
function config(id,quality='hd'){
  return run(`setPerformance('${quality}',false);level=2;urban=race=false;model=${id};configure();garage(false);setDummies(false);draw();
  if(${Boolean(process.env.FLEET_INTERIM)}&&fleetProfiles[model]){
   fleetSelect(model);for(const o of regularChildren)o.visible=false;
   for(const w of regularWheels){w.legacyVisual?.removeFromParent();w.solarisVisual?.removeFromParent();w.wheel.add(w.fleetVisual);}
  } true`);
}
let totalProbes=0, totalCovers=0;
for(const m of ids) {
 config(m);
 const result=JSON.parse(run(`JSON.stringify((()=>{
    car.updateWorldMatrix(true,true);
    const shellPaint=[],roleCounts={},roofSig=[];
    let mats=new Set,misaligned=0,triangles=0;
    body.traverseVisible(o=>{if(!o.isMesh||!o.userData.fleetRole)return;let role=o.userData.fleetRole;
      roleCounts[role]=(roleCounts[role]||0)+1;
      if(o.userData.fleetMaterial==='paint')shellPaint.push(o);
      mats.add(o.material.uuid);let p=o.geometry.attributes.position,ind=o.geometry.index?.array;
      triangles+=(ind?.length||p.count)/3;
      if(!p.array.every(Number.isFinite)||!o.matrixWorld.elements.every(Number.isFinite))misaligned++;
    });
    for(const m of shellPaint)if(/cabin|glass/.test(m.userData.fleetRole))roofSig.push(m.geometry.attributes.position.count);
    const probes=[], ray=new T.Raycaster(), wX=new V(1,0,0).transformDirection(car.matrixWorld),tmp=new V();
    const origAngles=wheels.map(w=>w.p.rotation.y);
    for(const turn of [0,-.31,.31]){
    for(const w of wheels){
      if(w.z<0)w.p.rotation.y=turn;
      car.updateWorldMatrix(true,true);
      const tx=[],wh=w.p.getWorldPosition(new V()),c=car.worldToLocal(wh.clone());
      w.p.traverseVisible(o=>{if(o.isMesh&&o.userData.fleetRole==='tire')tx.push(o)});
      let sampled=0,covered=0,greatest=0;
      for(let yi=1;yi<=12;yi++)for(let zi=-13;zi<=13;zi++){
        const y0=c.y+spec.r*yi/13,z0=c.z+spec.r*zi/13;
        const orig=car.localToWorld(tmp.set(3*w.s,y0,z0));
        ray.set(orig,wX.clone().multiplyScalar(-w.s));
        const tyre=ray.intersectObjects(tx,false)[0];
        if(!tyre||tyre.distance>3)continue;
        const paint=ray.intersectObjects(shellPaint,false)[0];
        if(paint&&paint.distance<tyre.distance-.012){covered++;greatest=Math.max(greatest,tyre.distance-paint.distance);}
        sampled++;
      }
      probes.push({side:w.s,end:w.z<0?'front':'rear',turn,sampled,covered,greatest:+greatest.toFixed(4),rad:spec.r,center:c.toArray()});
    }}
    wheels.forEach((w,i)=>{w.p.rotation.y=origAngles[i]});car.updateWorldMatrix(true,true);
    const gap=[];
    const wing=${JSON.stringify(wingParams[m]??null)};
    if(wing){
     const parts=shellPaint.filter(o=>o.userData.fleetRole==='boot');
     for(const s of [-1,1]){
      const [sx,height,z]=wing, base=new V(s*sx,height,z-.096), top=body.localToWorld(base.clone().add(new V(0,.8,0)));
      ray.set(top,new V(0,-1,0).transformDirection(body.matrixWorld));
      let hit=ray.intersectObjects(parts,false)[0];
      gap.push(hit?+(body.worldToLocal(hit.point.clone()).y-height).toFixed(4):null);
     }
    }
    mode=4;draw();
    const dir=C.getWorldDirection(new V()),near=1e-4;
    ray.set(C.position,dir);
    const hoodSight=ray.intersectObjects(shellPaint,false).find(x=>x.distance>near&&x.distance<2);
    return {model,roleCounts,materials:mats.size,triangles,misaligned,roofSig,probes,wings:gap,cockpitBlocked:hoodSight?{mesh:hoodSight.object.name,d:hoodSight.distance}:null};
 })())`));
 assert.equal(result.model,m);
 assert.equal(result.misaligned,0);
 assert(Object.keys(result.roleCounts).length>=7,result);
 assert(result.triangles>2000&&result.triangles<60000,result);
 assert(result.probes.length===12&&result.probes.every(q=>q.sampled>=25),JSON.stringify(result));
 const sampled=result.probes.reduce((n,q)=>n+q.sampled,0),covered=result.probes.reduce((n,q)=>n+q.covered,0);
 assert.equal(covered,0,JSON.stringify(result.probes.filter(q=>q.covered)));
 assert(result.wings.every(n=>n!==null&&n>=-.012&&n<=.15),JSON.stringify(result.wings));
 assert.equal(result.cockpitBlocked,null,JSON.stringify(result.cockpitBlocked));
 totalProbes+=sampled;totalCovers+=covered;
 console.log('SPORT RUNTIME',JSON.stringify({...result,sampled,covered}));
}
console.log('SPORT ALL:',JSON.stringify({cars:ids.length,totalProbes,totalCovers,scope:'raycast on actual game meshes, mocked renderer'}));
