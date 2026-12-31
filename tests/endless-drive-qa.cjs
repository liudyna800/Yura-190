#!/usr/bin/env node
// Real vehicle dynamics and Three.js geometry. Only DOM/audio/GPU presentation are mocked.
// node tests/endless-drive-qa.cjs [index.html] [--long] (8.4km normally; optional 100km).
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const long=process.argv.includes('--long'),input=path.resolve(process.argv.slice(2).find(a=>a!=='--long')||path.join(__dirname,'..','index.html'));
// Reuse the existing mobile DOM and renderer bootstrap; stop before its mountain-specific scenarios.
const harness=fs.readFileSync(path.join(__dirname,'pass-drive-qa.cjs'),'utf8'),anchor='const canvas=run(\'R.domElement\');',at=harness.indexOf(anchor);
assert.ok(at>0&&at===harness.lastIndexOf(anchor),'pass-drive bootstrap changed; update the harness boundary');
const env=Object.create(process);env.argv=[process.execPath,__filename,input];
const run=new Function('require','__dirname','process',harness.slice(0,at)+'\nreturn run;')(require,__dirname,env);
const read=s=>JSON.parse(run('JSON.stringify(( '+s+' ))'));
function test(name,src,predicate){const r=read('(()=>{'+src+'})()');console.log(name,JSON.stringify(r));assert.ok(predicate(r),name);}

test('all 24 vehicles: cabin optics and truck hitch across forward/reverse origin boundaries',`
 let tries=0,errors=[],maxGap=0,maxTrailerYaw=0,maxEyeStep=0,maxFovStep=0;level=15;urban=race=false;density=0;
 for(let i=0;i<cars.length;i++){model=i;configure();garage(false);
  for(const dir of [-1,1]){
   reset();const world=4095.9*dir;z=world;x=endlessStripX(world,endlessLaneWidth*.5);y=endlessGround(x,z);
   a=follow=(dir>0?Math.PI:0)-Math.atan((endlessCenter(world+1)-endlessCenter(world-1))*.5);
   v=11.5;u=yaw=0;car.position.set(x,y+.01,z);car.rotation.set(0,-a,0);resetTrailer();endlessTrafficReset();
   const oldHeading=trailerHeading;mode=4;step(1/60);draw();const first=C.position.clone(),fov=C.fov,azu=first.z+endlessOrigin,pos=z+endlessOrigin;
   step(1/60);draw();const stepM=Math.abs(z+endlessOrigin-pos),eyeM=Math.hypot(C.position.x-first.x,C.position.y-first.y,C.position.z+endlessOrigin-azu),
    fovStep=Math.abs(fov-C.fov),truck=spec.heavy==='truck',h=hitchPoint(),gap=truck?Math.hypot(h.x-trailerRig.position.x,h.z-trailerRig.position.z):0,
    trailerTurn=truck?Math.abs(trailerHeading-oldHeading):0;
   if(endlessOrigin!==4096*dir||!Number.isFinite(eyeM)||eyeM>1||stepM<.1||stepM>.35||fovStep>1e-8||gap>.0001||trailerTurn>.15)
    errors.push({model:i,dir,eyeM,fovStep,stepM,gap,trailerTurn,origin:endlessOrigin});
   tries++;maxGap=Math.max(maxGap,gap);maxTrailerYaw=Math.max(maxTrailerYaw,trailerTurn);maxEyeStep=Math.max(maxEyeStep,eyeM);maxFovStep=Math.max(maxFovStep,fovStep);
  }}
 return {tries,errors,maxGap,maxTrailerYaw,maxEyeStep,maxFovStep};
`,r=>r.errors.length===0&&r.tries===48);

test('signed physical route: steer and throttle continuously, no teleport/air/reset/damage',`
 const target=${long?100000:8400},speedTarget=${long?23.5:27},dt=1/60;level=15;model=21;density=0;urban=race=false;configure();garage(false);reset();
 let n=0,maxErr=0,maxAir=0,maxDamage=0,maxZStep=0,maxLocal=0,offTicks=0,prev=endlessOrigin+z;const original=driveCommands;
 // The robot uses the same steering rack, tires and engine as keyboard/touch,
 // with a look-ahead and curvature feed-forward. It never writes the car pose.
 driveCommands=function(speed){const s=endlessOrigin+z,look=Math.max(14,v*.80),wx=endlessStripX(s-look,endlessLaneWidth*.5),
 yawGoal=Math.atan2(wx-x,look),err=Math.atan2(Math.sin(yawGoal-a),Math.cos(yawGoal-a)),tangent=q=>-Math.atan2(endlessCenter(q+2)-endlessCenter(q-2),4),
 ff=(tangent(s-look)-tangent(s))*speed*speed/(look*7.1);
 return {turn:clamp(ff*.83+err*6.0-yaw*.63,-1,1),hand:false,brake:false,throttle:v<speedTarget?1:v>speedTarget+.8?-.3:0};};
 try{for(n=0;n<target*4+10000&&endlessOrigin+z>-target;n++){step(dt);if(off)offTicks++;const s=endlessOrigin+z;
  maxZStep=Math.max(maxZStep,Math.abs(s-prev));prev=s;maxAir=Math.max(maxAir,air);maxDamage=Math.max(maxDamage,damage);
  maxErr=Math.max(maxErr,Math.abs(endlessCrossTrack(x,z)-endlessLaneWidth*.5));maxLocal=Math.max(maxLocal,Math.abs(z));
  if(n%1200===0)draw();if(!Number.isFinite(s))break;}}
 finally{driveCommands=original;}
 const zDone=endlessOrigin+z,distance=endlessDistance(),rebases=endlessRebaseCount,lastOrigin=endlessOrigin;
 x=endlessCenter(zDone)+410;step(dt);const offRoad=off&&x>250&&endlessOrigin===lastOrigin&&trip>=distance&&Number.isFinite(y);
 return {target,n,distance,zDone,rebases,maxErr,maxLocal,maxAir,maxDamage,maxZStep,offTicks,offRoad};
`,r=>r.zDone<=-r.target&&r.distance>=r.target&&r.rebases===Math.floor(r.target/4096)&&r.maxErr<2&&r.maxAir===0&&r.maxDamage===0&&r.maxZStep<1&&r.maxLocal<4097&&r.offTicks===0&&r.offRoad);
