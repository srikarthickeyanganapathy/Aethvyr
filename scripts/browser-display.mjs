import { createServer } from 'node:http';
import { readFile, mkdtemp } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const html = `<!doctype html><link rel="stylesheet" href="/common/tokens.css"><link rel="stylesheet" href="/player/player.css">
<body><img src="/hold" hidden><script src="/common/shared.js"></script><script src="/player/shader-pipeline.js"></script>
<div class="root"><div class="popover wide open"></div></div><pre></pre>
<script type="module">
const log = s => { document.querySelector('pre').textContent += s+'\\n';};
try {
 await import('/player/player-ui.js');
 const root = document.querySelector('.root'), pop = root.firstChild;
 const p = Object.assign(Object.create(window.VelostreamPlayer.prototype), {
  root,pop,shadow:document,settings:VelostreamShared.mergeSettings({}),filters:{brightness:100,contrast:100,saturate:100,sharpness:0,warmth:0,hue:0},
  subs:{source:'off',offset:0,speed:1},xf:{zoom:1,rotate:0},lookOpen:{},siteHost:()=>'',textTracks:()=>[],audioTracks:()=>[],positionPopover:()=>{}
 });
 for(const size of [320,960]) for(const skin of ['glass','compact','cinema','theater','pill']) for(const tab of ['display','prefs','captions']){
  root.style.width=size+'px';root.dataset.skin=skin;
  p.popKind=tab==='captions'?tab:'studio';p.studioTab=tab;
  pop.className='popover wide open '+p.popKind;
  p.renderPopover();
  pop.querySelectorAll('details').forEach(d=>d.open=true);
  const body=pop.querySelector('.pop-body');
  if(body.scrollWidth>body.clientWidth+1) log([size,skin,tab,body.scrollWidth,body.clientWidth,...Array.from(body.querySelectorAll('*')).filter(el=>el.getBoundingClientRect().right>body.getBoundingClientRect().right+1).slice(0,5).map(el=>el.id||el.className)]);
 }
 log('panels checked');
 const video=document.createElement('video');
 await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=()=>reject(Error('video'));video.src='/clip.mp4'});
 const {detailFragment,DetailPipeline}=await import('/player/detail-pipeline.js');
 const gpu=new VelostreamShaders.VideoShaderPipeline(video,document.createElement('canvas'),{detailFragment,onUnavailable:log});
 gpu.layout(video.videoWidth*2,video.videoHeight*2,'contain');
 for(const preset of ['cas','directional','lanczos','bilateral','deblock','detail','motion']){
  gpu.configure({preset,strength:65,maxRenderRes:2160});
  if(preset==='motion'){gpu.motionTime=1;gpu.draw();gpu.motionDelay=20;gpu.draw();}
  log(preset+' '+gpu.path+' '+gpu.gl.getError());
 }
 gpu.destroy();
 if(navigator.gpu && await navigator.gpu.requestAdapter()){
  const detail=new DetailPipeline(video,document.createElement('canvas'),{onDetailFallback:()=>log('WebGPU fallback')});
  detail.configure({preset:'detail',maxRenderRes:2160});
  await detail.initializing;
  await detail.device?.queue.onSubmittedWorkDone();
  log(detail.path+' '+detail.canvas.width+'x'+detail.canvas.height);
  detail.destroy();
 }else log('WebGPU unavailable');
 log('DONE');
} catch(e){log(e.stack)}
await fetch('/result',{method:'POST',body:document.querySelector('pre').textContent});
</script>`;
let finish;
const done=new Promise(resolve=>{finish=resolve;});
const server=createServer(async(req,res)=>{
 try {
  if(req.url==='/hold'){await Promise.race([done,new Promise(resolve=>setTimeout(resolve,9000).unref())]);return res.end();}
  if(req.url==='/result'){
   let data='';for await(const chunk of req)data+=chunk;
   finish(data);return res.end();
  }
  if(req.url==='/') return res.writeHead(200,{'Content-Type':'text/html'}).end(html);
  if(req.url==='/clip.mp4')return res.writeHead(200,{'Content-Type':'video/mp4'}).end(await readFile('scripts/fixtures/seek-video.mp4'));
  if(!/^\/(common|player)\/[\w-]+\.(js|css)$/.test(req.url))throw Error();
  res.writeHead(200,{'Content-Type':req.url.endsWith('.css')?'text/css':'text/javascript'}).end(await readFile('dist/chrome'+req.url));
 } catch {res.end();}
});
server.listen(0,'127.0.0.1',async()=>{
 try {
 const profile=await mkdtemp(join(tmpdir(),'aethvyr-check-'));
 const {stdout,stderr}=await promisify(execFile)(process.argv[2],['--headless=new','--no-default-browser-check','--disable-background-networking','--no-first-run','--user-data-dir='+profile,'--dump-dom','--timeout=12000','http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true,timeout:30000,maxBuffer:4000000});
 const result=await Promise.race([done,new Promise(resolve=>setTimeout(resolve,6000).unref())]) || stdout.match(/<pre>([\s\S]*?)<\/pre>/)?.[1];
 console.log(result || [stdout.slice(0,300),stderr.slice(-600)]);
 if(!result?.startsWith('panels checked')||!result.includes('DONE')||!result.includes('motion motion midpoint 0')||!result.includes('detail Detail 2x WebGL2 CNN 0')||result.includes('WebGPU fallback'))process.exitCode=1;
 } finally {server.close();}
});




