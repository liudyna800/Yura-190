const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const full=fs.readFileSync(path.join(__dirname,'astra-career-nav-qa.cjs'),'utf8');
const marker="check('quarry GPS";
const {run,read,get,click,key,pointer,data,configureMap}=new Function('require','__dirname','process',full.slice(0,full.indexOf(marker))+'\nreturn {run,read,get,click,key,pointer,data,configureMap};')(require,__dirname,process);
let failures=0,groups=0;
function check(name,fn){groups++;try{console.log('PASS',name,JSON.stringify(fn()));}catch(e){failures++;console.error('FAIL',name,e.stack);}}
const scenarios=['air-reverse','ice-control','town-clean','east-local','highway-steady','pass-control','quarry-clean'];
check('career expanded from seven to fourteen; mobile-size filter controls and legacy saves work',()=>{
 run('garage(true);garageTab(3);true');click('missionFilterStop');
 assert.equal(run('missionFilter'),'stop');assert.ok(run('missionDefs.length===14&&missionDefs.every(d=>missionButtons.get(d.id).hidden===(d.type!=="stop"))'));
 run("missionButtons.get('air-reverse').click()");assert.equal(get('missionBriefTitle').textContent,'Парковка задним ходом');
 assert.match(get('missionBriefGoals').textContent,/Золото.*Серебро.*Бронза/);
 assert.deepEqual(read("missionReadRecord(missionFind('air-stop'),{time:23.5,medal:2})"),{time:23.5,medal:2});
 assert.deepEqual(read("missionReadRecord(missionFind('air-stop'),{time:20,medal:3,splits:[10,8,20]})"),{time:20,medal:3});
 click('missionFilterAll');assert.ok(run('[...missionButtons.values()].every(b=>!b.hidden)'));
 return {missions:run('missionDefs.length'),viewport:[390,844]};
});
check('real keyboard and touch controls cannot drive or unpause below navigation modal',()=>{
 configureMap(12);const map=get('map');map.focus();click('map');
 assert.equal(run('routeNav.open&&paused'),true);const before=read('[x,z]');
 for(const code of ['KeyP','KeyR','KeyT','KeyC','KeyW','Space'])key('keydown',code);
 pointer(data('KeyW'),'pointerdown',1);run('for(let i=0;i<12;i++)if(!paused)step(1/120);true');
 assert.ok(run('routeNav.open&&paused&&!keys.KeyW'));
 assert.deepEqual(read('[x,z]'),before);
 key('keydown','Tab');assert.ok(run("document.activeElement.id==='routeClear'"));
 key('keydown','Escape');assert.ok(run("!routeNav.open&&!paused&&document.activeElement.id==='map'"));
 key('keydown','KeyW');assert.ok(run('!!keys.KeyW'));key('keyup','KeyW');
 run('paused=true');click('map');click('routeConfirm');assert.ok(run('paused&&!routeNav.open'));
 return {blocked:['P','W','R','T','C','Space','touch gas'],escapeRestored:true,pausedStatePreserved:true};
});
for(const id of scenarios)check('live Solaris completes '+id+' without teleporting',()=>{
 const result=read(`(()=>{
  serviceSet(false);slow=false;setWeather(0);surfaceMode='auto';density=1;model=21;missionStart(${JSON.stringify(id)});
  const id=mission.def.id,def=mission.def,orig=driveCommands;
  let largest=0,peak=0,minimum=0,highestDamage=0,n=0,lastGate=0,offTicks=0;
  const span=(value)=>Math.atan2(sin(value),cos(value));
  driveCommands=function(speed){
   const stop=def.points.slice(mission.index).find(p=>p[3]?.stop),goal=def.points[mission.index];
   let direction=id==='air-reverse'&&mission.index>=2?-1:1,turn=0,maxV=id==='ice-control'?10.7:id==='town-clean'?11.5:id==='east-local'?12.8:id==='highway-steady'?20.4:14.2;
   if(id==='air-reverse'&&direction<0)maxV=5.4;
   let distToStop=stop?hypot(x-stop[0],z-stop[1]):Infinity;
   if(id==='pass-control'){
    const look=clamp(8+abs(speed)*.36,8,15),q=z-look/Math.sqrt(1+((passRoadCenter(z-2)-passRoadCenter(z+2))/4)**2);
    const tx=passRoadCenter(q),e=span(Math.atan2(tx-x,z-q)-a),curv=2*sin(e)/max(4,hypot(tx-x,z-q));
    const limit=chassisSteeringAngle(spec,abs(speed),roadGrip()*tuneTyreFactor(),1),k=abs(span(passRoadHeading(q)-passRoadHeading(z)))/look;
    turn=clamp(1.12*Math.atan(chassisWheelbase(spec)*curv)/limit+.14*(speed*curv-yaw),-1,1);
    maxV=clamp(Math.sqrt(3.4/(k+.0004)),9,16.4);
    if(stop&&z-stop[1]>30)distToStop=Infinity;
   }else if(id==='quarry-clean'){
    const frac=((Math.atan2(x/quarrySx,z)/quarryTAU+1)%1),p0=quarryPoint(frac),p1=quarryPoint(frac+.001),m=hypot(p1.x-p0.x,p1.z-p0.z)*1000;
    const look=clamp(7.5+abs(speed)*.33,8,16),q=quarryPoint(frac+look/m),e=span(Math.atan2(q.x-x,z-q.z)-a),curv=2*sin(e)/max(4,hypot(q.x-x,q.z-z));
    const limit=chassisSteeringAngle(spec,abs(speed),roadGrip()*tuneTyreFactor(),1),k=abs(span(quarryRoadHeading(frac+look*1.4/m)-quarryRoadHeading(frac)))/(look*1.4);
    turn=clamp(1.11*Math.atan(chassisWheelbase(spec)*curv)/limit+.14*(speed*curv-yaw),-1,1);
    maxV=clamp(Math.sqrt(3.8/(k+.0003)),9.3,15.25);
    if(mission.index<5||frac<.8)distToStop=Infinity;
   }
   let target=Math.min(maxV,Math.sqrt((id==='ice-control'?3.0:6.2)*Math.max(0,distToStop-1.12)));
   let obstacle=false;
   if(level===0||level===9||level===12){
    for(const o of currentStreetTraffic())if(o.p.visible){
     const q=o.p.position,gap=z-q.z;if(gap<=0||gap>48||abs(q.x-x)>2.65)continue;
     const safe=Math.max(0,gap-(o.l||2.2)-4.5),desired=Math.sqrt(5.5*safe);
     if(desired<target){target=desired;obstacle=true;}
    }
   }
   const motion=speed*direction,hold=stop&&mission.def.points[mission.index]===stop&&distToStop<2.8&&abs(speed)<.75;
   const throttle=hold?0:motion<target-.15?direction:motion>target+.45?-direction:0;
   return {throttle,brake:!hold&&throttle*speed<-.1,hand:hold||obstacle&&target<.32&&abs(speed)<.32,turn};
  };
  try{
   const timeStep=1/60;for(;n<def.limit/timeStep+2&&mission;n++){
    let px=x,pz=z;step(timeStep);peak=max(peak,v*3.6);minimum=min(minimum,v*3.6);
    largest=max(largest,hypot(x-px,z-pz));highestDamage=max(highestDamage,damage);lastGate=max(lastGate,mission?.index||0);if(off)offTicks++;
   }
  }finally{driveCommands=orig;}
  return {result:missionResult,record:missionRecords[id],peak,minimum,largest,highestDamage,lastGate,offTicks,seconds:n/60,final:[x,z,v],goals:[def.gold,def.silver,def.bronze],gates:def.points.length};
 })()`);
 assert.ok(result.result?.success&&result.result.ranked&&result.result.medal>0,JSON.stringify(result));
 assert.ok(result.record?.splits.length===result.gates&&result.largest<1&&result.highestDamage<2,JSON.stringify(result));
 if(id==='air-reverse')assert.ok(result.minimum<-5,JSON.stringify(result));
 return result;
});
check('checkpoints enforce reverse and speed windows; stop needs sustained ground contact',()=>{
 const r=read(`(()=>{
  missionStart('highway-steady');mission.index=1;[x,z]=mission.def.points[1];v=30;missionTick(.2,x,z);const over=mission.index===1;
  v=11;missionTick(.2,x,z);const under=mission.index===1;v=20;missionTick(.2,x,z);const within=mission.index===2;
  missionStart('air-reverse');mission.index=2;[x,z]=mission.def.points[2];v=1.3;missionTick(.2,x,z);const forward=mission.index===2;
  v=-1.3;missionTick(.2,x,z);const reverse=mission.index===3;[x,z]=mission.def.points[3];v=0;air=1;missionTick(.9,x,z);
  const airborne=mission.index===3;air=0;missionTick(.4,x,z);const short=!!mission;missionTick(.43,x,z);const finished=missionResult.success;
  return {over,under,within,forward,reverse,airborne,short,finished};
 })()`);
 assert.ok(Object.values(r).every(Boolean));return r;
});
check('split deltas compare to saved record; settings and slow motion prevent new records',()=>{
 const r=read(`(()=>{
  missionStart('ice-control');let best=mission.best;[x,z]=mission.def.points[0];missionTick(.2,x,z);missionHUD();
  const delta=mission.delta<0&&!$('missionRecordDelta').hidden;
  serviceSet(true);const serviceUnranked=!mission.ranked;serviceSet(false);
  missionFinish(true,'Тест');const same=missionRecords['ice-control']===best;
  slow=true;missionStart('ice-control');const slowUnranked=!mission.ranked;slow=false;missionClear();
  return {delta,serviceUnranked,same,slowUnranked};
 })()`);
 assert.ok(Object.values(r).every(Boolean));return r;
});
console.log('CAREER EXPANSION QA',JSON.stringify({groups,failures,method:'bundled physics, actual scene geometry, mocked DOM/renderer at 390x844; not hardware mobile'}));
process.exitCode=failures?1:0;
