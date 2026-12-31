#!/usr/bin/env node
// Actual inline game, Three.js and simulation; test DOM/audio/GPU presentation mocked.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const input=path.resolve(process.argv[2]||path.join(__dirname,'..','index.html'));
const harness=fs.readFileSync(path.join(__dirname,'pass-drive-qa.cjs'),'utf8'),anchor="const canvas=run('R.domElement');",at=harness.indexOf(anchor);
assert.ok(at>0&&at===harness.lastIndexOf(anchor),'pass-drive bootstrap changed');
const env=Object.create(process);env.argv=[process.execPath,__filename,input];
const run=new Function('require','__dirname','process',harness.slice(0,at)+'\nreturn run;')(require,__dirname,env);
const read=s=>JSON.parse(run('JSON.stringify((()=>{'+s+'})())'));
function test(name,src,fn){const result=read(src);console.log(name,JSON.stringify(result));assert.ok(fn(result),name);}
test('Map 15 uses detailed four-car traffic, both directions move, M06 restored',`
 level=15;model=21;density=1;urban=race=false;configure();garage(false);
 const live=highwayTraffic.filter(o=>o.p.visible),start=live.map(o=>o.p.position.z),parents=live.every(o=>o.p.parent===endlessRoot);
 for(let i=0;i<600;i++)endlessTrafficTick(1/60);
 const dist=live.map((o,i)=>o.p.position.z-start[i]),gap=live.every(o=>Number.isFinite(o.p.position.x)&&Number.isFinite(o.p.position.z));
 level=9;configure();garage(false);const original=highwayTraffic.filter(o=>o.p.visible);
 return {count:live.length,parents,dist,gap,original:original.length,restored:original.every(o=>o.p.parent===highway),z};
`,r=>r.count===4&&r.parents&&r.dist.some(v=>v>20)&&r.dist.some(v=>v< -20)&&r.gap&&r.original===4&&r.restored&&r.z===180);
test('Replay crosses a real origin shift without resetting live road, car or distance',`
 level=15;model=21;density=0;urban=race=false;configure();garage(false);
 z=-4095.8;x=endlessStripX(z,endlessLaneWidth*.5);y=endlessGround(x,z);a=follow=-Math.atan2(endlessCenter(z+1)-endlessCenter(z-1),2);
 v=12;u=yaw=0;car.position.set(x,y+.01,z);car.rotation.set(0,-a,0);resetTrailer();endlessUpdate(x,z,null);draw();capture(true);
 const startAbs=endlessOrigin+z;
 for(let i=0;i<18;i++){step(1/60);simClock+=1/60;draw();capture(true);}
 const endAbs=endlessOrigin+z,origin=endlessOrigin,odo=trip,before=[x,y,z,a,v,u,damage],historyBefore=history.length;
 const oldAbs=history[0].state[2]+endlessOrigin;
 replayButton.onclick();const opened=!!replay;replaySeek(replay.start,true);const viewed=endlessOrigin+z;
 replaySeek(replay.end.time,true);const viewedEnd=endlessOrigin+z;stopReplay(true);
 const after=[x,y,z,a,v,u,damage],err=Math.max(...before.map((n,i)=>Math.abs(n-after[i])));
 return {startAbs,endAbs,origin,odo,historyBefore,oldAbs,viewed,viewedEnd,err,afterAbs:endlessOrigin+z,afterOdo:trip,opened,live:replay===null};
`,r=>r.opened&&r.live&&r.origin===-4096&&r.historyBefore>2&&Math.abs(r.oldAbs-r.startAbs)<.00001&&Math.abs(r.viewed-r.startAbs)<.00001&&Math.abs(r.viewedEnd-r.endAbs)<.00001&&Math.abs(r.afterAbs-r.endAbs)<.00001&&r.err<.00001&&r.afterOdo===r.odo);
test('Bounded chunk pool across huge forward/reverse shifts',`
 level=15;model=21;density=0;urban=race=false;configure();garage(false);
 const samples=[];for(const q of [0,-3040,-4095,-8200,24000,-1000000,1000000,0]){
  endlessOrigin=0;z=q;x=endlessStripX(q,endlessLaneWidth*.5);endlessRebase();endlessUpdate(x,z,null);
  const s=endlessWorldStats();samples.push({q,origin:endlessOrigin,z,ids:s.ids,count:s.chunks,groups:s.groups,instances:s.instances,mid:Math.floor(q/256)});
 }return samples;
`,r=>r.every(v=>v.count===9&&v.groups===10&&v.ids[4]===v.mid&&Math.abs(v.origin+v.z-v.q)<.00001&&v.instances<8000));
console.log('PASS endless-route integration');
