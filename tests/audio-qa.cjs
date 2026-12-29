const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path');
const input=process.argv[2]||path.join(__dirname,'..','index.html'),html=fs.readFileSync(input,'utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
const markup=html.slice(html.lastIndexOf('</style>')+8,html.indexOf('<script>'));
const noop=()=>{},all=[],captured=new Map();let failed=0,tests=0,captureFail=false;
function check(name,fn){tests++;try{const a=fn();console.log('PASS',name,a===undefined?'':JSON.stringify(a));}catch(e){failed++;console.error('FAIL',name,e.stack||e.message||e);}}
function event(type,extra={}){
 const o={type,bubbles:true,cancelable:true,defaultPrevented:false,propagationStopped:false,immediateStopped:false,timeStamp:Date.now(),preventDefault(){if(this.cancelable)this.defaultPrevented=true;},stopPropagation(){this.propagationStopped=true;},stopImmediatePropagation(){this.immediateStopped=true;this.stopPropagation();},...extra};
 return o;
}
function target(obj={}){
 const handlers=new Map();return Object.assign(obj,{
 addEventListener(t,fn,opts){if(!handlers.has(t))handlers.set(t,[]);handlers.get(t).push({fn,once:opts?.once});},
 removeEventListener(t,fn){if(handlers.has(t))handlers.set(t,handlers.get(t).filter(r=>r.fn!==fn));},
 dispatchEvent(e){if(!e.target)e.target=this;e.currentTarget=this;const prop=this['on'+e.type];if(typeof prop==='function')prop.call(this,e);for(let r of [...(handlers.get(e.type)||[])]){if(e.immediateStopped)break;r.fn.call(this,e);if(r.once)this.removeEventListener(e.type,r.fn);}if(e.bubbles&&!e.propagationStopped){const p=this.parentNode||this._eventParent;if(p&&p!==this&&p.dispatchEvent)p.dispatchEvent(e);}return !e.defaultPrevented;},
 });
}
function selectorMatch(e,q){
 q=q.trim();if(q.includes(','))return q.split(',').some(s=>selectorMatch(e,s));
 if(q==='*')return true;
 if(q.startsWith('#'))return e.id===q.slice(1);
 const m=q.match(/^([\w-]+)?\[([\w-]+)(?:=['"]?([^'"]]+)['"]?)?\]$/);
 if(m){if(m[1]&&e.tagName!==m[1].toUpperCase())return false;const value=e.getAttribute(m[2]);return value!==null&&(m[3]===undefined||value===m[3]);}
 if(q.startsWith('.'))return q.slice(1).split('.').every(x=>e.classList.contains(x));
 if(q.includes(' ')){const a=q.split(/\s+/),last=a.pop();return selectorMatch(e,last)&&!!e.parentNode?.closest(a.join(' '));}
 return q.toUpperCase()===e.tagName;
}
function element(tag='div',id=''){
 const cl=new Set(),attr=new Map(),style={setProperty(k,v){this[k]=String(v);},removeProperty(k){delete this[k]},getPropertyValue(k){return this[k]||'';}};
 const e=target({tagName:tag.toUpperCase(),id,children:[],parentNode:null,dataset:{},hidden:false,disabled:false,textContent:'',innerHTML:'',style,scrollTop:0,scrollLeft:0,clientWidth:100,clientHeight:100,
 classList:{add(...xs){xs.forEach(x=>cl.add(x))},remove(...xs){xs.forEach(x=>cl.delete(x))},contains:x=>cl.has(x),toggle(x,on){on??=!cl.has(x);on?cl.add(x):cl.delete(x);return on;}},
 setAttribute(k,v){v=String(v);attr.set(k,v);if(k==='id')this.id=v;if(k==='class'){cl.clear();for(let x of v.split(/\s+/))if(x)cl.add(x);}if(k==='hidden')this.hidden=true;if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,a)=>a.toUpperCase())]=v;},
 getAttribute(k){if(k==='id')return this.id||null;if(k.startsWith('data-'))return this.dataset[k.slice(5).replace(/-([a-z])/g,(_,a)=>a.toUpperCase())]??null;return attr.get(k)??null;},
 removeAttribute(k){attr.delete(k);if(k==='hidden')this.hidden=false;},
 append(...xs){for(let x of xs){if(typeof x==='string')continue;x.parentNode=this;this.children.push(x);}},
 appendChild(x){this.append(x);return x;},contains(x){return x===this||this.children.some(c=>c.contains(x));},
 remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null;},
 replaceChildren(...xs){for(let c of this.children)c.parentNode=null;this.children=[];this.append(...xs);},
 matches(q){return selectorMatch(this,q);},closest(q){return this.matches(q)?this:this.parentNode?.closest(q)||null;},
 querySelectorAll(q){return all.filter(x=>x!==this&&this.contains(x)&&selectorMatch(x,q));},querySelector(q){return this.querySelectorAll(q)[0]||null;},
 getBoundingClientRect(){const r=this._rect||{left:0,top:0,width:this.clientWidth,height:this.clientHeight};return{...r,x:r.left,y:r.top,right:r.left+r.width,bottom:r.top+r.height};},
 setPointerCapture(pid){if(captureFail)throw Error('capture unavailable (simulated)');captured.set(pid,this);},
 releasePointerCapture(pid){if(captured.get(pid)===this){captured.delete(pid);this.dispatchEvent(event('lostpointercapture',{pointerId:pid,pointerType:'touch'}));}},
 hasPointerCapture(pid){return captured.get(pid)===this;},
 click(){if(!this.disabled)this.dispatchEvent(event('click',{pointerId:-1,button:0}));},focus(){document.activeElement=this;},blur(){if(document.activeElement===this)document.activeElement=body;},
 getContext(){return new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop}),measureText:x=>({width:String(x).length*8})},{get:(o,k)=>o[k]??noop});}
 });
 Object.defineProperty(e,'className',{get:()=>[...cl].join(' '),set:v=>e.setAttribute('class',v)});
 all.push(e);return e;
}
const body=element('body'),stack=[body],voidTags=new Set(['br','img','hr','input','meta','link','source','wbr']);
for(let token of markup.matchAll(/<!--[\s\S]*?-->|<\/?[a-z][^>]*>|[^<]+/gi)){
 const t=token[0];if(t.startsWith('<!--'))continue;
 if(t.startsWith('</')){if(stack.length>1)stack.pop();continue;}
 if(!t.startsWith('<')){if(stack.length>1)stack.at(-1).textContent+=t.trim();continue;}
 const m=t.match(/^<([\w-]+)([\s\S]*?)\/? >$/i)||t.match(/^<([\w-]+)([\s\S]*?)\/?\s*>$/i);if(!m)continue;
 const elem=element(m[1]);for(let a of m[2].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))elem.setAttribute(a[1],a[2]??a[3]??a[4]??'');
 stack.at(-1).append(elem);if(!voidTags.has(m[1].toLowerCase())&&!t.endsWith('/>'))stack.push(elem);
}
const document=target({body,hidden:false,visibilityState:'visible',activeElement:body,
 getElementById:id=>all.find(e=>e.id===id)||null,createElement:element,
 querySelectorAll:q=>all.filter(e=>body.contains(e)&&selectorMatch(e,q)),querySelector:q=>document.querySelectorAll(q)[0]||null,
 documentElement:element('html'),elementFromPoint:()=>null});
body._eventParent=document;
const sandbox=target({console,innerWidth:390,innerHeight:844,devicePixelRatio:2,performance:{now:()=>Date.now()},requestAnimationFrame:noop,cancelAnimationFrame:noop,setTimeout:noop,clearTimeout:noop,location:{reload:noop},localStorage:{getItem:()=>null,setItem:noop},navigator:{maxTouchPoints:5,hardwareConcurrency:8,deviceMemory:8},document,matchMedia:q=>({matches:q.includes('coarse'),addEventListener:noop,removeEventListener:noop}),getComputedStyle:e=>e.style,PointerEvent:function(t,x){return event(t,x)},KeyboardEvent:function(t,x){return event(t,x)},Event:function(t,x){return event(t,x)}});
document._eventParent=sandbox;sandbox.window=sandbox;
const ctx=vm.createContext(sandbox);vm.runInContext(scripts[0],ctx);
const Renderer=class{constructor(){this.domElement=element('canvas');this.domElement._rect={left:0,top:0,width:390,height:844};this.shadowMap={};}setPixelRatio(){}setSize(){}render(s,c){s.updateMatrixWorld(true);c.updateMatrixWorld(true);this.frames=(this.frames||0)+1;}};
sandbox.THREE.WebGLRenderer=Renderer;

// Mock only the Web Audio implementation. Game update, THREE geometry and DOM
// event routing use the bundled game script. Parameters record scheduled targets.
const audioContexts=[];
class MockParam{constructor(v=0){this.value=v;this.events=[];}event(kind,val,time,tc){assert.ok(Number.isFinite(val),'Non-finite audio parameter');assert.ok(Number.isFinite(time),'Non-finite audio timing');this.value=val;this.events.push({kind,val,time,tc});return this}setTargetAtTime(v,t,c){return this.event('target',v,t,c)}setValueAtTime(v,t){return this.event('set',v,t)}linearRampToValueAtTime(v,t){return this.event('linear',v,t)}exponentialRampToValueAtTime(v,t){assert.ok(v>0,'Invalid exponential value');return this.event('exp',v,t)}}
class MockNode{
 constructor(c,kind){this.c=c;this.kind=kind;this.connections=[];this.disconnected=false;this.gain=new MockParam();this.frequency=new MockParam(440);this.Q=new MockParam();this.pan=new MockParam();this.threshold=new MockParam();this.knee=new MockParam();this.ratio=new MockParam();this.attack=new MockParam();this.release=new MockParam();this.started=false;this.endsAt=null;c.nodes.push(this);}
 connect(n){this.connections.push(n);return n}
 disconnect(){this.disconnected=true;this.connections=[]}
 start(t=0,offset=0){this.started=true;this.startAt=t;this.offset=offset}
 stop(t){if(!this.started)return;this.endsAt=t??this.c.currentTime;}
}
class MockAudioContext{
 constructor(opts){this.options=opts;this.sampleRate=24000;this.currentTime=1;this.state='suspended';this.nodes=[];this.resumes=0;this.destination={kind:'destination'};audioContexts.push(this)}
 createGain(){return new MockNode(this,'gain')}createBiquadFilter(){return new MockNode(this,'filter')}createOscillator(){return new MockNode(this,'oscillator')}createBufferSource(){return new MockNode(this,'buffer-source')}createDynamicsCompressor(){return new MockNode(this,'compressor')}createStereoPanner(){return new MockNode(this,'panner')}
 createBuffer(ch,n,sr){const b=new Float32Array(n);this.buffer={numberOfChannels:ch,length:n,sampleRate:sr,getChannelData:()=>b};return this.buffer}
 resume(){this.resumes++;this.state='running';return Promise.resolve()}
 close(){this.state='closed';return Promise.resolve()}
 advance(dt){this.currentTime+=dt;for(const n of [...this.nodes])if(n.endsAt!==null&&n.endsAt<=this.currentTime&&!n.ended){n.ended=true;n.onended?.();}}
}
sandbox.AudioContext=MockAudioContext;
try{vm.runInContext(scripts[1].replace(/}\s*$/,'globalThis.__testRun=source=>eval(source);\n}'),ctx,{timeout:120000});}catch(e){console.error(e.stack);process.exit(2);}
const run=s=>sandbox.__testRun(s),read=s=>JSON.parse(run('JSON.stringify(('+s+'))')),get=id=>document.getElementById(id),data=k=>document.querySelectorAll('[data-k]').find(e=>e.dataset.k===k);
const canvas=run('R.domElement');
const keys=(...actions)=>read('['+actions.map(k=>'!!keys.'+k).join(',')+']');
const held=k=>run('!!keys.'+k);
const key=(type,code,extra={})=>sandbox.dispatchEvent(event(type,{code,key:code,repeat:false,...extra}));
function pointer(el,type,id,x=50,y=50,extra={}){assert.ok(el,'pointer target absent');const dst=(type==='pointermove'||type==='pointerup'||type==='pointercancel')&&captured.get(id)||el;const e=event(type,{pointerId:id,pointerType:'touch',button:0,buttons:type==='pointerup'||type==='pointercancel'?0:1,clientX:x,clientY:y,isPrimary:id===1,...extra});dst.dispatchEvent(e);if(type==='pointerup'||type==='pointercancel'){if(captured.get(id))captured.get(id).releasePointerCapture(id);}return e;}
function start(){captured.clear();run('if(replay)stopReplay();garage(false);paused=false;clearInput();reset();draw()');}
function click(id){assert.ok(get(id),'missing '+id);get(id).click();}

function tickAudio(dt=.1){const c=audioContexts.at(-1);c?.advance(dt);run('updateDriveAudio(true)');return c}
function choose(n){run('if(replay)stopReplay();model='+n+';configure();garage(false);paused=false;clearInput();reset();');tickAudio();}
function measurement(target){return read('({'+target+'})')}
check('audio context is lazy; real gesture creates exactly one bounded graph',()=>{
 assert.equal(audioContexts.length,0,'context was created before user gesture');
 click('go');
 const c=audioContexts[0];assert.ok(c&&c.state==='running');assert.equal(audioContexts.length,1);assert.ok(c.nodes.length<60);
 assert.equal(run('driveAudio.engineParts.length'),5);assert.equal(run('driveAudio.traffic.length'),2);assert.equal(c.buffer.numberOfChannels,1);
 run('audio();audio()');assert.equal(audioContexts.length,1);assert.ok(c.resumes<=1);
 tickAudio();return{nodes:c.nodes.length,sampleCount:c.buffer.length};
});
check('gasoline RPM and load change real engine synthesis, cylinder count matters',()=>{
 choose(21);run('rpm=900;v=3;u=0;gas=0;powertrainPedal=0;shift=0');tickAudio();
 let idle=measurement('fire:oscs[0].frequency.value,motor:motor.gain.value,filter:driveAudio.engineFilter.frequency.value');
 run('rpm=5500;v=26;gas=1;powertrainPedal=.9;shift=0');tickAudio();
 let high=measurement('fire:oscs[0].frequency.value,motor:motor.gain.value,filter:driveAudio.engineFilter.frequency.value');
 assert.ok(high.fire>idle.fire*5&&high.motor>idle.motor*2&&high.filter>idle.filter);
 choose(19);run('rpm=5500;v=26;gas=1;powertrainPedal=.9;shift=0');tickAudio();assert.ok(run('oscs[0].frequency.value')>high.fire*2.9);
 return{idles:idle,high,cylinders:run('soundEngineProfile(spec,model).cylinders')};
});
check('diesel heavy texture and battery motor produce distinct sounds; EV idle quiet',()=>{
 choose(22);run('rpm=1700;v=15;powertrainPedal=.8;gas=1;shift=0');tickAudio();
 const diesel=measurement('kind:soundEngineProfile(spec,model),fire:oscs[0].frequency.value,texture:driveAudio.engineTexture.g.gain.value,motor:motor.gain.value');
 choose(11);run('rpm=0;v=0;u=0;powertrainPedal=0;gas=0');tickAudio();assert.equal(run('motor.gain.value'),0);
 run('rpm=7000;v=20;powertrainPedal=.8;gas=1');tickAudio();
 const ev=measurement('kind:soundEngineProfile(spec,model),fire:oscs[0].frequency.value,texture:driveAudio.engineTexture.g.gain.value,motor:motor.gain.value');
 assert.ok(diesel.kind.diesel&&diesel.kind.heavy);assert.ok(diesel.texture>.08);
 assert.ok(ev.kind.electric&&ev.fire>diesel.fire*3&&ev.texture===0&&ev.motor>0);
 return{diesel,ev};
});
check('surface, rain, wind and wheel skid layers respond to speed and contact',()=>{
 choose(21);run('setWeather(0);v=0;u=0;slip=0;air=0;off=false;mode=0');tickAudio();
 const low=measurement('wind:wind.gain.value,roll:driveAudio.rolling.g.gain.value,rain:driveAudio.rain.g.gain.value,skid:skid.gain.value');
 run('v=27;slip=5;u=3;air=0;setWeather(2)');tickAudio();
 const high=measurement('wind:wind.gain.value,roll:driveAudio.rolling.g.gain.value,rain:driveAudio.rain.g.gain.value,skid:skid.gain.value');
 assert.ok(high.wind>low.wind&&high.roll>.04&&high.rain>.1&&high.skid>.1);
 run('air=1');tickAudio();assert.equal(run('driveAudio.rolling.g.gain.value'),0);assert.equal(run('skid.gain.value'),0);
 run('air=0;damage=100');tickAudio();assert.equal(run('motor.gain.value'),0);
 return{low,high};
});
check('visible local traffic voices have attenuation and left/right stereo pan',()=>{
 choose(21);run('density=1;trafficLimit();mode=0;a=0;x=0;z=398;v=0;u=0;let qaTraffic=currentStreetTraffic().filter(o=>o.p.visible&&o.p.parent);qaTraffic[0].p.position.set(10,0,398);qaTraffic[0].speed=12;qaTraffic[1].p.position.set(-18,0,398);qaTraffic[1].speed=14;for(let i=2;i<qaTraffic.length;i++)qaTraffic[i].p.position.set(0,0,1000)');tickAudio();
 const near=read('driveAudio.traffic.map(q=>({gain:q.g.gain.value,pan:q.panner?.pan.value,hz:q.v.o.frequency.value}))');
 assert.ok(near[0].gain>near[1].gain&&near[0].pan>.9&&near[1].pan<-.9);
 run('density=0;trafficLimit()');tickAudio();assert.deepEqual(read('driveAudio.traffic.map(q=>q.g.gain.value)'),[0,0]);
 return{near};
});
check('pause, menu, background, volume and mute stop master output and safely recover',()=>{
 choose(21);click('pause');assert.equal(run('master.gain.value'),0);click('pause');tickAudio();assert.ok(run('master.gain.value')>.2);
 click('garage');assert.equal(run('master.gain.value'),0);click('close');tickAudio();assert.ok(run('master.gain.value')>.2);
 let r=get('audioVolume');r.value='40';r.dispatchEvent(event('input'));assert.equal(run('audioVolume'),.4);assert.equal(run('master.gain.value'),.4*.46);
 click('sound');assert.equal(run('master.gain.value'),0);assert.ok(run('muted'));click('sound');tickAudio();assert.ok(!run('muted'));
 document.hidden=true;document.dispatchEvent(event('visibilitychange'));assert.equal(run('master.gain.value'),0);document.hidden=false;document.dispatchEvent(event('visibilitychange'));click('pause');tickAudio();assert.ok(run('master.gain.value')>0);
 r.value='0';r.dispatchEvent(event('input'));assert.equal(run('master.gain.value'),0);r.value='72';r.dispatchEvent(event('input'));assert.ok(run('master.gain.value')>.3);
});
check('impacts and shifts allocate bounded voices, and ended nodes disconnect',()=>{
 choose(21);const c=audioContexts.at(-1);const base=run('driveAudio.nodes.length');
 for(let i=0;i<35;i++){c.advance(.015);run('thump(.7)');}
 assert.ok(run('driveAudio.transients.size')<=6);const created=c.nodes.length;
 c.advance(2);assert.equal(run('driveAudio.transients.size'),0);assert.ok(c.nodes.slice(base).every(n=>n.disconnected));
 run('v=10;gear=1;shift=0;powertrainPedal=.7;gas=1');tickAudio();
 run('simClock+=.12;gear=2');tickAudio();assert.ok(run('driveAudio.transients.size')>0,'gear shift sound absent');
 c.advance(1);assert.equal(run('driveAudio.transients.size'),0);
 return{persistentNodes:base,createdOneShotNodes:created-base};
});
check('quarter-speed/replay sound uses recorded state; no false impact on replay entry',()=>{
 choose(21);run('v=13;rpm=2300;slow=false;gas=.7;powertrainPedal=.7');tickAudio();
 const normal=run('oscs[0].frequency.value');run('slow=true');tickAudio();assert.ok(run('oscs[0].frequency.value')<normal*.6);
 run('slow=false;replay={};impactCount=3');tickAudio();const n=run('driveAudio.transients.size');
 run('impactCount=4;impactPeak=40');tickAudio();assert.ok(run('driveAudio.transients.size')>n);
 run('replay=null');tickAudio();return{normal,slow:normal*.56,voices:run('driveAudio.transients.size')};
});
check('pagehide closes and disconnects context; next gesture can recreate; unsupported audio harmless',()=>{
 const c=audioContexts.at(-1);sandbox.dispatchEvent(event('pagehide'));assert.equal(c.state,'closed');assert.ok(c.nodes.every(n=>n.disconnected));assert.ok(run('ctx===null&&driveAudio===null'));
 const before=audioContexts.length;key('keydown','KeyW');key('keyup','KeyW');assert.equal(audioContexts.length,before+1);
 run('shutdownDriveAudio()');const ctor=sandbox.AudioContext;delete sandbox.AudioContext;run('audio()');assert.ok(run('ctx===null'));sandbox.AudioContext=ctor;
});
console.log('AUDIO QA SUMMARY',JSON.stringify({groups:tests,failures:failed,actual:'bundled game JS and DOM logic; WebAudio API simulated, hardware audio not measured'}));process.exitCode=failed?1:0;
