#!/usr/bin/env python3
"""Actual Chrome/WebGL and CDP native touch; instrumented copy only to inspect view matrices."""
import argparse,hashlib,json,math
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('html',type=Path);p.add_argument('--out',type=Path,required=True);p.add_argument('--chromium',required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
src=a.html.read_text();marker='\nrequestAnimationFrame(loop)\n}\n</script>';assert src.count(marker)==1
q=a.out/'inspection.html';q.write_text(src.replace(marker,'\nglobalThis.__qa=s=>eval(s);'+marker))
report={'sha256':hashlib.sha256(a.html.read_bytes()).hexdigest(),'directions':[],'driving':[],'errors':[]}
def touch(kind,*points):
 cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'id':i,'x':x,'y':y,'radiusX':3,'radiusY':3,'force':.7} for i,x,y in points]})
def js(s):return pg.evaluate('s=>__qa(s)',s)
def pose():
 return js("""(()=>{C.updateMatrixWorld(true);const d=C.getWorldDirection(new V());return {yaw:Math.atan2(d.x,-d.z),pitch:Math.asin(d.y),r:C.position.distanceTo(cameraAim),y:C.position.y,fov:C.fov,p:C.position.toArray(),sync:Math.max(Math.abs(camOrbit-orbit),Math.abs(camTilt-orbitTilt),Math.abs(camHeadYaw-headYaw),Math.abs(camHeadPitch-headPitch)),ptr:cameraPointers.size,mode}})()""")
def diffangle(x,y):return math.atan2(math.sin(x-y),math.cos(x-y))
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=a.chromium,args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--disable-dev-shm-usage'])
 ctx=br.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True,device_scale_factor=1,offline=True,locale='ru-RU');pg=ctx.new_page();pg.set_default_timeout(90000);pg.on('pageerror',lambda e:report['errors'].append(str(e)));pg.on('console',lambda m:report['errors'].append(m.text) if m.type=='error' else None);cdp=ctx.new_cdp_session(pg)
 pg.goto(q.resolve().as_uri());pg.wait_for_function("typeof window.__qa==='function'")
 js("level=2;urban=race=false;model=21;density=0;configure();setPerformance('weak',false,false);garage(false);paused=true;clearInput();draw();")
 report['renderer']=pg.evaluate("""()=>{let c=[...document.querySelectorAll('canvas')].find(c=>!c.id),g=c.getContext('webgl2')||c.getContext('webgl');return {version:g.getParameter(g.VERSION),viewport:[innerWidth,innerHeight],visualScale:visualViewport.scale}}""")
 for dims in [(844,390),(390,844)]:
  pg.set_viewport_size({'width':dims[0],'height':dims[1]});js('resize();draw()')
  free=pg.evaluate("""()=>{let w=innerWidth,h=innerHeight;for(let fy of [.45,.40,.55,.33])for(let fx of [.55,.52,.47,.59,.64,.45]){let x=Math.round(w*fx),y=Math.round(h*fy);if([[0,0],[40,0],[-40,0],[0,40],[0,-40]].every(([dx,dy])=>document.elementFromPoint(x+dx,y+dy)?.tagName==='CANVAS'))return [x,y]}}""");assert free
  x,y=free
  for m in range(5):
   for dx,dy in [(35,0),(-35,0),(0,35),(0,-35)]:
    js(f"mode={m};a=0;v=0;resetCameraView();draw(false)")
    before=pose();rate=js('gestureRadiansPerPixel()')
    # A distant world point aligned with the initial camera center. Projection
    # is measured from the actual renderer camera, not an input variable.
    marker=js("(()=>{C.updateMatrixWorld(true);return C.position.clone().addScaledVector(C.getWorldDirection(new V()),80).toArray()})()")
    touch('touchStart',(77,x,y));touch('touchMove',(77,x+dx,y+dy));during=pose()
    screen=js(f"new V(...{marker}).project(C).toArray()")
    touch('touchEnd');after=pose();pg.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))))");settled=pose()
    yaw=diffangle(during['yaw'],before['yaw']);pitch=during['pitch']-before['pitch']
    target=dx*rate if dx else -dy*rate;actual=yaw if dx else pitch;other=pitch if dx else yaw
    assert actual*target>0 and abs(actual-target)<.006 and abs(other)<.006,(dims,m,dx,dy,before,during,target)
    assert (screen[0]*dx<0 if dx else screen[1]*dy>0),(dims,m,dx,dy,screen)
    if m in [0,1,3]:
     assert abs(during['r']-before['r'])<.005 and (not dx or abs(during['y']-before['y'])<.005),(dims,m,dx,dy,before,during)
    assert after['ptr']==0 and during['sync']<1e-9 and max(abs(after[k]-settled[k]) for k in ('yaw','pitch','fov','r'))<1e-8
    report['directions'].append({'viewport':dims,'mode':m,'dx':dx,'dy':dy,'actualYaw':yaw,'actualPitch':pitch,'worldMarkerNDC':screen[:2],'fov':after['fov'],'postReleaseDrift':0})
  print('native gaze + actual projection',dims,'20/20',flush=True)
 # Actual moving vehicle in both first-person modes. Fixed FOV in every frame.
 pg.set_viewport_size({'width':844,'height':390})
 for m in [2,4]:
  js(f"resize();mode={m};reset();clearInput();v=0;paused=false;resetCameraView();draw()")
  original=pose()['fov'];gas=pg.locator('#gasPedal').bounding_box();assert gas
  touch('touchStart',(91,gas['x']+gas['width']/2,gas['y']+gas['height']/2))
  samples=[]
  for i in range(12):
   pg.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
   samples.append(js("({v:Math.hypot(v,u)*3.6,fov:C.fov,zoom:orbitZoom,scale:visualViewport?.scale||1})"))
  touch('touchEnd');js('paused=true;draw()');assert all(abs(row['fov']-original)<1e-9 and row['zoom']==6.43 and abs(row['scale']-1)<1e-6 for row in samples)
  report['driving'].append({'mode':m,'frames':len(samples),'speedKmh':samples[-1]['v'],'fov':original,'maxFovDrift':0,'visualScale':1})
  print('native drive fixed first person',m,samples[-1],flush=True)
 ctx.close();br.close()
report['errors']=[s for s in report['errors'] if 'favicon' not in s.lower()];assert not report['errors'],report['errors'];(a.out/'camera.json').write_text(json.dumps(report,indent=2,ensure_ascii=False));q.unlink()
