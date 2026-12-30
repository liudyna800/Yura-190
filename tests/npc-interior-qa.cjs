// Actual production Three.js geometry; DOM and GPU mocked.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const harness=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run}=new Function('require','__dirname','process',harness+'\nreturn {run};')(require,__dirname,process);
const T=run('T'),ids=[...run('npcModels'),22,23],col=0xf4cb31,V=T.Vector3;
function pack(i,far=false){return run('npcPack('+i+','+col+','+far+')');}
function ranges(data,filter){
 const g=data.geos.cab,idx=g.index.array,keep=data.interior.parts.filter(filter).flatMap(p=>Array.from(idx.slice(p.first,p.first+p.count)));
 const positions=g.attributes.position;const arr=[];
 for(const i of keep)arr.push(positions.getX(i),positions.getY(i),positions.getZ(i));
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(arr,3));geo.computeBoundingBox();
 return new T.Mesh(geo,run('npcMat'));
}
function bounds(data,filter){return ranges(data,filter).geometry.boundingBox;}
function ray(meshes,p,d,far=Infinity){let q=new T.Raycaster(new V(...p),new V(...d).normalize(),.00001,far);return q.intersectObjects(meshes,false);}
const by=(data,only)=>ranges(data,p=>only.includes(p.role));
let count=0,err=0;
function check(name,fn){count++;try{console.log('PASS',name,JSON.stringify(fn()));}catch(e){err++;console.error('FAIL',name,e.stack);}}
function digest(data){
 const g=data.geos.single,h=crypto.createHash('sha256');
 for(const attr of [g.index,g.attributes.position,g.attributes.color,g.attributes.normal])h.update(Buffer.from(attr.array.buffer,attr.array.byteOffset,attr.array.byteLength));
 return h.digest('hex');
}
if(process.env.NPC_INTERIOR_BASELINE){console.log(JSON.stringify(ids.map(i=>[i,digest(pack(i,true))])));process.exit();}
check('All 11 close NPC cabins have floor-mounted, truly forward seating and clear headroom',()=>{
 let seats=0,rays=0,headGap=Infinity;
 for(const id of ids){
  const data=pack(id);assert.ok(data.interior,'missing interior for '+id);
  const floor=by(data,['floor','driver dais']),roof=[new T.Mesh(data.geos.roof,run('npcMat')),new T.Mesh(data.geos.glass,run('npcMat'))];
  assert.ok(data.interior.seats.some(s=>s.layout==='driver'));
  for(const s of data.interior.seats){seats++;assert.deepEqual(Array.from(s.facing),[0,0,-1]);
   const r=data.interior.parts.slice(s.partStart,s.partStart+s.count),all=new Set(r);
   const base=bounds(data,p=>all.has(p)&&p.role==='mount');
   const pad=bounds(data,p=>all.has(p)&&p.role==='cushion');
   const back=bounds(data,p=>all.has(p)&&p.role==='backrest');
   assert.ok(Math.abs(base.min.y-s.ground)<.003&&Math.abs(base.max.y-pad.min.y)<.016,'rail lost contact id '+id);
   assert.ok(back.min.y<=pad.max.y&&back.max.z>pad.max.z-.058&&back.min.z>pad.min.z+.19,'seat/backrest is separated or backwards id '+id);
   for(const zz of [-.05,.053]){const foot=ray([floor],[s.x,s.ground+.005,s.z+zz],[0,-1,0],.012);assert.ok(foot.length&&Math.abs(foot[0].point.y-s.ground)<.0001,'floating mount '+[id,s.x,s.z]);rays++;}
   const peak=bounds(data,p=>all.has(p));
   const head=ray(roof,[s.x,peak.max.y+.002,(peak.max.z+back.min.z)*.5],[0,1,0],3);
   assert.ok(head.length&&head[0].distance>.024,'roof intersects or fails to shield seat '+[id,s.x,s.z,peak.max.y]);headGap=Math.min(headGap,head[0].distance);rays++;
  }
 }return {profiles:ids.length,seats,rays,minHeadClearance:+headGap.toFixed(3)};
});
check('NPC bus passenger rows leave all three kerb-side doors, centre aisle and both wheel pockets clear',()=>{
 const data=pack(22),i=data.interior;assert.equal(i.doors.length,3);assert.equal(i.seats.length,29);
 let tested=0;
 const steps=by(data,['door step']);
 for(const [l,r] of i.doors)for(const t of [.2,.5,.8])for(const [x,h] of [[.951,.559],[1.107,.436]]){
  const zz=l+(r-l)*t,hit=ray([steps],[x,.68,zz],[0,-1,0],.35)[0];assert.ok(hit&&Math.abs(hit.point.y-h)<.012,'missing physical door tread');tested++;
 }
 for(const s of i.seats){
  const all=new Set(i.parts.slice(s.partStart,s.partStart+s.count)),b=bounds(data,p=>all.has(p));
  if(s.layout==='driver')continue;
  assert.ok(b.min.x>=.178||b.max.x<=-.178,'seat blocks aisle '+[s.x,s.z]);
  if(s.x>0)for(const [l,r] of i.doors)assert.ok(b.max.z<l||b.min.z>r,'seat overlaps door '+s.z);
  for(const zone of i.axleCover)if(s.x*zone.side>0&&(b.min.x>.845||b.max.x<-.845||Math.abs(s.x)>.6))assert.ok(b.max.z<zone.axle-.562||b.min.z>zone.axle+.562,'seat intersects wheelhouse '+s.z);
 }
 return {passengerSeats:28,driverSeats:1,doorTreadRays:tested,freeAisleMeters:.356};
});
check('Both user-reported rim leaks closed by real wheelhouse skins, not opaque glass',()=>{
 const data=pack(22),covers=by(data,['wheel cover']);
 let rays=0,baseRays=0;for(const {axle,side} of data.interior.axleCover){
  for(const off of [-.26,0,.26])for(const y of [.735,.839,.909]){
   const eye=new V(-side*.39,1.84,axle+off*.62),goal=new V(side*1.188,y,axle+off),d=goal.clone().sub(eye);
   const seen=ray([covers],eye.toArray(),d.toArray(),d.length()-.004);
   assert.ok(seen.length,'rim shows from cabin '+[axle,side,off,y]);rays++;
  }
  assert.ok(ray([covers],[side*1.02,1.44,axle],[0,-1,0],.5)[0],'cover not above axle');
  assert.equal(ray([covers],[side*1.38,.918,axle],[ -side,0,0],.162).length,0,'cover invades outer tire volume');baseRays+=2;
 }
 assert.equal(run('npcGlass.transparent && !npcGlass.depthWrite'),true);return {occlusionRays:rays,clearanceRays:baseRays,tintedTransparent:true};
});
check('Every wheel has a continuous rim, at driver position, with a column reaching the dashboard',()=>{
 let column=0,ring=0;
 for(const id of ids){
  const i=pack(id),d=i.interior.drive,s=i.interior.seats.find(s=>s.layout==='driver');
  assert.ok(d.x<0&&Math.abs(s.x-d.x)<.02&&d.z<s.z-.19&&d.y>s.ground+.36,'wheel not at driver '+JSON.stringify({id,d,s}));
  const wheel=by(i,['steering wheel']),stem=by(i,['steering column']),dash=by(i,['dashboard']);
  const b=wheel.geometry.boundingBox,j=stem.geometry.boundingBox,k=dash.geometry.boundingBox,c=new V(d.x,d.y,d.z);
  assert.ok(j.intersectsBox(b)&&k.containsPoint(new V(...d.anchor)),'steering system disconnected '+id);
  for(let q=0;q<14;q++){
   const a=Math.PI*2*(q+.5)/14,x=Math.cos(a),y=Math.sin(a)*.74,z=-Math.sin(a)*.6726;
   const p=[c.x+x*d.r*1.22,c.y+y*d.r*1.22,c.z+z*d.r*1.22];
   const hit=ray([wheel],p,[-x,-y,-z],d.r*.42);assert.ok(hit.length,'wheel rim gap '+[id,q]);ring++;
  }
  column++;
 }
 return {connectedColumns:column,rimRays:ring};
});
check('Far packets are byte-identical and do not build cabins; the near interiors remain in the existing draw packet',()=>{
 const base={"20":"bd001cafbd78d1d8bfd8771f66b2179483d2de8236032c98e94b5992312a36c4","3":"8fdfebc551680fc147933c2ad3df25aa62520050cf7ae1c88e96d87586e71272","0":"751b50836ff702c16dec12cc521dae5a6b0136cd088ef91f9b4533fbd75a4f24","8":"b406bdd249f89d44c49b88523c14c8cbe3e747f8edeebbf69bd378502c7207b7","11":"5dec5407e8d64ff376d83077ed151c329d6178ab840985cb017f8d362b3b43c2","21":"cddf5348ea47bb98f0bd55968bc1d9012fb750b5f705ee655bbc716fd2919860","2":"e1f6db3e3e052bf6f19b44d5ab7c3789856093bb8c296ffc9853b8e45abe43e3","15":"a3094d237f588dba6875ef2e6ae9c615fb14c6b856d1d8baa19f5f24f73421c7","4":"358b6263b037b3b8930b44ba7338c750182a9a638d7134b3723dc02a5f548725","22":"d10a6f012cf242bece02026c0fc2ebf7ab1a867d76463033ac6234955afa1e65","23":"c5f715e933dc6973da0896f300e8ba6aa9e717c890291facd30ae9296ecfb477"};
 const records=[];for(const id of ids){const far=pack(id,true),hi=pack(id);assert.equal(far.interior,null);assert.equal(digest(far),base[id]);assert.deepEqual(Object.keys(hi.geos).sort().join('|'),(id===23?'cab|cargo|front|glass|rear|roof|shell|wheel':'cab|front|glass|rear|roof|shell|wheel'));
   let n=0;for(const [k,g] of Object.entries(hi.geos))n+=g.index.count/3*(k==='wheel'?hi.wheels.length:1);
   assert.ok(n<=(id===22?6660:id===23?6590:4340),'too many new triangles '+[id,n]);records.push([id,n,far.geos.single.index.count/3]);}
 return {records,farIdentical:records.length,drawPacketsAdded:0};
});
console.log((count-err)+'/'+count+' checks passed');if(err)process.exitCode=1;
