const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const h=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run,read,canvas,pointer}=new Function('require','__dirname','process',h+'\nreturn {run,read,canvas,pointer};')(require,__dirname,process);
let pass=0,failed=0;function check(name,fn){try{console.log('PASS',name,JSON.stringify(fn()));pass++;}catch(e){console.error('FAIL',name,e.stack);failed++;}}
check('All chassis have full parking rack travel and physical speed limit, independent of input direction',()=>{
 const out=read(`(()=>{const result=[];for(const [i,s] of cars.entries()){
 const L=chassisWheelbase(s);for(const speed of [0,2.78,5.56,13.89,27.78,38]){
 const angle=chassisSteeringAngle(s,speed,1,1),ramp=Array.from({length:101},(_,n)=>chassisSteeringAngle(s,speed,1,n/100));
 result.push({i,L,speed,angle,ramp,opposite:chassisSteeringAngle(s,speed,1,-1),neutral:chassisSteeringAngle(s,speed,1,0),ay:speed*speed*Math.tan(angle)/L,heavy:!!s.heavy});}}return result})()`);
 for(const r of out){assert.ok(Number.isFinite(r.angle)&&r.angle>0&&r.angle<=.70);assert.ok(Math.abs(r.angle+r.opposite)<1e-10&&r.neutral===0);if(r.speed<=2.78)assert.ok(r.angle>=.55&&r.angle<=.70);assert.ok(r.ay<=(r.heavy?4.7:8.05));
   for(let n=1;n<r.ramp.length;n++)assert.ok(r.ramp[n]>r.ramp[n-1]&&r.ramp[n]-r.ramp[n-1]<r.angle*.031);
   if(r.speed<=5.56)assert.ok(r.ramp[25]/r.angle<.22,'parking rack must be progressive near centre');
   if(r.speed>=27.78){assert.ok(r.ramp[10]/r.angle>.24&&r.ramp[10]/r.angle<.30,'small highway corrections should be usable');assert.ok(r.ramp[25]/r.angle>.55&&r.ramp[25]/r.angle<.61,'a quarter of the rack should be a genuine lane correction');assert.ok(r.ramp[5]/r.angle<.15,'small highway movement remains bounded');}}
 for(let m=0;m<24;m++){const l=out.filter(r=>r.i===m);for(let n=1;n<l.length;n++)assert.ok(l[n].angle<=l[n-1].angle+1e-9);}
 const solaris=out.find(r=>r.i===21&&r.speed===5.56);assert.ok(solaris.angle>.50,'20 km/h city turn must not lose half its rack travel');
 return {models:24,samples:out.length,rampSamples:out.length*101,solaris20deg:solaris.angle*180/Math.PI,solaris100deg:out.find(r=>r.i===21&&r.speed===27.78).angle*180/Math.PI};
});
check('Touch steering responds quickly at urban speed, centers and reverses symmetrically',()=>{
 const rows=[];for(const id of [0,14,21,22,23])for(const sign of [-1,1]){
  run(`model=${id};level=2;urban=race=false;density=0;configure();garage(false);reset();v=5.56;u=yaw=steer=0;keys.KeyW=true;keys.${sign>0?'KeyD':'KeyA'}=true;`);
  run('for(let i=0;i<12;i++)step(1/60)');const a=read('[steer,yaw,v,damage]');assert.ok(a[0]*sign>.17&&a[0]*sign<.43&&a[1]*sign>.015&&a[3]===0,JSON.stringify({id,sign,a}));run('clearInput();for(let i=0;i<38;i++)step(1/60)');
  const center=run('steer');assert.ok(Math.abs(center)<.03);rows.push({id,sign,rack:a[0],yaw:a[1],center});
 }
 return {cases:rows.length,solaris:rows.filter(q=>q.id===21)};
});
check('Look behind in cabin with direct input and stop exactly on release',()=>{
 run('model=21;level=2;urban=race=false;configure();garage(false);mode=4;paused=false;resetCameraView();draw(false)');
 const span=.7/run('gestureRadiansPerPixel()');for(let i=0;i<3;i++){pointer(canvas,'pointerdown',7,180,300);pointer(canvas,'pointermove',7,180+span,300);pointer(canvas,'pointerup',7,180+span,300);}
 const yaw=run('headYaw');assert.ok(yaw>Math.PI/2&&yaw<Math.PI);assert.equal(run('camHeadYaw'),yaw);
 run('for(let i=0;i<12;i++)draw(false)');assert.equal(run('camHeadYaw'),yaw);const z=run('C.getWorldDirection(new V()).dot(new V(sin(a),0,-cos(a)))');assert.ok(z<0,'cabin cannot look back');return {degrees:yaw*180/Math.PI,lookBehind:true};
});
console.log('DIRECT CONTROLS QA',JSON.stringify({passed:pass,failed}));process.exitCode=failed?1:0;
