#!/usr/bin/env python3
"""End-to-end smoke on the unmodified release HTML, actual WebGL and actual mobile input.
Usage: python tests/astra-browser-qa.py index.html --out /tmp/razlom-browser
Requires Playwright (Python), Pillow and Chromium (no browser dependency in the game).
Use --chromium /path/to/chromium for an installed binary, --software-gl in a CI without a GPU.
"""
import argparse,io,json,math,os,statistics,tempfile,time
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image,ImageStat

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('html',type=Path);p.add_argument('--chromium');p.add_argument('--out',type=Path,default=Path(tempfile.gettempdir())/'razlom-browser-qa')
 p.add_argument('--software-gl',action='store_true');p.add_argument('--baseline',action='store_true',help='previous version: drive its 14th map without new features')
 a=p.parse_args();a.out.mkdir(exist_ok=True,parents=True); results={}; errors=[]; bad=[]; external=set(); notes=[]
 def record(name,val): results[name]=val;print('PASS',name,json.dumps(val,ensure_ascii=False),flush=True)
 def snapshot(page,name):
    data=page.screenshot(path=str(a.out/(name+'.png')),animations='disabled',timeout=75000)
    im=Image.open(io.BytesIO(data)).convert('RGB');w,h=im.size
    # Mid-screen scene strip excludes top buttons and bottom touch controls, not just UI colors.
    crop=im.crop((int(w*.16),int(h*.34),int(w*.84),int(h*.65)));std=ImageStat.Stat(crop).stddev
    colors=crop.resize((96,64)).getcolors(96*64) or []
    if len(colors)<=40 or sum(std)<=20:
      print('BLANK FRAME diagnostics',json.dumps(page.evaluate("""()=>{const c=[...document.querySelectorAll('canvas')].find(c=>!c.id);const g=c.getContext('webgl2')||c.getContext('webgl');return {lost:g?.isContextLost(),buffer:[g?.drawingBufferWidth,g?.drawingBufferHeight],contextEvents:window.__qaLostEvents,rect:[c.offsetWidth,c.offsetHeight],display:getComputedStyle(c).display,visibility:document.visibilityState}}"""),ensure_ascii=False),{'page':errors,'console':bad,'warnings':notes[-8:]},flush=True)
      raise AssertionError((name,len(colors),std))
    return {'size':im.size,'sample_colors':len(colors),'mid_scene_std_rgb':[round(x,1) for x in std]}
 with sync_playwright() as pw:
    flags=['--disable-dev-shm-usage','--no-zygote']
    if a.software_gl:flags+=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
    browser=pw.chromium.launch(executable_path=a.chromium,headless=True,args=flags)
    ctx=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True,locale='ru-RU',offline=True)
    pg=ctx.new_page();pg.set_default_timeout(60000)
    pg.on('pageerror',lambda e:(errors.append(str(e)),print('PAGE ERROR',str(e)[:250],flush=True)))
    pg.on('console',lambda m:bad.append(m.text) if m.type=='error' else notes.append(m.text) if m.type=='warning' else None)
    pg.add_init_script("window.__qaLostEvents=[]; for (const type of ['webglcontextlost','webglcontextrestored'])document.addEventListener(type,e=>window.__qaLostEvents.push(type+':'+performance.now()),true);")
    pg.on('request',lambda r:external.add(r.url) if r.url.startswith(('https:','http:')) else None)
    pg.goto(a.html.resolve().as_uri(),wait_until='load',timeout=90000)
    pg.locator('#go').wait_for();assert pg.title().startswith('РАЗЛОМ')
    info=pg.evaluate("""() => {const c=[...document.querySelectorAll('canvas')].find(c=>!c.id),g=c?.getContext('webgl2')||c?.getContext('webgl');if(!g)return null;const e=g.getExtension('WEBGL_debug_renderer_info');return {version:g.getParameter(g.VERSION),renderer:e&&g.getParameter(e.UNMASKED_RENDERER_WEBGL),canvas:[c.width,c.height],css:[innerWidth,innerHeight]}}""")
    assert info and info['css']==[390,844] and min(info['canvas'])>=320,info
    record('load_offline_WebGL',{'browser':browser.version,**info})
    def tap(sel):pg.locator(sel).tap(timeout=60000)
    def layout():
      return pg.evaluate("""()=>{const read=s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round)},active=(!document.querySelector('#missionHUD').hidden),nav=read('nav.drive-actions'),cluster=read('aside.drive-cluster'),mission=read('#missionHUD'),pedal=read('#gasPedal'),steer=read('#steerWheel'),cross=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));return {size:[innerWidth,innerHeight],nav,cluster,mission:active?mission:null,overlap_nav_cluster:cross(nav,cluster),overlap_mission_cluster:active?cross(mission,cluster):0,overlap_mission_pedals:active?cross(mission,pedal)+cross(mission,steer):0}}""")
    tap('#settingsTab');tap('#qWeak')
    if not a.baseline:
      svc=pg.locator('#serviceToggle');assert svc.get_attribute('aria-pressed')=='false'
      tap('#serviceToggle');assert svc.get_attribute('aria-pressed')=='true'
      tap('#astraCycle');pg.locator('#astraFront').select_option('rain');pg.locator('#astraPeriod').select_option('300')
      tap('#astraDusk');state=pg.locator('#astraSkyStatus').inner_text().strip();assert state
      tap('[data-weather="0"]')
      record('optional_service_and_environment_controls',{'service_button':svc.inner_text(),'sky_status_after_dusk':state})
    tap('#mapsTab')
    maps=pg.locator('#maps button');expected=14 if a.baseline else 15
    assert maps.count()==expected,(maps.count(),expected)
    mapped=maps.nth(expected-1);title=mapped.inner_text().strip();mapped.tap()
    assert title==pg.locator('#selected').inner_text().strip(),title
    tap('#go');pg.wait_for_function("document.querySelector('#panel').hidden && !document.body.classList.contains('selecting')")
    assert title.upper() in pg.locator('#city').inner_text().upper();record('map_via_touch',{'count':expected,'name':title})
    assert pg.locator('#steerWheel').is_visible() and pg.locator('#gasPedal').is_visible()
    if not a.baseline:
      gauge=pg.locator('#serviceGauge');assert gauge.is_visible() and ('Бак' in gauge.inner_text() or 'АКБ' in gauge.inner_text()),gauge.inner_text()
      pg.locator('#driveDetails summary').tap();hint=pg.locator('#serviceSiteHint');hint.wait_for()
      pg.wait_for_function("document.getElementById('serviceSiteHint').textContent.includes('карьера')")
      # The spawn is on the track, not on the service pad. Remote repair/fill must not be possible.
      assert not pg.locator('#serviceFill').is_visible() and not pg.locator('#serviceRepair').is_visible()
      dst=hint.inner_text();pg.locator('#driveDetails summary').tap();record('service_hud_and_range_protection',{'gauge':gauge.inner_text(),'site':dst})
    box=pg.locator('#gasPedal').bounding_box();px=box['x']+box['width']*.5;py=box['y']+box['height']*.48
    cdp=ctx.new_cdp_session(pg)
    cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':px,'y':py,'id':1,'radiusX':4,'radiusY':4,'force':0.7}]})
    try: pg.wait_for_function("Number(document.getElementById('speed').textContent)>=16",polling=200,timeout=90000)
    finally:cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    speed=int(float(pg.locator('#speed').inner_text()));assert speed>=10,speed
    record('actual_touch_acceleration',{'speed_kmh':speed})
    record('portrait_3D_screenshot',snapshot(pg,'quarry-390x844' if not a.baseline else 'pass-390x844'))
    tap('#cam');tap('#map');pg.locator('#routeOverlay').wait_for()
    if not a.baseline:
      tap('#routeService');assert 'сервис' in pg.locator('#routeStatus').inner_text().lower() or 'заправ' in pg.locator('#routeStatus').inner_text().lower() or 'км' in pg.locator('#routeStatus').inner_text().lower() or 'прибыли' in pg.locator('#routeStatus').inner_text().lower()
      service_route=pg.locator('#routeStatus').inner_text();assert 'прибыли' not in service_route.lower(),('premature arrival on the track, away from service pad',service_route);record('nearest_service_via_map',service_route)
    route=pg.locator('#routeMap');r=route.bounding_box()
    route.tap(position={'x':r['width']*.74,'y':r['height']*.55})
    assert 'км' in pg.locator('#routeStatus').inner_text() or 'прибыли' in pg.locator('#routeStatus').inner_text();tap('#routeConfirm');assert not pg.locator('#routeOverlay').is_visible()
    record('map_overlay_route',pg.locator('#routeInfo').inner_text())
    if not a.baseline:
      # The live simulation captured the car movement from the previous touch, no injected snapshot.
      tap('#replay');pg.locator('#replaySeek').wait_for()
      expect=pg.locator('#replaySeek');assert float(expect.get_attribute('max'))>0
      if pg.locator('#replayPlay').get_attribute('aria-pressed')=='true':tap('#replayPlay')
      tap('#replayNext'); tap('#replayBack');tap('#replayOrbit')
      record('replay_ui',{'duration_seconds':float(expect.get_attribute('max')),'timeline_in_viewport':expect.bounding_box()})
      tap('#replayExit');assert not expect.is_visible()
    # Rotate the very same active game; no reload and no change of address.
    pg.set_viewport_size({'width':844,'height':390});pg.wait_for_function('innerWidth===844 && innerHeight===390')
    record('landscape_3D_screenshot',snapshot(pg,'quarry-844x390' if not a.baseline else 'pass-844x390'))
    tap('#garage'); pg.locator('#panel').wait_for();tap('#missionsTab')
    if not a.baseline:
      assert 'Медный карьер' in pg.locator('#panel').inner_text()
      pg.locator('#missionList button').filter(has_text='Грунтовое ралли').tap();tap('#go');pg.locator('#missionHUD').wait_for()
      checks=[]
      for width,height in [(390,844),(320,720),(844,390)]:
        pg.set_viewport_size({'width':width,'height':height});pg.wait_for_function(f'innerWidth==={width} && innerHeight==={height}')
        rects=layout();checks.append(rects)
        if width<=390:
          assert rects['overlap_nav_cluster']==0 and rects['overlap_mission_cluster']==0 and rects['overlap_mission_pedals']==0,rects
      record('race_hud_layout',checks)
      tap('#missionCancel');tap('#garage');tap('#missionsTab')
    record('menu_after_drive',{'width':pg.viewport_size['width'],'mission_tab':True})
    shader_errors=[e for e in bad if 'favicon' not in e.lower()]
    assert not errors and not shader_errors and not external,(errors,shader_errors,sorted(external))
    record('zero_errors_and_no_network_use',{'js_errors':len(errors),'console_errors':len(shader_errors),'http_requests':len(external)})
    ctx.close();browser.close()
 (a.out/'browser.json').write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':main()
