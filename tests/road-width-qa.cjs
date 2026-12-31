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
test('Measured cross section, curved paint/ground and approaching articulated-sized traffic',`
 level=15;model=21;density=1;urban=race=false;configure();garage(false);
 let minW=Infinity,maxW=0,maxEdgeError=0,tested=0,groundChecks=0,trafficPairs=0,trafficOverlaps=0,maxLaneError=0,minBodyClear=Infinity,up=new T.Raycaster();
 const below=(slot,p,z)=>{up.set(new V(p,1.2,z),new V(0,-1,0));const hit=up.intersectObjects([slot.road,slot.ground],false);return hit.length?hit[0].point.y:-999;};
 for(const base of [0,8192,-24576,1000000,-1000000]){
  endlessOrigin=base;z=0;x=endlessStripX(base,1.75);endlessUpdate(x,z,null);endlessRoot.updateMatrixWorld(true);
  for(const slot of endlessSlots){
   const pos=slot.road.geometry.attributes.position;
   for(let row=0;row<32;row++){
    const k=row*4,l0=pos.getX(k),r0=pos.getX(k+1),l1=pos.getX(k+2),r1=pos.getX(k+3),
      rise=((l1+r1)-(l0+r0))/2/8,n=Math.hypot(1,rise),width=(r0-l0+r1-l1)/2/n,
      local=slot.root.position.z+row*8+4,at=endlessOrigin+local;
    minW=Math.min(minW,width);maxW=Math.max(maxW,width);tested++;
    maxEdgeError=Math.max(maxEdgeError,Math.abs(endlessCrossTrack((l0+l1)*.5,local)+4),Math.abs(endlessCrossTrack((r0+r1)*.5,local)-4));
    if((row%8)===3){
     for(const d of [-5.40,-4.80,-3.97,-3.4,-1.75,1.75,3.40,3.97,4.80,5.40]){
      const px=endlessStripX(at,d),expected=Math.abs(d)<4?.012:Math.abs(d)<5.25?.006:0;
      if(Math.abs(below(slot,px,local)-expected)>1e-5||Math.abs(endlessGround(px,local)-expected)>1e-5)throw Error('Tire/ray mismatch: '+[at,d]);
      groundChecks++;
     }
    }
    const left={dir:1},right={dir:-1},rot=Math.atan(endlessTrafficSlope(local)),cs=Math.cos(rot),sn=Math.sin(rot),half=1.27,len=8,
       A={x:endlessTrafficLane(left,local),z:local,w:half,l:len,rot:rot+Math.PI},B={x:endlessTrafficLane(right,local),z:local,w:half,l:len,rot};
    // Coincident longitudinal position, opposite travel: a 2.54 m by 16 m truck in each lane.
    if(ukContact(A,B))trafficOverlaps++;trafficPairs++;
    for(const [v,side] of [[A,-1],[B,1]]){
     maxLaneError=Math.max(maxLaneError,Math.abs(endlessCrossTrack(v.x,local)-side*1.75));
     for(const w of [-half,half])for(const l of [-len,len]){
      const cross=endlessCrossTrack(v.x+w*cs+l*sn,local+l*cs-w*sn)*side;
      minBodyClear=Math.min(minBodyClear,cross,3.5-cross);
     }
    }
   }
  }
 }
 return {minW,maxW,maxEdgeError,tested,groundChecks,trafficPairs,trafficOverlaps,maxLaneError,minBodyClear};
`,r=>r.tested===1440&&r.groundChecks===1800&&r.minW>7.99&&r.maxW<8.01&&r.maxEdgeError<.00002&&r.trafficOverlaps===0&&r.maxLaneError<1e-8&&r.minBodyClear>.1);
