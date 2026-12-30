// The exact embedded Three.js projects real meshes. The DOM and GL backend are replaced
// in this suite; use the separately run real browser touch walkthrough for event integration.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const h=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run,read,pointer,canvas,get,key}=new Function('require','__dirname','process',h+'\nreturn {run,read,pointer,canvas,get,key};')(require,__dirname,process);
let failures=0;
function check(name,fn){try{console.log('PASS',name,JSON.stringify(fn()||{}))}catch(e){failures++;console.error('FAIL',name,e.stack||e)}}
function config(id){run(`model=${id};level=2;urban=race=false;density=1;mode=0;setPerformance('weak',false,false);configure();garage(false);clearInput();a=v=u=yaw=0;frameClock=1/30;draw(false)`)}
function dimensions(w,h,dpr=1){run(`innerWidth=${w};innerHeight=${h};devicePixelRatio=${dpr};resize();draw(false);`)}
check('all body and wheel bounds fit external cameras on mobile/tablet, even a bent articulated rig',()=>{
 let cases=0,corners=0,maxX=0,maxY=0;
 for(const id of [21,22,23]){
  config(id);
  for(const bend of id===23?[0,.84]:[0]){
   run(`if(spec.heavy==='truck'){trailerHeading=a+${bend};trailerRig.rotation.y=-trailerHeading;trailerRig.updateMatrixWorld(true);}`);
   const boxVertices=read(`(()=>{const coordinates=[];for(const root of [car,...(model===23?[trailerRig]:[])]){root.updateMatrixWorld(true);const inv=root.matrixWorld.clone().invert(),v=new V(),bb=new T.Box3();root.traverseVisible(mesh=>{if(!mesh.isMesh)return;const p=mesh.geometry.attributes.position,M=inv.clone().multiply(mesh.matrixWorld);for(let i=0;i<p.count;i++)bb.expandByPoint(v.fromBufferAttribute(p,i).applyMatrix4(M));});for(const x of [bb.min.x,bb.max.x])for(const y of [bb.min.y,bb.max.y])for(const z of [bb.min.z,bb.max.z])coordinates.push(new V(x,y,z).applyMatrix4(root.matrixWorld).toArray());}return coordinates})()`);
   for(const [w,h] of [[390,844],[844,390],[1280,720]]){
    dimensions(w,h);
    for(const mode of [0,1,3]){
     run(`mode=${mode};resetCameraView();`);
     const readings=read(`(()=>{const out=[],vertices=${JSON.stringify(boxVertices)};for(const tilt of [.321,.76])for(let i=0;i<12;i++){orbit=camOrbit=i*pi/6;orbitTilt=camTilt=tilt;draw(false);const res={mx:0,my:0,z:0,near:C.near};for(const coords of vertices){const p=new V(...coords).project(C);res.mx=max(res.mx,abs(p.x));res.my=max(res.my,abs(p.y));res.z=max(res.z,abs(p.z));}out.push(res);}return out})()`);
     for(const q of readings){cases++;corners+=boxVertices.length;maxX=Math.max(maxX,q.mx);maxY=Math.max(maxY,q.my);assert.ok(q.mx<.985&&q.my<.985&&q.z<1&&q.near>=.20,JSON.stringify({id,bend,w,h,mode,...q}))}
    }
   }
  }
 }
 return {cameraPoses:cases,projectedCorners:corners,worstHorizontalNDC:+maxX.toFixed(3),worstVerticalNDC:+maxY.toFixed(3)};
});
check('camera-only recenter preserves motion, held pedal, selected lens and damage',()=>{
 config(21);dimensions(844,390);let n=0;
 for(const m of [0,1,2,3,4]){
  run(`mode=${m};resetCameraView();v=18.3;damage=24.5;draw(false);`);
  const gas=get('gasPedal');pointer(gas,'pointerdown',61,790,300);
  pointer(canvas,'pointerdown',62,300,170);pointer(canvas,'pointermove',62,435,125);pointer(canvas,'pointerup',62,435,125);
  assert.equal(run('mode'),m);assert.equal(get('camHome').hidden,false);assert.ok(run('!!keys.KeyW'));
  if(n++%2)key('keydown','Home');else get('camHome').click();
  assert.ok(run(`mode===${m}&&v===18.3&&damage===24.5&&!!keys.KeyW&&$('camHome').hidden&&orbit===0&&headYaw===0&&headPitch===0`));
  pointer(gas,'pointerup',61,790,300);
 }
 return {lenses:n};
});
check('pinch survivor cannot rotate or switch a camera; pinch in cockpit changes field of view only',()=>{
 config(21);dimensions(844,390);
 for(const m of [0,1,2,3,4]){
  run(`mode=${m};resetCameraView();draw(false);`);const before=run('C.fov'),beforePos=read('C.position.toArray()');
  pointer(canvas,'pointerdown',87,210,150);pointer(canvas,'pointerdown',88,310,150);
  pointer(canvas,'pointermove',88,380,151);pointer(canvas,'pointerup',88,380,151);pointer(canvas,'pointermove',87,335,220);pointer(canvas,'pointerup',87,335,220);
  assert.ok(run(`mode===${m}&&!cameraPointers.size&&orbit===0&&headYaw===0&&orbitZoom<6.1`));run('for(let j=0;j<35;j++)draw(false);');
  if(m===2||m===4){assert.ok(run('C.fov')<before-4);assert.deepEqual(read('C.position.toArray()'),beforePos);}
 }
 return {lenses:5};
});
check('all five rendered cameras follow pixels, keep both axes independent and stop on release',()=>{
 config(21);const samples=[];
 for(const [w,h,dpr] of [[390,844,1],[780,1688,3],[1280,720,2]]){
  dimensions(w,h,dpr);
  for(const m of [0,1,2,3,4])for(const [sx,sy] of [[1,0],[-1,0],[0,1],[0,-1]]){
   run(`mode=${m};a=0;v=0;paused=false;resetCameraView();draw(false)`);
   const ratio=run('gestureRadiansPerPixel()'),delta=.07,span=delta/ratio,dx=sx*span,dy=-sy*span;
   const get=()=>read(`(()=>{C.updateMatrixWorld(true);const v=C.getWorldDirection(new V());return {yaw:Math.atan2(v.x,-v.z),pitch:Math.asin(v.y),r:C.position.distanceTo(cameraAim),y:C.position.y,fov:C.fov}})()`);
   const before=get();pointer(canvas,'pointerdown',92,160,230);pointer(canvas,'pointermove',92,160+dx,230+dy);
   const target=read('[orbit,orbitTilt,headYaw,headPitch]'),actual=read('[camOrbit,camTilt,camHeadYaw,camHeadPitch]');assert.deepEqual(actual,target);
   run('draw(false)');const after=get();
   const yaw=Math.atan2(Math.sin(after.yaw-before.yaw),Math.cos(after.yaw-before.yaw)),pitch=after.pitch-before.pitch;
   assert.ok(sx?Math.abs(yaw-delta*sx)<.004&&Math.abs(pitch)<.004:Math.abs(yaw)<.004&&Math.abs(pitch-delta*sy)<.004,JSON.stringify({m,sx,sy,yaw,pitch}));
   if([0,1,3].includes(m)){assert.ok(Math.abs(after.r-before.r)<.001,JSON.stringify({m,before,after}));if(sx)assert.ok(Math.abs(after.y-before.y)<.001,'horizontal swipe changed elevation');assert.equal(before.fov,after.fov);}
   pointer(canvas,'pointerup',92,160+dx,230+dy);run('for(let j=0;j<15;j++)draw(false)');assert.deepEqual(get(),after,'camera drift after release');samples.push([w,h,dpr,m,sx,sy]);
  }
 }
 return {samples:samples.length,angleDeg:4.010704565915763,postReleaseDrift:0};
});
check('manual chase holds world heading while the vehicle turns, and releases without snap',()=>{
 config(21);dimensions(844,390);run('mode=0;a=0;v=0;resetCameraView();draw(false)');
 pointer(canvas,'pointerdown',94,150,160);pointer(canvas,'pointermove',94,200,160);run('draw(false)');const before=run('Math.atan2(C.getWorldDirection(new V()).x,-C.getWorldDirection(new V()).z)');
 run('a=.5;draw(false)');const held=run('Math.atan2(C.getWorldDirection(new V()).x,-C.getWorldDirection(new V()).z)');assert.ok(Math.abs(before-held)<1e-9);
 pointer(canvas,'pointerup',94,200,160);run('draw(false)');const released=run('Math.atan2(C.getWorldDirection(new V()).x,-C.getWorldDirection(new V()).z)');assert.ok(Math.abs(released-held)<1e-9);
 run('a=.6;draw(false)');const follow=run('Math.atan2(C.getWorldDirection(new V()).x,-C.getWorldDirection(new V()).z)');assert.ok(Math.abs(follow-released-.1)<1e-9);return {before,held,released,follow};
});
check('cab yaw and pitch are metric angles, not distorted by each vehicle body scale',()=>{
 let maxYawErr=0,maxPitchErr=0,n=0;
 for(const id of [0,14,21,22,23]){config(id);const rows=read(`(()=>{mode=4;resetCameraView();const out=[];for(const yaw of [-.82,.34,1.05])for(const pitch of [-.39,.23]){headYaw=camHeadYaw=yaw;headPitch=camHeadPitch=pitch;draw(false);const d=C.getWorldDirection(new V()).applyQuaternion(body.getWorldQuaternion(new T.Quaternion()).invert());out.push([abs(Math.atan2(d.x,-d.z)-yaw),abs(Math.asin(d.y)-(pitch-(spec.heavy?.064:.006)))]);}return out})()`);for(const [ye,pe] of rows){n++;maxYawErr=Math.max(maxYawErr,ye);maxPitchErr=Math.max(maxPitchErr,pe);}}
 assert.ok(maxYawErr<1e-8&&maxPitchErr<1e-8,JSON.stringify({maxYawErr,maxPitchErr}));return {angles:n,maxYawErr,maxPitchErr};
});
check('exterior camera retracting against a wall does not enter a tall vehicle roof',()=>{
 let n=0;
 for(const id of [0,21,22,23]){config(id);const r=read(`(()=>{mode=0;resetCameraView();const orig=nearbyWalls;try{nearbyWalls=()=>[{x,z:z+2.20,w:13,d:.6,h:7,race:false}];draw(false);return {scale:cameraWallScale,y:C.position.y,roof:camCeil,near:C.near};}finally{nearbyWalls=orig}})()`);assert.ok(r.scale<.6&&r.y>=r.roof-.005&&r.near<=.3,JSON.stringify({id,...r}));n++;}
 return {vehicles:n};
});
check('heavy cockpit has an unobstructed road ray and visible upper steering rim',()=>{
 const results=[];
 for(const id of [22,23]){config(id);dimensions(960,540);const r=read(`(()=>{mode=4;resetCameraView();draw(false);const str=spec.heavy==='bus'?busSteering:truckSteering,top=new V(0,.115,0);str.localToWorld(top);const screen=top.project(C);
  const dir=C.getWorldDirection(new V()),root=spec.heavy==='bus'?busModel:truckModel,solid=[];root.traverseVisible(m=>{if(m.isMesh&&!panes.includes(m)&&!m.material?.transparent)solid.push(m);});const walls=new T.Raycaster(C.position,dir,.07,2.1).intersectObjects(solid,false);
  let tight=0;for(const xx of [-.50,-.30,-.12,.12,.30,.50])for(const yy of [-.12,.12]){const rc=new T.Raycaster();rc.near=.064;rc.far=.45;rc.setFromCamera(new T.Vector2(xx,yy),C);if(rc.intersectObjects(solid,false).length)tight++;}
  return {mode,upperRimY:screen.y,upperRimX:screen.x,obstructions:walls.length+tight,forward:dir.z};})()`);
 assert.ok(r.obstructions===0&&absR(r.upperRimX)<.2&&r.upperRimY>-.99&&r.upperRimY<-.2&&r.forward<-.99,JSON.stringify({id,...r}));results.push({id,upperRimY:+r.upperRimY.toFixed(3)});}
 function absR(x){return Math.abs(x)}
 return results;
});
process.exitCode=failures?1:0;
