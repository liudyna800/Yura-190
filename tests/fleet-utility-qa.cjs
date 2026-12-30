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

const result=run(`(()=>{const ids=[2,5,10,13,16,18], results=[];
 const profileData=typeof fleetProfiles==='undefined'?null:fleetProfiles;
 if(!profileData)throw Error('fleetProfiles not embedded');
 setPerformance('hd',false);level=2;urban=race=false;
 for(const id of ids){
   const desc=profileData[id];if(!desc||!desc.decorate)throw Error('Missing profile '+id);
   model=id;configure();garage(false);dummiesEnabled=false;for(const d of dummyRigs)d.root.visible=false;
   mode=3;draw();car.updateMatrixWorld(true);body.updateWorldMatrix(true,true);
   const rootInv=car.matrixWorld.clone().invert(), skin=new Set(pieces.map(p=>p.m)), objects=[], lo=new V(Infinity,Infinity,Infinity),hi=new V(-Infinity,-Infinity,-Infinity), q=new V();
   let count=0,bad=0,tri=0,zeroN=0,pointN=0,flatBox=0;
   for(const p of pieces)if(!p.att.array.every(Number.isFinite))bad++;
   car.traverseVisible(m=>{
    if(!m.isMesh)return;
    if(!m.geometry.attributes.position||!m.geometry.attributes.normal){bad++;return;}
    const p=m.geometry.attributes.position,n=m.geometry.attributes.normal;
    const mat=rootInv.clone().multiply(m.matrixWorld),matN=new T.Matrix3().getNormalMatrix(mat);
    let points=Array.from({length:p.count},(_,i)=>q.fromBufferAttribute(p,i).applyMatrix4(mat).toArray());
    const names=[];let nodes=m;while(nodes&&nodes!==car){names.push(nodes.name||nodes.type);nodes=nodes.parent;}
    count++; const i=m.geometry.index?.array,faces=i?[...i]:Array.from({length:p.count},(_,i)=>i), norms=[];
    if(m.geometry.type==='BoxGeometry')flatBox++;
    tri+=faces.length/3;
    for(let j=0;j<n.count;j++){q.fromBufferAttribute(n,j).applyMatrix3(matN).normalize();if(q.lengthSq()<.5)zeroN++;norms.push(...q.toArray());}
    pointN+=p.count;
    if(faces.some(i=>i<0||i>=p.count)||points.some(p=>p.some(x=>!Number.isFinite(x))))bad++;
    for(const pt of points){q.set(...pt);lo.min(q);hi.max(q);}
    if(${!!process.env.EXPORT}){
      const material=m.material;
      objects.push({name:names.reverse().join('/'),p:points,faces,n:norms,c:material.color?.getHex?.()??0x797f87,m:material.metalness||0,rough:material.roughness||.42,alpha:material.opacity??1,
       vc:m.geometry.attributes.color?.array?Array.from(m.geometry.attributes.color.array):null,emissive:material.emissive?.getHex?.()||0,emissiveIntensity:material.emissiveIntensity||0});
    }
   });
   mode=4;draw();car.updateMatrixWorld(true);C.updateMatrixWorld(true);
   const ray=new T.Raycaster(C.position.clone(),C.getWorldDirection(new V()),.07,2.4), visible=[];
   car.traverseVisible(m=>{if(m.isMesh&&m.material.opacity>.8&&!m.material.transparent)visible.push(m);});
   const view=ray.intersectObjects(visible,false).slice(0,4).map(m=>[m.object.name,m.distance]);
   mode=3;draw();const wheelsBefore=wheels.map(w=>[w.s,w.z,...w.p.position.toArray(),w.p.visible]);
   capture(true);v=20;hit(20,0,1);for(let j=0;j<24;j++){step(1/60);simClock+=1/60;capture();}
   const changed=pieces.filter(p=>p.att.array.some((x,i)=>x!==p.orig[i])).length;
   const before=pieces.map(p=>p.att.array.slice());replayButton.click();
   if(replay){applyFrame(replay.frames[0]);stopReplay();}
   const exactReplay=pieces.every((p,i)=>p.att.array.every((x,j)=>x===before[i][j]));
   const finite=pieces.every(p=>p.att.array.every(Number.isFinite));
   reset();
   const restored=pieces.every(p=>p.att.array.every((x,i)=>x===p.orig[i]))&&damage===0;
   results.push({id,name:spec.name,model:desc.kind,rect:desc.rows,roof:desc.cabin,lo:lo.toArray(),hi:hi.toArray(),count,bad,tri,zeroN,pointN,flatBox,view,shapeParts:skin.size,changed,exactReplay,finite,restored,wheelsBefore,objects});
 }
 return results;})()`);
if(process.env.EXPORT)fs.writeFileSync(process.env.EXPORT,JSON.stringify(result));
const stats=result.map(({objects,rect,roof,...row})=>row);console.log(JSON.stringify(stats));
for(const entry of result){
 const {id,rect,roof,wheelsBefore,bad,count,tri,shapeParts,changed,exactReplay,finite,restored}=entry;
 assert.equal(bad,0,'non-finite mesh '+id);assert.ok(count>=12&&tri>=1500,'not a fully modeled vehicle '+id);
 assert.ok(tri<70000,'mesh budget exceeded '+id);
 assert.ok(shapeParts&&changed&&exactReplay&&finite&&restored,'deformation/replay/reset regression '+id);
 assert.equal(wheelsBefore.length,4);
 for(const [s,z,wx,wy,wz,vis] of wheelsBefore)assert.ok(Math.abs(z)===1.46&&Math.abs(wx)>.65&&wy>.25&&Math.abs(wz)>1.0&&vis,'chassis wheel regression '+id);
 assert.ok(rect.every((p,i)=>p.length===4&&p.every(Number.isFinite)&&(i===0||p[0]>rect[i-1][0])),'bad cross sections '+id);
 assert.ok(roof[0]<roof[1]&&roof[1]<roof[2]&&roof[2]<roof[3],'bad greenhouse '+id);
}
console.log('PASS 6 utility profiles: geometry, chassis, damage, replay, exact repair');
