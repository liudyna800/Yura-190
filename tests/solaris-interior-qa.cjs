// Indexed Three.js interior geometry, soft-body group and actual vehicle transforms.
// GPU/DOM mocked here; the chamber snapshots are separate actual Chrome/WebGL renders.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const h=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run,read}=new Function('require','__dirname','process',h+'\nreturn {run,read};')(require,__dirname,process);
const check=(s,f)=>{try{console.log('PASS',s,JSON.stringify(f()));}catch(e){console.error('FAIL',s,e.stack);process.exitCode=1;}};
const digest=(data)=>{const H=crypto.createHash('sha256');for(const a of data){const b=Object.values(a?.buffer?Array.from(a):a||{});H.update(JSON.stringify(b));}return H.digest('hex');};
function conf(q='hd'){run(`if(replay)stopReplay(false);level=11;model=21;mode=0;configure();setPerformance('${q}',false,false);garage(false);setDummies(false);clearInput();paused=true;draw(false);`);}
conf();
const dimensions=read(`(()=>{const roots=[solarisBodyRoot,solarisCabinRoot,solarisFasciaRoot,solarisDetailRoot,wheels[0].wheel],data=[];
 for(let root of roots){root.updateWorldMatrix(true,true);const inv=root.matrixWorld.clone().invert(),buf=[];
 root.traverse(o=>{if(!o.isMesh||o.userData.solarisCabinFixed||o.parent?.userData.solarisDoorCard)return;const g=o.geometry;
 const a=g.attributes.position,n=g.attributes.normal,im=g.index,uv=g.attributes.uv;
 buf.push([o.name,inv.clone().multiply(o.matrixWorld).elements.map(x=>Math.round(x*1e7)),o.material?.color?.getHex?.(),Object.values(a.array),n?Object.values(n.array):[],im?Object.values(im.array):[],uv?Object.values(uv.array):[]]);});
 data.push(buf);
 }return data;})()`).map(digest);
if(process.env.SOLARIS_RECORD){console.log(JSON.stringify(dimensions));process.exit(0);}
check('Solaris exterior body, greenhouse, fascia, details and wheels unchanged',()=>{
 const expected=["776aa0d5e79089c0a9f2d1cba277b22262d330d506fd9b72933ce21bde4c6ab9","87fa757e852bb7b2e018f6eb1bcbf657b4d890475cba9899f3eca95e59999480","6b031b9de5ae8ae37f572aebe0a674c633d00757ad21577fc938792102eeeaff","17c5188234c7f468ee764a9326268e16ec9e69c62313e429ddb5942cd7ffe7e0","8e050d8bf0a133e790383a5e9b74ddeb9e4c21224c3f3d2341a81c2c5841dd49"];
 assert.deepEqual(dimensions,expected);return {digests:dimensions};
});
check('All eight front rail mounts and two rear supports touch real carpet',()=>{
 let rows=[];
 for(let quality of ['hd','weak']){
 conf(quality);
 const r=read(`(()=>{
   solaris.updateWorldMatrix(true,true);const m=[];solarisInteriorRoot.traverse(o=>{if(o.isMesh)m.push(o);});
   const ray=new T.Raycaster(),up=new V(0,1,0).transformDirection(solaris.matrixWorld),rows=[];
   for(let [x,z] of [...solarisInterior.seatMounts,[.30,.826],[-.30,1.149]]){
    ray.set(solaris.localToWorld(new V(x,.65,z)),up.clone().negate());ray.far=1;
    const yy=ray.intersectObjects(m,false).map(h=>solaris.worldToLocal(h.point.clone()).y);ray.set(solaris.localToWorld(new V(x,.15,z)),up);const unders=ray.intersectObjects(m,false).map(h=>solaris.worldToLocal(h.point.clone()).y);
    rows.push({x,z,footBottom:unders.find(y=>Math.abs(y-(z<.3?.3475:.3455))<.002),carpet:yy.filter(y=>y>=.352&&y<=.394).at(-1),seatBottom:unders.find(y=>y>.380&&y<.437),rail:yy.find(y=>y>=.426&&y<=.454),top:yy.find(y=>y>=.48&&y<=.56),unders:unders.map(y=>+y.toFixed(4)),surfaces:yy.map(y=>+y.toFixed(4))});
   }return rows;
 })()`);
 assert.equal(r.length,10);for(let a of r){assert.ok(a.carpet-a.footBottom>=.004,JSON.stringify({quality,...a}));assert.ok(a.top&&a.rail-a.seatBottom>.004,JSON.stringify({quality,...a}));}
 rows.push(...r);
 }
 return {mountsPerQuality:10,observedContacts:rows.length,qualityPasses:2,minFootOverlapMM:Math.round(1e3*Math.min(...rows.map(a=>a.carpet-a.footBottom))),minLoadedSeatOverlapMM:Math.round(1e3*Math.min(...rows.map(a=>a.rail-a.seatBottom)))};
});
check('Four upholstered cards follow damaged doors and restore with repair',()=>{
 conf();
 const r=read(`(()=>{
  const ds=solarisInterior.doors,orig=ds.map(([k,d])=>({k,parent:d.parent===solarisPanels[k],registered:panels.some(p=>p.p===d.parent),child:d.children.every(m=>m.userData.solarisCabinFixed&&!pieces.some(v=>v.m===m))}));
  for(let [k,d] of ds){const p=panels.find(p=>p.p===d.parent);release(d.parent,'door',0,1,14,p.s);}
  const detached=ds.every(([k,d])=>!d.parent.visible&&d.parent===solarisPanels[k]);reset();
  return {orig,detached,repaired:ds.every(([k,d])=>d.parent===solarisPanels[k]&&d.parent.visible)};
 })()`);
 assert.equal(r.orig.length,4);assert.ok(r.orig.every(d=>d.parent&&d.registered&&d.child));assert.ok(r.detached&&r.repaired,JSON.stringify(r));return r;
});
check('Driver sees through windshield; real needles and steering move; trim stays in budget',()=>{
 conf();
 const r=read(`(()=>{
  solaris.updateWorldMatrix(true,true);const trim=[];solarisInteriorRoot.traverseVisible(m=>{if(m.isMesh)trim.push(m);});
  const mats=new Set(trim.map(q=>q.material)),fixed=trim.reduce((s,m)=>s+(m.geometry.index?.count||m.geometry.attributes.position.count)/3,0);
  const old=solarisInterior.gauges.map(g=>g.rotation.z),oldWh=solarisInterior.steering.rotation.z;steer=.21;
  solarisInterior.update(85,3100);const moved=solarisInterior.gauges.every((g,i)=>Math.abs(g.rotation.z-old[i])>.05);
  draw(false);
  const from=solaris.localToWorld(solarisInterior.eye.clone()),hit=[];
  const outside=[];for(let parent of [solarisBodyRoot,solarisCabinRoot])parent.traverseVisible(m=>{if(m.isMesh&&!m.material.transparent)outside.push(m);});
  for(let x of [-.072,0,.072])for(let y of [0,.02,.04]){
    const ray=new T.Raycaster(from,new V(x,y,-1).transformDirection(solaris.matrixWorld),.065,1.45);
    hit.push(ray.intersectObjects([...trim,...outside],false).length);
  }
  return {meshes:trim.length,materials:mats.size,details:fixed,analogMoves:moved,steeringMoves:Math.abs(oldWh-solarisInterior.steering.rotation.z)>.1,obstructed:hit.filter(Boolean).length,clear:hit.filter(x=>!x).length};
 })()`);
 assert.equal(r.obstructed,0,JSON.stringify(r));assert.ok(r.analogMoves&&r.steeringMoves);assert.ok(r.details<=26000&&r.meshes<=18,JSON.stringify(r));return r;
});
