const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const helper=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {read,run}=new Function('require','__dirname','process',helper+'\nreturn {read,run};')(require,__dirname,process);
const reports=[],round=v=>Math.round(v*1000)/1000;
for(let id=0;id<21;id++){
 const g=read(`(()=>{
  const f=buildFleetCar(${id},fleetProfiles[${id}],cars[${id}]),c=f.roles.cabin,sh=f.root.userData.fleetSeating;
  const extras=Object.values(f.roles).filter(r=>r!==c&&r!==f.roles.steer);
  f.root.updateMatrixWorld(true);
  const ray=new T.Raycaster(), emit=(origin,d,far,meshes)=>{ray.set(new V(...origin),new V(...d));ray.far=far;return ray.intersectObjects(meshes,true)[0]||null;};
  const colors=sh.colors.map(v=>new T.Color(v)),m=c.children.find(m=>m.userData.fleetMaterial==='trim'),g=m.geometry,pp=g.attributes.position,cc=g.attributes.color,nn=g.attributes.normal;
  let fabric=0,invalid=0,tooWide=0,glazing=0,highest=0,maxClip=0,headroom=9,pts=[],back=[],caps=[],slots=[];
  const cp=f.profile.cabin;
  for(let i=0;i<pp.count;i++){
   const x=pp.getX(i),y=pp.getY(i),z=pp.getZ(i),rgb=colors.some(c=>Math.abs(c.r-cc.getX(i))+Math.abs(c.g-cc.getY(i))+Math.abs(c.b-cc.getZ(i))<1e-5);
   if(![x,y,z,nn.getX(i),nn.getY(i),nn.getZ(i)].every(Number.isFinite))invalid++;
   if(!rgb)continue;fabric++;
   if(Math.abs(x)>.84)tooWide++;
   // Independent center/edge windshield envelope: actual nearest opaque roof or glass above this point.
   if(y>f.eye.y-.12 && i%5===0){
    const hit=emit([x,y+.0002,z],[0,1,0],2,extras);
    if(!hit)glazing++;else headroom=Math.min(headroom,hit.distance);
   }
   highest=Math.max(highest,y);
  }
  for(const seat of sh.seats){
   const hit=emit([seat.x,seat.contact+.105,seat.z-.025],[0,-1,0],.21,[c]);
   const head=emit([seat.x,seat.cap+.030,seat.back-.002],[0,-1,0],.20,[c]);
   const rear=emit([seat.x,seat.contact+.21,seat.z-.13],[0,0,1],.55,[c]);
   pts.push(hit?+(hit.point.y-seat.contact).toFixed(4):null);back.push(rear?+rear.distance.toFixed(3):null);caps.push(head?+(head.point.y-seat.cap).toFixed(4):null);
  }
  // A matching ray just to each side should traverse a real harness slot. The
  // neighboring center ray hits the bridge in exactly the same depth interval.
  if([1,7,12,17,19].includes(f.id))for(const seat of sh.seats.filter(s=>s.row===0)){
   const y=seat.cap-.223;const reaches=dx=>!!emit([seat.x+dx,y,seat.back-.055],[0,0,1],.205,[c]);
   slots.push({left:reaches(-.085),right:reaches(.085),bridge:reaches(0)});
  }
  const feet=[-1,1].map(s=>emit([s*f.seatX,f.seatY-.180,f.seatZ-.780],[0,-1,0],.24,[c])?.point.y);
  const floorGap=feet.map(y=>y==null?null:+(f.seatY-.221-y).toFixed(3)),clearance=[];
  for(const seat of sh.seats)for(const dx of [0,.55,-.55]){const hit=emit([seat.x+dx*Math.min(.11,seat.half*.59),seat.cap+.0003,seat.back-.005],[0,1,0],2,extras);clearance.push(hit?+hit.distance.toFixed(3):null);}
  const tri=g.index.count/3;for(const o of [f.root,...f.wheelSets,...f.calipers])o.traverse(m=>{if(m.isMesh)m.geometry.dispose()});
  return {id:${id},name:f.profile.name,layout:sh.layout,pattern:sh.pattern,seats:sh.seats.length,cabinTriangles:tri,fabric,tooWide,glazing,headroom:Math.round(headroom*1000)/1000,highest,invalid,pts,caps,back,floorGap,clearance,slots};
 })()`);
 reports.push(g);
}
console.log(JSON.stringify(reports,null,2));
const bad=[];
for(const g of reports){
 if(g.seats!==(g.layout==='2+2'?4:['split','patrol'].includes(g.layout)?5:2)||g.invalid||g.fabric<800||g.slots.some(s=>s.left||s.right||!s.bridge)||g.tooWide||g.glazing||g.pts.some(x=>x===null||x<-.010||x>.042)||g.caps.some(x=>x===null||Math.abs(x)>.014)||g.back.some(x=>x===null||x<.14||x>.4)||g.clearance.some(x=>x===null||x<.015)||g.floorGap.some(x=>x===null||x<-.015||x>.027))bad.push(g);
}
if(bad.length){console.error('FAIL seat mesh contacts/clearance:',bad.map(g=>[g.id,g.pts,g.caps,g.floorGap,g.glazing,g.clearance,g.slots]));process.exit(1);}
console.error('PASS seats, backrests, head restraints, glazing and footwells:',reports.length,'cars,',reports.reduce((a,g)=>a+g.seats,0),'seats;',Math.min(...reports.map(g=>Math.min(...g.clearance))),'m min roof clearance.');
