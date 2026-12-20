import assert from 'node:assert/strict';
import test from 'node:test';
import '../common/shared.js';

globalThis.window = globalThis;
await import('../player/shader-pipeline.js');
await import('../player/player-ui.js');
await import('../player/whisper.js');
const {detailShader, DetailPipeline} = await import('../player/detail-pipeline.js');
const noop = () => {};

function studio(tab) {
    const handlers = {};
    const add = (id, handler) => { handlers[id] = handler; };
    const p = Object.assign(Object.create(globalThis.VelostreamPlayer.prototype), {
        studioTab:tab, settings:globalThis.VelostreamShared.mergeSettings({}),
        seekRange:()=>({start:0,end:100}), isLive:()=>false, renderMarks:noop,
        refreshPopover:noop, announce:noop, layoutVideo:noop, xf:{}, bookmarks:[],
        audio:{allowed:()=>true,ensure:()=>true}, saveSettings:patch=>{ p.patch = patch; },
        mediaKey:()=> 'episode', port:{ send:msg=>{ p.saved=structuredClone(msg); } },
        seekTo:t=>{ p.seek=t; }
    });
    p.bindStudioTab(noop,add,add,noop,noop,noop);
    return {p,handlers};
}

test('A-B loops save once per range, round trip through storage and restore both bounds',async()=>{
    const {p,handlers} = studio('tools');
    p.loop = {a:3.2,b:7.4};
    handlers['tl-save-loop']();
    handlers['tl-save-loop']();
    assert.equal(p.saved.key,'fs_bm_episode');
    assert.equal(p.saved.value.length,1);
    p.port.request = async()=>p.saved;
    p.bookmarks = [];
    await p.loadBookmarks();
    p.loop = {};
    handlers['[data-bm-go]']({dataset:{bmGo:'0'}});
    assert.deepEqual(p.loop,{a:3.2,b:7.4});
    assert.equal(p.seek,3.2);
    p.loop = {a:8,b:4};
    handlers['tl-save-loop']();
    assert.equal(p.bookmarks.length,1);
});

test('custom profiles restore user choices and vertical flip resets',()=>{
    const {p,handlers} = studio('display');
    p.filters = {brightness:112};
    p.settings.shader = 'bilateral';
    p.settings.audio.preset = 'voice';
    p.settings.subtitles.size = 115;
    assert.equal(p.captureProfile('picture',false).setup,undefined);
    p.settings.filterPresets = [p.captureProfile('my profile',true)];
    p.settings.audio.preset = 'normal';
    p.applyFilters = noop;
    handlers['[data-fp-apply]']({dataset:{fpApply:'0'}});
    assert.equal(p.patch.shader,'bilateral');
    assert.equal(p.patch.audio.preset,'voice');
    assert.equal(p.patch.subtitles.size,115);
    handlers['dp-flip-y']();
    assert.equal(p.xf.flipY,true);
    handlers['dp-xreset']();
    assert.equal(p.xf.flipY,false);
});

test('the compute path has both precision variants and obeys the output cap',()=>{
    assert.match(detailShader(true),/^enable f16;/);
    assert.doesNotMatch(detailShader(false),/f16|undefined|NaN/);
    const p = new DetailPipeline({videoWidth:1280,videoHeight:720},{});
    assert.ok(p.resize());
    assert.equal(p.canvas.width,2560);
    p.maxRenderRes = 1080;
    assert.equal(p.resize(),false);
});

test('motion smoothing skips high frame rates and seek discontinuities',()=>{
    const p = new globalThis.VelostreamShaders.VideoShaderPipeline({playbackRate:1},{});
    globalThis.document = {hidden:false};
    Object.assign(p,{gl:{},running:true,preset:'motion',draw:noop,watch:noop,schedule:noop});
    p.onFrame(1,{mediaTime:1});
    assert.equal(p.motionDelay,0);
    p.onFrame(2,{mediaTime:1.04});
    assert.ok(Math.abs(p.motionDelay-20)<0.001);
    p.onFrame(3,{mediaTime:7});
    assert.equal(p.motionDelay,0);
    p.onFrame(4,{mediaTime:7.016});
    assert.equal(p.motionDelay,0);
    p.stop();
    delete globalThis.document;
});

function study() {
    const fields = new Map();
    const field = key => {
        if (!fields.has(key)) fields.set(key,{value:'en'});
        return fields.get(key);
    };
    const panel = {querySelector:field};
    const video = {currentTime:0, pause(){this.paused=true;}};
    const track = [{start:0,end:1,text:'one'},{start:2,end:3,text:'two'}];
    const subs = {activeCues:()=>track, cueTime:t=>t, render:noop, secondaryCues:[], secondaryName:'saved'};
    const p = {video, subs, settings:{}, cueMediaTime:t=>t, $:()=>panel,
        listen:(target,key,fn)=>{ target[key === 'pause' ? 'onPause' : key]=fn; }};
    const stop = globalThis.AethvyrWhisper.bind(p,noop);
    const act = async action => {
        panel.click({target:{closest:()=>({dataset:{study:action}})}});
        await new Promise(resolve=>setImmediate(resolve));
    };
    return {subs,video,field,act,stop,track};
}

test('pause after each line re-arms on resume and ignores seeking',()=>{
    const {video,field} = study();
    field('[data-field="pause-lines"]').checked=true;
    video.play();
    video.seeking=true;
    video.currentTime=1.05;
    video.timeupdate();
    assert.ok(!video.paused);
    video.seeking=false;
    video.timeupdate();
    assert.equal(video.paused,true);
    video.paused=false;
    video.play();
    video.timeupdate();
    assert.equal(video.paused,false);
    video.currentTime=3.05;
    video.timeupdate();
    assert.equal(video.paused,true);
});

test('live translation follows appended lines and restores the previous secondary track',async()=>{
    let destroyed=false;
    globalThis.Translator = {availability:async()=>'available',create:async()=>({
        translate:async text=>'translated '+text,destroy:()=>{destroyed=true;}
    })};
    const {subs,video,track,act,stop} = study();
    const previous = subs.secondaryCues;
    await act('live');
    assert.equal(subs.secondaryCues[0].text,'translated one');
    track.push({start:4,end:5,text:'three'});
    video.currentTime=4;
    video.seeked();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(subs.secondaryCues[0].text,'translated three');
    stop();
    assert.equal(subs.secondaryCues,previous);
    assert.ok(destroyed);
    delete globalThis.Translator;
});
