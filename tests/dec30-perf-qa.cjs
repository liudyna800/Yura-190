// Actual embedded driving logic/Three.js geometry. No hardware GPU or Android timing claim.
// node tests/dec30-perf-qa.cjs index.html [--bench] ; --bench also works on the previous release.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const harness=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run,read}=new Function('require','__dirname','process',harness+'\nreturn {run,read};')(require,__dirname,process);
const check=(name,fn)=>{console.log('PASS',name,JSON.stringify(fn()));};
const bindingStats='(()=>{const tables=[...new Set([regularPieces,solarisPieces,busPieces,truckPieces,...(typeof fleetCache==="undefined"?[]:[...fleetCache.values()].map(c=>c.pieces)),...skinBindingLRU])];return tables.map(list=>list.reduce((sum,p)=>sum+(p.bindIds?.byteLength||0)+(p.bindWeights?.byteLength||0)+(p.rootRest?.byteLength||0),0));})()';
if(process.argv.includes('--bench')){
 const startupBytes=read(bindingStats);
 run(`window.perfTestClock=0;performance.now=()=>perfTestClock;setPerformance('weak',false);level=11;model=21;urban=race=false;density=1;configure();garage(false);draw();`);
 const meta=read(`(()=>{let visits=0,full=0,visible=0,rig=new Set();for(let r of [car,trailerRig]){r.traverse(v=>{full++;rig.add(v);});r.traverseVisible(()=>visible++);}
  const p=T.Object3D.prototype,raw=p.updateMatrix;p.updateMatrix=function(){if(rig.has(this))visits++;return raw.call(this);};try{draw(false);}finally{p.updateMatrix=raw;}
  let activeBatches=staticBatches.filter(b=>{let q=b.parent;while(q&&q!==S&&q.visible)q=q.parent;return q===S;}).length;
  return {visits,full,visible,activeBatches,totalBatches:staticBatches.length,traffic:ukFleet.filter(o=>o.p.visible).length,scale:weakScale};})()`);
 const measure=(code,n)=>{const vals=[];run(code);for(let i=0;i<n;i++){let t=performance.now();run(code);vals.push(performance.now()-t);}vals.sort((a,b)=>a-b);return +vals[vals.length>>1].toFixed(2);};
 // Keep the same CPU renderer/DOM, 4 vehicles, map, geometry, camera, logical
 // viewport, scale and scripted 120-frame camera/HUD timeline for both files.
 const draws=measure(`for(let i=0;i<120;i++){perfTestClock+=1000/30;draw(false);}`,5);
 const queries=measure(`for(let i=0;i<50000;i++){const j=i%96;nearbyWalls(2.1+j*.1,27-j*.2,12);}`,5);
 const solvers=measure(`for(let i=0;i<160;i++){deformTime=10;deformTick=-5;updateLattice(1/120);}`,5);
 console.log('BENCH',JSON.stringify({startupBindingBytes:startupBytes.reduce((a,b)=>a+b,0),...meta,renderCPU120Ms:draws,wallQueries50kMs:queries,spring160TicksMs:solvers}));
 process.exit();
}
check('Only the starting sedan skin weights are allocated; LRU rebuilds identical original data',()=>{
 const bytes=read(bindingStats);assert.deepEqual(bytes.slice(0,4).map(Boolean),[false,true,false,false]);assert.ok(bytes.slice(4).every(b=>b===0));
 const data=read(`(()=>{const p=solarisPieces[0],w=p.bindWeights.slice(),ids=p.bindIds.slice(),r=p.rootRest.slice(),b=a=>a.reduce((s,v)=>s+(v.bindIds?.byteLength||0)+(v.bindWeights?.byteLength||0)+(v.rootRest?.byteLength||0),0);
  const seen=new Set([regularPieces,solarisPieces,busPieces,truckPieces]);let peak=0;for(let m of [22,23,0,2,8,10,18,20,21,23,22,21]){model=m;configure();if(!pieces.every(v=>v.bindWeights?.length===8*v.att.count&&v.rootRest?.length===3*v.att.count))throw Error('Active mesh unbound');
   seen.add(pieces);for(const list of skinBindingLRU)seen.add(list);if(typeof fleetCache!=='undefined')for(const entry of fleetCache.values())seen.add(entry.pieces);const all=[...seen].filter(Boolean).map(b);if(all.filter(Boolean).length>2||skinBindingLRU.length>2)throw Error('Cache exceeds two rigs');peak=Math.max(peak,all.reduce((s,n)=>s+n,0));}
  return {exact:w.every((v,i)=>v===p.bindWeights[i])&&ids.every((v,i)=>v===p.bindIds[i])&&r.every((v,i)=>v===p.rootRest[i]),maxBytes:peak};})()`);
 assert.ok(data.exact);return {initialBytes:bytes.reduce((s,v)=>s+v,0),...data};
});
check('Six-neighbour spring integration matches reference positions and velocities bit for bit',()=>{
 const q=read(`(()=>{const nn=new Float32Array(nodes.length),vv=new Float32Array(nodes.length),nv=new Float32Array(nodes.length);resetLattice();
  for(let i=0;i<nodes.length;i++){nn[i]=nodes[i]=Math.sin(i*.031)*.22;vv[i]=nodeVel[i]=Math.sin(i*.123)*.92;plastic[i]=Math.cos(i*.074)*.11;}
  let comparisons=0;for(let it=0;it<45;it++){const t=it%3===0?1/60:1/120;for(let id=0;id<LCOUNT;id++)for(let c=0;c<3;c++){
   const a=id*3+c,base=nn[a]-plastic[a];let sum=0;for(let q=0;q<6;q++){const m=latticeNeighbors[id*6+q]*3+c;sum+=nn[m]-plastic[m]-base;}nv[a]=vv[a]+((plastic[a]-nn[a])*140+sum*19-vv[a]*14)*t;}
   advanceLatticeSprings(t);for(let a=0;a<nodes.length;a++){vv[a]=nv[a];nn[a]+=vv[a]*t;if(nodes[a]!==nn[a]||nodeVel[a]!==vv[a])throw Error('Changed spring '+it+':'+a);comparisons+=2;}}
  resetLattice();return {comparisons,steps:45};})()`);
 return q;
});
check('Cached grid returns exactly the ordered cells of the original broadphase',()=>{
 const n=run(`(()=>{setPerformance('weak',false);let n=0;
  for(let l=0;l<tracks.length;l++){level=l;urban=l===0;race=l===1;configure();const all=boundaries(),size=wallCell;for(let i=0;i<72;i++){
   const cx=((i*263)%850)-425,cz=((i*289)%1250)-625,r=(i*19)%65+.125,x0=Math.floor((cx-r)/size),x1=Math.floor((cx+r)/size),z0=Math.floor((cz-r)/size),z1=Math.floor((cz+r)/size);
   const ref=all.filter(b=>Math.floor((b.x+b.w/2)/size)>=x0&&Math.floor((b.x-b.w/2)/size)<=x1&&Math.floor((b.z+b.d/2)/size)>=z0&&Math.floor((b.z-b.d/2)/size)<=z1);
   let out=nearbyWalls(cx,cz,r);if(ref.length!==out.length||ref.some((b,j)=>b!==out[j]))throw Error('Candidate mismatch '+l+'/'+i);
   if(nearbyWalls(cx,cz,r)!==out)throw Error('Hot range not reused');n++;}}return n;})()`);
 return {rangeQueries:n};
});
check('Optimized render world matrices equal full Three.js traversal; switching rigs, qualities, cameras, damage',()=>{
 const q=read(`(()=>{let frames=0,matrices=0,err=0;const old=R.render,raw=T.Object3D.prototype.updateMatrixWorld;
  R.render=function(scene,camera){old.call(this,scene,camera);const check=[];for(let p of [car,trailerRig,playerBatchRoot].filter(Boolean))p.traverseVisible(o=>check.push([o,o.matrixWorld.elements.slice()]));
   for(let p of [car,trailerRig,playerBatchRoot].filter(Boolean))raw.call(p,true);
   for(let [obj,m] of check){matrices++;for(let i=0;i<16;i++)err=Math.max(err,Math.abs(m[i]-obj.matrixWorld.elements[i]));}frames++;};
  try{for(const quality of ['hd','weak','eco','weak']){setPerformance(quality,false,false);for(const m of [21,22,23,0]){level=11;urban=race=false;model=m;configure();garage(false);
   for(let camera of [0,1,2,3,4]){mode=camera;keys.KeyW=1;for(let t=0;t<8;t++)step(1/120);draw(false);}v=15;hit(12,0,1);step(1/120);draw(false);reset();draw(false);}}}finally{R.render=old;}
  return {matrices,frames,maxError:err};})()`);
 assert.ok(q.matrices>1000);assert.ok(q.maxError<1e-8,q.maxError);return q;
});
check('Frame counter reports drawn frames, not refresh callbacks or fixed sim ticks, and excludes pause',()=>{
 const v=read(`(()=>{const text=()=>$('liveFrameRate').textContent;resetFrameMeter();for(let i=0;i<=120;i++)sampleFrameMeter(i*1000/120,true,i%4===0);let thirty=text();sampleFrameMeter(2000,false,false);let pausedText=text();for(let i=0;i<=60;i++)sampleFrameMeter(9000+i*1000/60,true,true);let sixty=text();sampleFrameMeter(12000,true,true);let stall=text();resetFrameMeter();return {thirty,sixty,pausedText,stall};})()`);
 assert.equal(v.thirty,'30 FPS');assert.equal(v.sixty,'60 FPS');assert.equal(v.pausedText,'— FPS');assert.equal(v.stall,'1 FPS');return v;
});
