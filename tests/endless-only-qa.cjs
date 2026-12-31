#!/usr/bin/env node
// Production game and Three.js, mocked browser presentation. Verify every public map entry.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=path.resolve(process.argv[2]||path.join(__dirname,'..','index.html')),harness=fs.readFileSync(path.join(__dirname,'pass-drive-qa.cjs'),'utf8');
const anchor="const canvas=run('R.domElement');",at=harness.indexOf(anchor);assert.ok(at>0&&at===harness.lastIndexOf(anchor));
const env=Object.create(process);env.argv=[process.execPath,__filename,source];
const run=new Function('require','__dirname','process',harness.slice(0,at)+'\nreturn run;')(require,__dirname,env);
const read=js=>JSON.parse(run('JSON.stringify((()=>{'+js+'})())'));
function test(name,js,ok){const r=read(js);console.log(name,JSON.stringify(r));assert.ok(ok(r),name);}
test('one public map: cold boot, garage tab, reject legacy IDs, 24 vehicle entries',`
 const initial=level;const rejects=[];for(let i=-1;i<17;i++)if(i!==15)rejects.push(selectPublicTrack(i)===false&&initial===level);
 const ids=Array.from(publicTrackIds),buttons=$('maps').children,cars=$('choices').children;
 $('mapsTab').click();const selected=buttons.length===1&&buttons[0].classList.contains('sel');buttons[0].click();
 const failed=[];for(let i=0;i<cars.length;i++){$('carsTab').click();cars[i].click();if(level!==15||model!==i||$('city').textContent!=='БЕСКОНЕЧНАЯ ТРАССА'||endlessRoot.parent!==S||!endlessRoot.visible)failed.push(i);}
 $('go').click();reset();return {initial,ids,selected,rejects:rejects.every(Boolean),legacyMissions:missionStart('air-slalom')||missionStart('pass-tour'),carCount:cars.length,failed,loaded:!menu&&level===15,strip:endlessCrossTrack(x,z)};
`,r=>r.initial===15&&r.ids.join()==='15'&&r.selected&&r.rejects&&r.legacyMissions===false&&r.carCount===24&&r.failed.length===0&&r.loaded&&Math.abs(r.strip-1.75)<.01);
test('career, retry, reset, finite mission placement and history isolation',`
 let ok=[],clean=true,shift=0;const template=JSON.stringify(missionDefs);
 for(const d of missionDefs){
  let good=missionStart(d.id)&&level===15&&d.map===level&&!menu&&missionMarker.root.visible&&mission.def.points.every(p=>Math.abs(endlessCrossTrack(p[0],p[1])-1.75)<1e-6);
  let first=mission.def.points[0][1];z=4100;shift=endlessRebase();good=good&&shift===4096&&mission.def.points[0][1]===first-shift&&Math.abs(missionMarker.root.position.z-first+shift)<.01;
  missionFinish(false,'Тест');$('missionRetry').click();good=good&&mission?.def.id===d.id&&mission.def.points[0][1]===first&&endlessOrigin===0;
  reset();good=good&&!mission&&!missionResult&&level===15;ok.push(good);
 }
 clean=JSON.stringify(missionDefs)===template&&missionStorageKey!=='razlom-career-v1';
 return {count:ok.length,pass:ok.filter(Boolean).length,clean,shift};
`,r=>r.count===3&&r.pass===3&&r.clean&&r.shift===4096);
test('free drive, reset, replay and garage return remain on the endless road',`
 model=21;density=0;configure();garage(false);const start=x;keys.KeyW=1;
 for(let i=0;i<30;i++){step(1/60);simClock+=1/60;draw();capture(true);}clearInput();
 const odometer=trip;replayButton.onclick();const opened=!!replay;if(replay)replaySeek(replay.start,true);stopReplay(true);const same=trip===odometer;
 garage(true);$('mapsTab').click();const count=$('maps').children.length;$('go').click();reset();return {time:simClock,odometer,opened,same,count,level,defaultTraffic:trafficCap(15,1)};
`,r=>r.odometer>0&&r.opened&&r.same&&r.count===1&&r.level===15&&r.defaultTraffic===4);
console.log('PASS endless-only published game entry points');
