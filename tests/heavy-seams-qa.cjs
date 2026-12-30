const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
// Reuse the exact Three.js game bootstrap used for the heavy geometry suite.
const dir=fs.existsSync(path.join(__dirname,'fleet-heavy-qa.cjs'))?__dirname:path.join(__dirname,'../../yura-hotfix-1230/tests');
const source=fs.readFileSync(path.join(dir,'fleet-heavy-qa.cjs'),'utf8').split('// CPU integration tests for the bus')[0];
const {run}=new Function('require','__dirname','process',source+'\nreturn {run};')(require,dir,process);
const read=s=>JSON.parse(run('JSON.stringify((()=>{'+s+'})())'));
let tests=0,failed=0;
function check(name,fn){++tests;try{console.log('PASS',name,JSON.stringify(fn()));}catch(e){++failed;console.error('FAIL',name,e.message);}}
function configureHeavy(id){
 run("level=12;urban=race=false;density=1;model="+id+";setPerformance('weak',false);configure();garage(false);setDummies(true);mode=0;draw();");
}
for(const id of [22,23])check((id===22?'City bus':'Tractor cab')+' roof, headers, A-pillars and glazing have continuous exterior coverage',()=>{
 configureHeavy(id);
 const info=read(`
 const bus=model===22,root=bus?busModel:truckModel,meshes=root.children.filter(m=>m.isMesh&&m.userData.heavyFleet);
 root.updateWorldMatrix(true,true);
 const miss=[];let tested=0,glass=0;
 function ray(from,to,label,needGlass=false){
  const p=body.localToWorld(new V(...from)),q=body.localToWorld(new V(...to));
  const rr=new T.Raycaster(p,q.clone().sub(p).normalize(),0,q.distanceTo(p));
  const hit=rr.intersectObjects(meshes,false);tested++;
  if(!hit.length||needGlass&&!hit.some(x=>x.object.userData.heavyGlass))miss.push({from,to,label});
  if(hit.some(x=>x.object.userData.heavyGlass))glass++;
 }
 for(const sx of [-1,1])for(const xx of [.025,.16,.29,.42,.56,.68,.8,.89,.927]){
  const x=sx*xx;
  // Region of the reported visible opening at the join of the roof and front visor.
  for(const y of [1.447,1.465,1.478,1.491,1.504,1.518,1.527]){
   if(bus||xx<.92||y<1.519)ray([x,y,-2.62],[x,y,-2.05],'front header');
   if(bus)ray([x,y,2.62],[x,y,2.034],'rear header');
  }
  if(xx<.88)for(const y of [1.047,1.17,1.307,1.402]){
   ray([x,y,-2.62],[x,y,-2.069],'front glazing',true);
   if(bus)ray([x,y,2.62],[x,y,2.02],'rear glazing',true);
  }
 }
 for(const sx of [-1,1])for(const z of (bus?[-2.126,-1.82,-.87,.1,1.03,1.87,2.092]:[-2.163,-2.115,-1.947,-1.72,-1.50]))for(const y of [1.45,1.466,1.482,1.504,1.517,1.539]){
  ray([sx*1.17,y,z],[sx*.53,y,z],'side roof join');
 }
 return {tested,glass,missing:miss.length,examples:miss.slice(0,4)};`);
 assert.equal(info.missing,0,JSON.stringify(info));return info;
});
check('Freight trailer roof edges and both end caps close the cargo shell',()=>{
 configureHeavy(23);
 const info=read(`
 const meshes=trailerPivot.children.filter(m=>m.isMesh&&m.material===HMat.cargo);trailerPivot.updateWorldMatrix(true,true);
 let tested=0,missing=0,examples=[];
 function ray(from,to,label){
  const p=trailerPivot.localToWorld(new V(...from)),q=trailerPivot.localToWorld(new V(...to));
  const r=new T.Raycaster(p,q.clone().sub(p).normalize(),0,q.distanceTo(p));
  tested++;if(!r.intersectObjects(meshes,false).length){missing++;if(examples.length<4)examples.push({from,label});}
 }
 for(const x of [-.93,-.79,-.61,-.34,-.1,.1,.34,.61,.79,.93]){
  for(const y of [.657,.677,.841,1.055,1.326,1.650,1.736,1.77,1.793]){
   if(Math.abs(x)>.92&&y>1.786)continue;
   ray([x,y,-.11],[x,y,.11],'front');ray([x,y,3.11],[x,y,2.83],'back');
  }
  for(const z of [.038,.080,.347,1.251,2.23,2.877,2.916])ray([x,1.96,z],[x,1.73,z],'roof');
 }
 for(const side of [-1,1])for(const z of [.038,.074,.60,1.17,2.11,2.865,2.912])for(const y of [.658,.678,1.29,1.76,1.79])
  ray([side*1.12,y,z],[side*.63,y,z],'side');
 return {tested,missing,examples};`);
 assert.equal(info.missing,0,JSON.stringify(info));return info;
});
check('Only seated heavy occupants are visible; cockpit hides its own driver and resets preserve toggle',()=>{
 let result=[];
 for(const id of [22,23]){
  configureHeavy(id);
  const row=read(`
 const exterior=dummyRigs.map(d=>d.root.visible);
 let cockpit=null,old=R.render;R.render=function(s,c){cockpit=dummyRigs.map(d=>d.root.visible);return old.call(this,s,c);};
 try{mode=4;draw();}finally{R.render=old;}
 const restored=dummyRigs.map(d=>d.root.visible);
 const head=dummyRigs[0].root.position.toArray();
 setDummies(false);reset();const disabled=dummyRigs.map(d=>d.root.visible);setDummies(true);
 return {exterior,cockpit,restored,head,disabled};`);
  assert.deepEqual(row.exterior,[true,id===23]);assert.deepEqual(row.restored,row.exterior);
  assert.deepEqual(row.cockpit,[false,id===23]);assert.deepEqual(row.disabled,[false,false]);
  assert.equal(row.head[2],id===22?-1.686:-1.552);result.push(row);
 }
 return result;
});
console.log('HEAVY SEAMS QA',JSON.stringify({tests,failed,renderer:'actual mesh/ray geometry, GPU visibility is not tested'}));process.exitCode=failed?1:0;
