// Independent acceptance, same real Three.js meshes, projections, damage and game loop.
// No hardware GPU, phone, or artist render-time FPS is implied.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const h=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run,read,canvas,pointer}=new Function('require','__dirname','process',h+'\nreturn {run,read,canvas,pointer};')(require,__dirname,process);
const baseline=process.argv.includes('--baseline'),failures=[];
let checks=0;
function check(name,fn){if(process.env.FLEET_ONLY&&!name.toLowerCase().includes(process.env.FLEET_ONLY.toLowerCase()))return;checks++;try{console.log('PASS',name,JSON.stringify(fn()||{}));}catch(e){failures.push(name);console.error('FAIL',name,e.stack||e.message||e);}}
function config(m=0,q='hd'){run(`if(replay)stopReplay(false);model=${m};level=2;urban=race=false;density=1;mode=0;setPerformance('${q}',false,false);configure();garage(false);clearInput();draw();`);}
function geoDigest(root='solaris'){
 const bytes=run(`(()=>{const root=${root},out=[];root.updateWorldMatrix(true,true);const inv=root.matrixWorld.clone().invert();
 root.traverseVisible(o=>{if(!o.isMesh)return;const p=o.geometry.attributes.position,n=o.geometry.attributes.normal,idx=o.geometry.index?.array;
 const cols=(Array.isArray(o.material)?o.material:[o.material]).map(m=>[m.color?.getHex()??null,m.opacity,m.transparent]);
 out.push([o.name||'',o.geometry.type,p.count,idx?.length||0,cols,Array.from(inv.clone().multiply(o.matrixWorld).elements,v=>Number(v.toFixed(7))),p.array,n.array,idx||[]]);});return out;})()`);
 const hash=crypto.createHash('sha256');for(const [name,typ,n,k,c,m,pt,nm,ix] of bytes){hash.update(JSON.stringify([name,typ,n,k,c,m]));for(const a of [pt,nm,ix])if(a.byteLength)hash.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));}
 return {hash:hash.digest('hex'),meshes:bytes.length};
}
function driveCamera(kind,axis,dir,type='touch'){
 config(21);run(`mode=${kind};a=.29;v=0;frameClock=1/30;resetCameraView();draw();`);

 const measure=()=>read(`(()=>{C.updateMatrixWorld(true);const d=C.getWorldDirection(new V()),forward=new V(sin(a),0,-cos(a)),right=new V(cos(a),0,sin(a));
 const rx=C.position.x-x,rz=C.position.z-z;return {yaw:Math.atan2(d.dot(right),d.dot(forward)),pitch:Math.asin(d.y),side:Math.atan2(rx*right.x+rz*right.z,-rx*forward.x-rz*forward.z),elev:Math.atan2(C.position.y-(y+.78),Math.hypot(rx,rz))};})()`);
 const b=measure(),dx=axis==='x'?dir*55:0,dy=axis==='y'?-dir*55:0;
 pointer(canvas,'pointerdown',3701,100,200,{pointerType:type,buttons:1});pointer(canvas,'pointermove',3701,100+dx,200+dy,{pointerType:type,buttons:1});pointer(canvas,'pointerup',3701,100+dx,200+dy,{pointerType:type,buttons:0});run('for(let i=0;i<15;i++)draw(false)');
 const e=measure(),k=axis==='x'?(kind===2||kind===4?'yaw':'side'):kind===2||kind===4?'pitch':'elev';return +(e[k]-b[k]).toFixed(5);
}
check('camera direct swipe drives real exterior eye position / interior gaze in all four directions',()=>{
 const samples=[];for(const type of ['touch','mouse'])for(const m of [0,1,2,3,4])for(const [axis,dir] of [['x',1],['x',-1],['y',1],['y',-1]]){const moved=driveCamera(m,axis,dir,type);samples.push({type,m,axis,dir,moved});}
 const wrong=samples.filter(s=>s.moved*s.dir<.03);
 if(!baseline)assert.equal(wrong.length,0,JSON.stringify(wrong));return {samples:samples.length,wrong:wrong.length,first:wrong[0]};
});
check('Solaris updated glass and original wheels match exact mesh fingerprints',()=>{
 config(21);const skin=geoDigest('solaris'),wheel=geoDigest('wheels[0].wheel');
 // The greenhouse is now sewn to the actual deck; wheel geometry remains unchanged.
 const hashes=['05917bc32fdd50c2acb4047f903be09c30e4583b2a9d83b27b941bb9cdffb29c','8bdc6dec48f3f00a193f64f3a3877d6cc58bb9904375f9ec220f1f4cffea6f08']; if(!baseline){assert.equal(skin.hash,hashes[0]);assert.equal(wheel.hash,hashes[1]);}return {skin,wheel};
});
if(!baseline)check('camera optional X and Y inversion are independent and change the rendered direction',()=>{
 const answers=[];for(const [invertX,invertY] of [[true,false],[false,true],[true,true]]){
  for(const [key,inv] of [['X',invertX],['Y',invertY]]){
   const opt=run("$('cameraDrag"+key+"')");assert.ok(opt);opt.value=inv?'invert':'direct';opt.onchange();
  }
  for(const m of [0,1,2,3,4])for(const axis of ['x','y']){
   const moved=driveCamera(m,axis,1),expected=(axis==='x'?invertX:invertY)?-1:1;
   answers.push([invertX,invertY,m,axis,moved]);assert.ok(moved*expected>.03,JSON.stringify(answers.at(-1)));
  }
 }run("setCameraPreference('dragX','direct');setCameraPreference('dragY','direct')");return {combinations:3,samples:answers.length};
});
const region="(model<21?fleetActive.root:model===21?solaris:model===22?busModel:truckModel)";
function audit(){return read(`(()=>{const root=${region},roots=model===23?[root,trailerPivot]:[root];const report={meshes:0,verts:0,triangles:0,invalid:0,zeroNormal:0,degenerate:0,completeWheelMeshes:0,wheelTriangles:0,paints:0,panes:0,bodyPaint:'',min:[1e9,1e9,1e9],max:[-1e9,-1e9,-1e9]},mats=new Set,roles=new Set,inv=car.matrixWorld.clone().invert(),point=new V();
 function mesh(m,wheel){if(!m.isMesh)return;const g=m.geometry,p=g.attributes.position,n=g.attributes.normal,index=g.index,idx=index?.array,count=index?.count||p.count,mat=Array.isArray(m.material)?m.material:[m.material];mat.forEach(v=>mats.add(v.uuid));roles.add(m.userData.fleetRole||m.name);if(wheel){report.completeWheelMeshes++;report.wheelTriangles+=count/3;}else{report.meshes++;report.verts+=p.count;report.triangles+=count/3;}
 if(!n||!p||p.itemSize!==3||n.count!==p.count||count%3){report.invalid++;return;}
 const trans=inv.clone().multiply(m.matrixWorld);if(!trans.elements.every(Number.isFinite))report.invalid++;
 if(!wheel&&mat.some(v=>v.transparent&&v.opacity>0&&v.opacity<.98))report.panes++;
 if(!wheel&&(m.userData.fleetMaterial==='paint'||mat.includes(paint))){report.paints++;report.bodyPaint=mat[0].color.getHexString();}
 for(let i=0;i<p.count;i++){point.fromBufferAttribute(p,i).applyMatrix4(trans);const norm=Math.hypot(n.getX(i),n.getY(i),n.getZ(i));if(!Number.isFinite(norm)||!Number.isFinite(point.x+point.y+point.z)){report.invalid++;continue;}if(norm<.1)report.zeroNormal++;else if(Math.abs(norm-1)>.12)report.invalid++;
 for(let i=0;i<3;i++){const x=point.getComponent(i);report.min[i]=Math.min(x,report.min[i]);report.max[i]=Math.max(x,report.max[i]);}}
 for(let j=0;j<count;j+=3){let a=idx?idx[j]:j,b=idx?idx[j+1]:j+1,c=idx?idx[j+2]:j+2;if([a,b,c].some(i=>i<0||i>=p.count||!Number.isInteger(i))){report.invalid++;continue;}
 const ax=p.getX(a),ay=p.getY(a),az=p.getZ(a),bx=p.getX(b)-ax,by=p.getY(b)-ay,bz=p.getZ(b)-az,cx=p.getX(c)-ax,cy=p.getY(c)-ay,cz=p.getZ(c)-az;if(Math.hypot(by*cz-bz*cy,bz*cx-bx*cz,bx*cy-by*cx)<1e-11)report.degenerate++;}
 }
 for(const r of roots){r.updateWorldMatrix(true,true);r.traverseVisible(o=>mesh(o,false));}for(const w of wheels){w.p.updateWorldMatrix(true,true);w.wheel.traverseVisible(o=>mesh(o,true));}
 report.materials=mats.size;report.roles=roles.size;report.wheels=wheels.length;report.triangles=Math.round(report.triangles);report.wheelTriangles=Math.round(report.wheelTriangles);return report;})()`);}
function shellFingerprint(){
 // Hash positions/normals of *painted body only*, not names, colors, metadata, or comparison presets.
 const data=run("(()=>{let a=[];fleetActive.roles.body.traverseVisible(m=>{if(m.isMesh&&m.userData.fleetMaterial==='paint')a.push(m.geometry.attributes.position.array);});return a;})()");
 const digest=crypto.createHash('sha256');let n=0;for(let p of data){digest.update(Buffer.from(p.buffer,p.byteOffset,p.byteLength));n+=p.length/3;}assert.ok(n>75,'Painted body missing');return digest.digest('hex');
}
if(!baseline)for(const quality of ['hd','weak'])check('all 24 models valid geometry, real separate wheels, bounded render size '+quality,()=>{
 const shells=new Set, output=[];for(let m=0;m<24;m++){config(m,quality);
 const a=audit(),tag=m+'/'+quality;assert.equal(a.invalid,0,tag+': invalid mesh/normal/index/matrix');assert.ok(a.zeroNormal<a.verts*.08,tag+' invalid shading');assert.ok(a.degenerate<(a.triangles+a.wheelTriangles)*.12,tag+' collapsed triangles');
 assert.ok(a.meshes>=8&&a.verts>700&&a.panes>0&&a.materials>=5,tag+': missing structure '+JSON.stringify(a));
 assert.ok(a.triangles+a.wheelTriangles<(m<22?150000:350000),tag+': triangle budget '+(a.triangles+a.wheelTriangles));
 assert.ok(a.completeWheelMeshes>=a.wheels&&a.wheels===(m===23?12:4)&&a.wheelTriangles>a.wheels*300,tag+' missing wheels');
 const d=a.max.map((v,i)=>v-a.min[i]);assert.ok(d[0]>1.3&&d[0]<4.5&&d[1]>.75&&d[1]<6&&d[2]>2.8&&d[2]<24,tag+' implausible envelope '+d);
 if(m<21){assert.ok(run("fleetActive?.id===model&&fleetActive.root.userData.fleetId===model&&visibleUnder(fleetActive.root,body)&&pieces===fleetActive.pieces&&!visibleUnder(shell,body)&&!visibleUnder(cabin,body)&&!solaris.visible&&regularWheels.every(w=>w.fleetVisual?.parent===w.wheel&&w.legacyVisual?.parent!==w.wheel&&w.solarisVisual?.parent!==w.wheel)"),tag+': wrong active coachwork/wheels');assert.ok(a.paints>2,tag+': missing paint roles');shells.add(shellFingerprint());}
 else assert.ok(run('fleetActive===null'),tag+' stale fleet bindings');
 output.push({id:m,mesh:a.meshes+a.completeWheelMeshes,tri:a.triangles+a.wheelTriangles,w:a.wheels});
 }
 assert.equal(shells.size,21,'Body geometry duplicates excluding paint/name, owner transforms');return {models:output.length,uniqueRegularBodyMeshes:shells.size,triangles:[Math.min(...output.map(r=>r.tri)),Math.max(...output.map(r=>r.tri))],maxMeshes:Math.max(...output.map(r=>r.mesh)),wheels:output.reduce((q,r)=>q+r.w,0)};
});
function fitRegular(){
 return read(`(()=>{const out=[],root=fleetActive.root;root.updateWorldMatrix(true,true);const inv=root.matrixWorld.clone().invert(),bodyShell=[];root.traverseVisible(o=>{if(o.isMesh&&['body','hood','boot','doorL','doorR','rearDoorL','rearDoorR','frontBumper','rearBumper'].includes(o.userData.fleetRole))bodyShell.push(o);});
 const R=new T.Raycaster(),p=new V(),n=new V();for(const w of wheels){const wb=new T.Box3();w.fleetVisual.updateWorldMatrix(true,true);w.fleetVisual.traverseVisible(o=>{if(!o.isMesh||o.userData.fleetRole!=='tire')return;const pos=o.geometry.attributes.position;for(let i=0;i<pos.count;i++){p.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);wb.expandByPoint(p);}});
 const center=new V();w.p.getWorldPosition(center);const local=root.worldToLocal(center.clone()),rad=(wb.max.y-wb.min.y)*.5,sgn=w.s,tests=[],bad=[],raytr=t=>{const org=new V(sgn*2,t.y,t.z).applyMatrix4(root.matrixWorld),dir=new V(-sgn,0,0).transformDirection(root.matrixWorld);R.set(org,dir);R.near=0;R.far=20;const hits=R.intersectObjects(bodyShell,false);for(const hit of hits){const q=root.worldToLocal(hit.point.clone());if(sgn*q.x>.79&&sgn*q.x<1.29)return {x:+q.x.toFixed(3),y:+q.y.toFixed(3),z:+q.z.toFixed(3),role:hit.object.userData.fleetRole};}return null;};
 for(const dz of [-.66,-.32,0,.32,.66])for(const dy of [-.1,.27,.58]){const q=root.worldToLocal(new V(center.x,center.y+rad*dy,center.z+rad*dz));tests.push(q);let hit=raytr(q);if(hit)bad.push(hit);}
 out.push({w:w.s,axle:w.z,ground:+wb.min.y.toFixed(4),radius:+rad.toFixed(4),nominal:spec.r,center:local.toArray().map(q=>+q.toFixed(3)),checks:tests.length,bad});}return out;})()`);}
if(!baseline)check('84 regular tyres physically seated on floor: 1260 rays through occupied wheel arches',()=>{
 let rays=0,num=0,faults=[],floors=[];for(let i=0;i<21;i++){config(i);const fit=fitRegular();for(const w of fit){num++;rays+=w.checks;floors.push(Math.abs(w.ground));if(w.bad.length||Math.abs(w.radius-w.nominal)>.023||Math.abs(w.ground)>.035)faults.push({id:i,...w});}}
 assert.equal(faults.length,0,JSON.stringify(faults.slice(0,7)));return {tyres:num,rays,maxGroundError:+Math.max(...floors).toFixed(4)};
});
if(!baseline)check('all driver camera and hood views have clear forward visibility in 24 vehicles and both qualities',()=>{
 let opaque=[],modes=0,rays=0,bladeRays=0,corridorRays=0;for(const quality of ['hd','weak'])for(let i=0;i<24;i++){config(i,quality);const result=read(`(()=>{const root=${region},meshes=[];root.updateWorldMatrix(true,true);root.traverseVisible(m=>{if(m.isMesh&&!panes.includes(m)&&!m.material?.transparent)meshes.push(m);});const out=[];for(let cm of [0,1,2,3,4]){
 mode=cm;resetCameraView();draw();C.updateMatrixWorld(true);const d=C.getWorldDirection(new V()),p=C.getWorldPosition(new V()),rc=new T.Raycaster(p,d,.075,cm===4?3:1.8);
 const trace=()=>rc.intersectObjects(meshes,false).map(h=>({name:h.object.name,d:h.distance,color:h.object.material.color?.getHexString(),local:root.worldToLocal(h.point.clone()).toArray()}));
 const hits=cm===2||cm===4?trace():[],corridor=[];
 // The truck has genuine narrow external rubber wiper blades. The driver's
 // corrected rearward eye can look through one blade, not the cab. Test the
 // surrounding 9-ray road-view corridor and require any hit to lie on the
 // actual swept blade (not arbitrary rubber, pillars, dash, or bodywork).
 if(model===23&&cm===4){for(const dx of [-.04,0,.04])for(const dy of [-.04,0,.04]){
  rc.set(p,new V(dx,dy,-1).transformDirection(C.matrixWorld));corridor.push(trace());}}
 out.push({cm,finite:[...p.toArray(),...d.toArray()].every(Number.isFinite)&&d.lengthSq()>.99,forward:Math.abs(d.dot(new V(sin(a),0,-cos(a)))),hits,corridor});}return out;})()`);
 for(const r of result){modes++;assert.ok(r.finite,'Invalid camera '+i+'/'+r.cm);if(r.cm!==2&&r.cm!==4)continue;rays++;assert.ok(r.forward>.85,'Initial gaze not frontal '+i+'/'+r.cm);
 if(i===23&&r.cm===4){
  corridorRays+=r.corridor.length;assert.equal(r.corridor.length,9);let clear=0;
  for(const hits of r.corridor){if(!hits.length){clear++;continue;}
   const isBlade=hits.length===2&&hits[1].d-hits[0].d<.04&&hits.every(h=>{const [x,y,z]=h.local;const q=Math.abs(x);return h.name==='Longhaul · cab and chassis'&&h.color==='17191b'&&q>=.18&&q<=.49&&y>=.99&&y<=1.21&&Math.abs(y-(q>=.376?1.005+(.48-q)*(.093/.104):1.098+(.376-q)*(.099/.185)))<.025&&z<-2.30&&z>-2.40;});
   if(!isBlade)opaque.push({id:i,quality,mode:r.cm,hits});else bladeRays++;
  }assert.ok(clear>=7,'Truck road-view corridor obstructed: '+clear+'/9 clear');
 }else if(r.hits.length)opaque.push({id:i,quality,...r});
 }}
 assert.equal(opaque.length,0,JSON.stringify(opaque.slice(0,12)));return {cameraPoses:modes,forwardRays:rays,truckCorridorRays:corridorRays,thinPhysicalWiperRays:bladeRays,opaqueObstructions:opaque.length};
});
if(!baseline)check('registered panels detach, fleet paint follows the real paint control, glass shatters and repairs',()=>{
 let panelCount=0,paneCount=0;for(let i=0;i<21;i++){config(i);const row=read(`(()=>{const a=fleetActive,pp=panels.filter(p=>isInside(p.p,a.root)),kinds=pp.map(p=>p.kind),pg=a.panes.filter(o=>panes.includes(o)&&visibleUnder(o,a.root));const previous=paint.color.getHex();paint.color.setHex(0xb43067);const colors=[];a.root.traverseVisible(m=>{if(m.userData.fleetMaterial==='paint')colors.push(m.material.color.getHex());});paint.color.setHex(previous);
 for(const p of pp)release(p.p,p.kind,0,1,14,p.s);let detach=pp.filter(p=>!p.p.visible).length;reset();const rebuilt=pp.every(p=>p.p.visible);shatter();const disappeared=pg.every(p=>!p.visible);reset();return {kinds,detach,rebuilt,colorsOk:colors.length>1&&colors.every(c=>c===0xb43067),panes:pg.length,disappeared,reglazed:pg.every(p=>p.visible)};})()`);
 assert.ok(row.colorsOk&&row.rebuilt&&row.disappeared&&row.reglazed,'paint/repair '+i+':'+JSON.stringify(row));assert.ok(row.kinds.includes('hood')&&row.kinds.filter(k=>k==='door').length>=2&&row.kinds.filter(k=>k==='bumper').length>=2&&row.detach===row.kinds.length&&row.panes>0,'missing attachment '+i+':'+JSON.stringify(row));panelCount+=row.detach;paneCount+=row.panes;}
 return {cars:21,panelsReleasedAndRepaired:panelCount,panesShatteredAndRepaired:paneCount};
});
if(!baseline)for(const quality of ['hd','weak'])check('crash actually changes skin, replay seek restores it, repair returns original '+quality,()=>{
 let damaged=0,replayed=0,rows=[];for(let i=0;i<24;i++){config(i,quality);
 const row=read(`(()=>{capture(true);v=22;hit(22,0,1);for(let n=0;n<43;n++){step(1/60);simClock+=1/60;if(n%8===0)capture(true);}capture(true);const target=pieces.filter(p=>isInside(p.m,${region})),changed=target.filter(p=>p.att.array.some((v,i)=>v!==p.orig[i])).length,before=pieces.map(p=>p.att.array.slice()),health=damage,ready=history.length;replayButton.click();const opened=!!replay;
 let sought=false;if(replay){sought=replaySeek(replay.start,true);stopReplay();}const exact=pieces.every((p,i)=>p.att.array.every((v,k)=>v===before[i][k]));reset();const restored=pieces.every(p=>p.att.array.every((v,k)=>v===p.orig[k]))&&damage===0;return {changed,skins:target.length,health,ready,opened,sought,exact,restored};})()`);
 if(row.changed)damaged++;if(row.opened&&row.sought)replayed++;if(!(row.health>0&&row.changed>0&&row.opened&&row.sought&&row.exact&&row.restored))rows.push({id:i,...row});}
 assert.equal(rows.length,0,JSON.stringify(rows));return {damaged,replayedAndRestored:replayed};
});
if(!baseline)check('repeated selection never accumulates roots, registrations or soft-body bindings',()=>{
 let observations=[],signature=null;for(let cycle=0;cycle<3;cycle++){let state=[];for(let i=0;i<24;i++){config(i,cycle%2?'weak':'hd');state.push(read(`(()=>{const regs=new Set(panels.map(p=>p.p)),pn=new Set(panes);let active=0;body.traverseVisible(q=>{if(q.userData.fleetId!==undefined&&q.parent===body)active++;});return {regs:panels.length,unique:regs.size,panes:panes.length,uniquePanes:pn.size,active,cached:fleetCache.size,sim:pieces.length};})()`));}
 for(const [i,r] of state.entries()){assert.equal(r.regs,r.unique,'duplicate part '+i);assert.equal(r.panes,r.uniquePanes,'duplicate glass '+i);assert.ok(r.cached<=3,'too many complete cars retained '+i);assert.ok(r.sim>0);assert.equal(r.active,i<21?1:0,'rendered coachwork roots '+i);}
 const snapshot=state.map(r=>[r.regs,r.panes,r.active,r.sim]);if(signature)assert.deepEqual(snapshot,signature,'lists grow or change per garage cycle');signature=snapshot;observations.push(Math.max(...state.map(r=>r.cached)));}
 return {selections:72,peakBuiltFleetCache:Math.max(...observations)};
});
console.log('FLEET QA SUMMARY',JSON.stringify({groups:checks,failed:failures.length,engine:'real Three.js geometry + physics, DOM and GPU mocked'}));process.exitCode=failures.length?1:0;
