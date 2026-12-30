const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const harness=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run}=new Function('require','__dirname','process',harness+'\nreturn {run};')(require,__dirname,process);
const T=run('T'),reads=s=>JSON.parse(run('JSON.stringify('+s+')'));
let tests=0,fail=0;function check(name,fn){try{const r=fn();++tests;console.log('PASS',name,JSON.stringify(r));}catch(e){++fail;console.error('FAIL',name,e.stack);}}
function mk(id,col=0x97a8bb){return run('npcPack('+id+','+col+')');}
const ids=[...run('npcModels'),22,23],dim=b=>b.getSize(new T.Vector3()).toArray();
check('Both LODs contain a real wheeled silhouette inside the original collision dimensions',()=>{
 let maximum=0,samples=0,stats=[];
 for(let id of ids){const a=mk(id),g=a.geos,b=new T.Box3();for(let [k,v] of Object.entries(g)){if(k==='wheel')continue;b.union(v.boundingBox);}
  for(let [x,y,z] of a.wheels)b.union(g.wheel.boundingBox.clone().translate(new T.Vector3(x,y,z)));
  const nearTriangles=Object.entries(g).reduce((n,[k,v])=>n+(k==='wheel'?a.wheels.length:1)*v.index.count/3,0);
  const far=run('npcPack('+id+',0x97a8bb,true).geos.single'),fb=far.boundingBox;
  const width=id===22?2.52:id===23?2.54:1.90,length=id===22?12:id===23?16:4.42;
  const d=dim(b),df=dim(fb);assert.ok(d[0]<=width+.002,'width '+id+' '+d);assert.ok(d[2]<=length+.024,'length '+id+' '+d);assert.ok(Math.abs(b.min.y)<.008,'wheel grounding');
  assert.ok(d[2]>length*.95);assert.ok(far.index.count/3>250&&far.index.count/3<nearTriangles*.86);
  for(let k=0;k<3;k++){let err=Math.abs(df[k]-d[k]);assert.ok(err<.105,'different silhouette '+id+' '+err);maximum=Math.max(maximum,err);}
  // Ray between the outer fender and the tire must not hit body paint. Sample the
  // occupied upper wheel disk, not empty wheel-arch corners or signs on the road.
  for(let [x,y,z] of a.wheels){const shell=new T.Mesh(g.shell,run('npcMat')),ray=new T.Raycaster(),sign=Math.sign(x);
   for(let t=0;t<9;t++){const angle=.11+(Math.PI-.22)*t/8,yy=y+Math.sin(angle)*a.r*.92,zz=z+Math.cos(angle)*a.r*.92;
    ray.set(new T.Vector3(sign*(width/2+.15),yy,zz),new T.Vector3(-sign,0,0));let hits=ray.intersectObject(shell);let outer=Math.abs(x)+g.wheel.boundingBox.max.x-.013;
    assert.ok(hits.every(h=>h.point.x*sign<outer),'paint covers '+id+' wheel at '+[sign,yy,zz]);samples++;}
  }
  stats.push([id,nearTriangles,far.index.count/3]);
 }return {maxDimensionDifference:+maximum.toFixed(4),archRays:samples,triangles:stats};});
check('Traffic defaults, route sign and orientations agree with real movement on all four maps',()=>{
 let r=reads(`(()=>{const result=[];for(let map of [0,9,11,12])for(let q of ['weak','hd']){setPerformance(q,false,false);level=map;urban=map===0;race=false;density=1;model=21;configure();garage(false);let list=currentStreetTraffic().filter(o=>o.p.visible&&o.p.parent);
 let align=list.map(o=>{const f=aiForward(map,o),a=o.p.rotation.y;return -Math.sin(a)*f[0]-Math.cos(a)*f[1];});
 result.push({map,q,n:list.length,align,models:list.map(o=>o.npc.id)});}let bus=ukFleet.find(o=>o.bus&&o.npc);const pane=bus.p.getObjectByName('route display');return {result,boardNormal:new V(0,0,1).applyQuaternion(pane.quaternion).toArray(),board:!!pane.material.map.image};})()`);
 for(let row of r.result){assert.equal(row.n,4);assert.ok(row.align.every(x=>x>.99995));}assert.ok(r.board&&r.boardNormal[2]<-.9999);return r.result.map(row=>row.models);});
check('Eco+ traffic at 50 m keeps full silhouettes, instanced once per livery, yaw/pose exact; wrecks never revert',()=>{
 const r=reads(`(()=>{setPerformance('weak',false,false);level=11;urban=race=false;density=1;configure();garage(false);const list=ukFleet.filter(o=>o.p.visible),hidden=[];C.position.set(0,2,0);list.forEach((o,i)=>{o.p.position.set(i*3,.08,50);o.p.rotation.y=i*.64;});proxyTraffic(list,hidden);
 let calls=0,count=0,indices=0,error=0,templates=[],mat=new T.Matrix4();for(const inst of trafficProxy.packets.values())if(inst.visible){calls++;count+=inst.count;indices+=inst.geometry.index.count/3*inst.count;templates.push(inst.geometry.attributes.position.count);
 for(let i=0;i<inst.count;i++){inst.getMatrixAt(i,mat);const o=list.find(q=>q.p.position.distanceTo(new V().setFromMatrixPosition(mat))<1e-4);if(!o){error=99;continue;}for(let j=0;j<16;j++)error=Math.max(error,Math.abs(mat.elements[j]-o.p.matrix.elements[j]));}}
 hidden.forEach(o=>o.visible=true);let o=list[0];ensureTrafficSkin(o);o.skinRev=1;const again=[];proxyTraffic(list,again);const retained=!again.includes(o.p)&&o.p.visible;again.forEach(t=>t.visible=true);return {calls,count,indices,error,templates,retained};})()`);
 assert.ok(r.calls<=4&&r.count===4&&r.error<1e-4&&r.retained&&r.templates.every(x=>x>250),JSON.stringify(r));return r;});
check('Close wheels roll by signed travel, damage clones templates, cab impact does not move the trailer',()=>{
 let r=reads(`(()=>{const o=fleet.find(o=>o.npc),p=o.p;const ref=npcPack(o.npc.id,o.npc.col).geos.shell.attributes.position.array,old=ref.slice();o.broken=false;p.rotation.y=0;p.position.set(0,0,0);npcRollView(o);p.position.z-=.27;npcRollView(o);let roll=o.npc.wheels[0].rotation.x,angle=o.npc.roll;npcRollView(o);const stays=angle===o.npc.roll;
 dentTraffic(o,10,0,-1);let sharedUntouched=old.every((v,i)=>v===ref[i]);const truck=highwayTraffic.find(o=>o.truck&&o.npc);ensureTrafficSkin(truck);let body=truck.p.getObjectByName('semi-trailer & frame'),orig=body.geometry.attributes.position.array.slice(),glass=truck.truckGlass;dentTraffic(truck,19,0,-1,0,-7.0);let trailerUntouched=body.geometry.attributes.position.array.every((v,i)=>v===orig[i]);
 const cabChanged=truck.skin.filter(q=>isInside(q.m,truck.cabAssembly)).some(q=>q.att.array.some((v,i)=>Math.abs(v-q.orig[i])>.0001));
 return {roll,stays,sharedUntouched,trailerUntouched,cabChanged,wheels:truck.truckWheels.length};})()`);
 assert.ok(r.roll<-.1&&r.stays&&r.sharedUntouched&&r.trailerUntouched&&r.cabChanged&&r.wheels===10,JSON.stringify(r));return r;});
check('Destination board: 45 perspective rays reach the actual rendered sign rather than body/roof/backing',()=>{
 const r=reads(`(()=>{let o=ukFleet.find(q=>q.bus&&q.npc),p=o.p,board=p.getObjectByName('route display'),ray=new T.Raycaster(),meshes=[];p.updateWorldMatrix(true,true);p.traverseVisible(m=>{if(m.isMesh)meshes.push(m);});
 let miss=0,ok=0;for(let x of [-.76,-.37,0,.37,.76])for(let y of [-.077,0,.077])for(let eyeX of [-4,0,4]){
  const point=p.localToWorld(new V(x,2.81+y,-5.985)),eye=p.localToWorld(new V(eyeX,3.5,-13.8));
  ray.set(eye,point.clone().sub(eye).normalize());const hits=ray.intersectObjects(meshes,false);if(hits.length&&hits[0].object===board)ok++;else miss++;
 }return {ok,miss};})()`);assert.equal(r.ok,45,JSON.stringify(r));return r;});
console.log(tests+' passed, '+fail+' failed');if(fail)process.exitCode=1;
