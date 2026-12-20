import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import '../common/shared.js';

const S = globalThis.VelostreamShared;

test('sustained render overload steps down while one spike and missing GPU timers are tolerated', () => {
    const source = readFileSync(new URL('../player/shader-pipeline.js', import.meta.url), 'utf8');
    let now = 0;
    const context = { window: {}, performance: { now: () => now } };
    vm.runInNewContext(source, context);
    const canvas = { hidden: false };
    const pipeline = new context.window.VelostreamShaders.VideoShaderPipeline({}, canvas);
    pipeline.preset = 'cas';
    pipeline.configure = ({ preset }) => { pipeline.preset = preset; };
    pipeline.resetGuard(false);
    now = 3100;
    pipeline.watch(20);
    assert.equal(pipeline.preset, 'cas');
    now += 3100;
    pipeline.watch(20);
    assert.equal(pipeline.preset, 'off');
    assert.equal(pipeline.lastTiming.gpuMs, null);
    assert.equal(pipeline.lastTiming.cpuSubmitMs, 20);
    pipeline.onContextLost({ preventDefault() {} });
    assert.equal(canvas.hidden, true);
    assert.equal(pipeline.active, false);
});

test('retired graphics choices migrate without enabling a new effect', () => {
    const legacy = S.mergeSettings({ shader: 'color', color: { vibrance: 24 } });
    assert.equal(legacy.shader, 'off');
    assert.equal(legacy.color.vibrance, 24);
    assert.equal(S.mergeSettings({ shader: 'fsr' }).shader, 'cas');
    assert.equal(S.mergeSettings({ shader: 'deband' }).shader, 'off');
    assert.equal(S.mergeSettings({ shader: 'denoise' }).shader, 'off');
    assert.equal(S.mergeSettings({ shader: 'anime4k-hq', shaderStrength: 'bad' }).shaderStrength, 50);
    for (const [shader] of S.GRAPHICS_PRESETS) {
        assert.equal(S.mergeSettings({ shader }).shader, shader);
    }
});

test('Auto selects an appropriate processing budget for the device and source', () => {
    assert.deepEqual(S.graphicsBudget('low', true, 480), { preset: 'cas', maxHeight: 720 });
    assert.deepEqual(S.graphicsBudget('high', true, 2160), { preset: 'cas', maxHeight: 1080 });
    assert.deepEqual(S.graphicsBudget('standard', false, 360), { preset: 'deblock', maxHeight: 1080 });
    assert.deepEqual(S.graphicsBudget('standard', false, 720), { preset: 'cas', maxHeight: 1080 });
    assert.deepEqual(S.graphicsBudget('high', false, 720), { preset: 'directional', maxHeight: 2160 });
    assert.deepEqual(S.graphicsBudget('high', false, 2160), { preset: 'cas', maxHeight: 1440 });
});

test('a Chromium badge error from a closing tab is consumed and stops further updates', async () => {
    const source = readFileSync(new URL('../background/engine.js', import.meta.url), 'utf8');
    const start = source.indexOf('function setTabAction(');
    const end = source.indexOf('async function updateIcon(', start);
    let lastErrorRead = false;
    const api = {
        action: { setIcon(_options, callback) { callback(); } },
        runtime: { get lastError() { lastErrorRead = true; return { message: 'No tab with id: 42' }; } }
    };
    const setTabAction = vm.runInNewContext(source.slice(start, end) + '\nsetTabAction', {
        api, S: { IS_FIREFOX: false }
    });
    assert.equal(await setTabAction('setIcon', { tabId: 42 }), false);
    assert.equal(lastErrorRead, true);
});

test('mobile limits source-sized passes and ultrawide buffers without changing desktop choices', () => {
    const budget = S.mobileGraphicsBudget;
    assert.equal(budget('detail', 'standard', 960, 540).preset, 'detail');
    assert.equal(budget('detail', 'standard', 1280, 720).preset, 'directional');
    assert.equal(budget('anime4k-hq', 'low', 640, 360).preset, 'anime4k');
    assert.equal(budget('anime4k-hq', 'standard', 1920, 1080).preset, 'directional');
    assert.equal(budget('motion', 'low', 640, 360).preset, 'off');
    assert.equal(budget('cas', 'standard', 3840, 2160).preset, 'off');
    assert.equal(budget('cas', 'low', 1920, 800).maxHeight, 533);
    assert.equal(budget('cas', 'standard', 640, 360, 480).maxHeight, 480);
});
