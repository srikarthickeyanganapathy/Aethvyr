import './player-runtime/player/player-ui.js';
import { overlaySettings } from './player-runtime/player/settings-overlay.js';
import { SegmentDownloader } from '../background/downloader.js';
import { PrivateBuffer } from '../background/private-buffer.js';
import { BufferManager } from '../background/buffer-manager.js';
import { cacheShareMB } from '../background/resource-policy.js';
import { ABRController } from '../background/abr-controller.js';
import { segmentKey } from '../background/hls-parser.js';

const shared = globalThis.VelostreamShared;
const storage = shared.api.storage.local;
const defaults = { settingsVersion: 3, autoHideMs: 0, look: { density: 'pro' } };
const offline = location.protocol === 'file:';
const publicHero = 'https://upload.wikimedia.org/wikipedia/commons/a/a9/HERO_-_Blender_Open_Movie-full_movie.webm';
const sourceChoice = new URLSearchParams(location.search).get('source');
const onlineFilm = sourceChoice === 'online';
const streamBase = offline ? 'https://hero.invalid/' : new URL('assets/hero-stream/', document.baseURI).href;
const assets = new Map();
const transfer = { active: 0, bytes: 0 };

async function heroSource() {
    if (offline) await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'player-runtime/hero-local.js';
        script.onload = resolve;
        script.onerror = () => reject(new Error('The local Hero video is missing. Rebuild the website demo.'));
        document.head.append(script);
    });
    return streamBase + 'hero.mpd';
}

async function mediaBytes(url, range, signal) {
    const name = url.slice(streamBase.length);
    if (!url.startsWith(streamBase) || !/^(hero\.mpd|hero-stream[012]\.mp4)$/.test(name)) throw Error('Unknown demo asset');
    const match = range && /^bytes=(\d+)-(\d*)$/.exec(range);
    if (!offline && !assets.has(name)) {
        transfer.active++;
        let response, data;
        try {
            response = await fetch(url, { headers: range ? { Range: range } : {}, signal, cache: 'no-store' });
            if (!response.ok) throw Error('Hero media request failed (' + response.status + ')');
            const reader = response.body.getReader();
            const chunks = [];
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                transfer.bytes += value.byteLength;
                chunks.push(value);
            }
            data = await new Blob(chunks).arrayBuffer();
        } finally { transfer.active--; }
        if (response.status === 206 || !range) return data;
        assets.set(name, data); // Static server without range support.
    }
    if (!assets.has(name)) {
        const encoded = globalThis.heroStreamFiles[name];
        assets.set(name, Uint8Array.from(atob(encoded), c => c.charCodeAt(0)).buffer);
        delete globalThis.heroStreamFiles[name];
    }
    const data = assets.get(name);
    return match ? data.slice(Number(match[1]), match[2] ? Number(match[2]) + 1 : undefined) : data;
}

class PreviewPort {
    async enablePrefetch() {
        const initial = shared.mergeSettings(demoValues.fs_settings || defaults);
        let buffer = new BufferManager(0, 'website-hero-v1', { capBytes: cacheShareMB(initial, 1) * 1048576,
            isProtected: key => !!this.downloader?.isProtected(key) });
        try { await buffer.init(); } catch { buffer = new PrivateBuffer(16); }
        this.memoryOnly = buffer instanceof PrivateBuffer;
        const abr = new ABRController();
        this.downloader = new SegmentDownloader({
            buffer, abr, getSettings: () => this.player?.settings || shared.mergeSettings(defaults),
            transport: async (url, { headers, signal }) => {
                const range = headers?.Range || headers?.range;
                return { url, status: range ? 206 : 200, headers: { 'content-type': 'video/mp4' },
                    data: await mediaBytes(url, range, signal) };
            }
        });
        for (const [name, playlist] of Object.entries(HERO_SEGMENT_INDEXES)) {
            const index = streamBase + name + '.m3u8';
            this.downloader.roles.set(index, name === 'hero-stream2.mp4' ? 'audio' : 'main');
            this.downloader.ingestPlaylist(index, playlist);
        }
    }
    deliver(data) { this.onmessage?.({ data }); }

    async postMessage(message) {
        const { type, reqId, key, value, entry, patch, url, headers, dash, clip } = message;
        const settings = () => shared.mergeSettings(demoValues.fs_settings || defaults);
        switch (type) {
            case 'REQUEST': {
                this.requests ??= new Map();
                const controller = new AbortController();
                this.requests.set(reqId, controller);
                try {
                    const range = headers?.Range || headers?.range;
                    if (this.downloader?.segmentIndex.has(segmentKey(url, range))) {
                        const res = await this.downloader.load({ url, headers, kind: 'segment', signal: controller.signal });
                        this.deliver({ ...res, type: 'RESPONSE', reqId, ok: true });
                    } else {
                        const data = await mediaBytes(url, range, controller.signal);
                        this.deliver({ type: 'RESPONSE', reqId, ok: true, data, headers: { 'content-type': url.endsWith('.mpd') ? 'application/dash+xml' : 'video/mp4' } });
                    }
                } catch (err) {
                    this.deliver({ type: 'RESPONSE', reqId, ok: false, error: err.message });
                } finally { this.requests.delete(reqId); }
                break;
            }
            case 'ABORT': this.requests?.get(reqId)?.abort(); break;
            case 'TELEMETRY':
                if (this.downloader) {
                    const d = this.downloader;
                    d.updatePlayback(message);
                    this.deliver({ type: 'STATS', stats: { ...d.snapshot(), cachedSegments: d.buffer.keys.size,
                        bandwidth: d.abr.estimate, cachedRanges: d.cachedRanges(), cacheBytes: d.buffer.currentSize,
                        cacheCapBytes: d.buffer.capBytes, bufferAhead: message.bufferAhead } });
                }
                break;
            case 'SEEK': this.downloader?.seek(message.time); break;
            case 'PURGE_CACHE':
                if (this.downloader) {
                    this.downloader.reset();
                    await this.downloader.buffer.clearStream();
                    this.downloader.seek(message.time);
                    this.deliver({ type: 'PURGED', time: message.time });
                }
                break;
            case 'PREFETCH':
                if (message.enabled) this.downloader?.resume(); else this.downloader?.pause();
                break;
            case 'EXPORT_START':
                await this.exportParts(dash.parts, clip);
                break;
            case 'EXPORT_CANCEL': this.exportController?.abort(); break;
            case 'SETTINGS_GET':
                this.deliver({ type: 'SETTINGS', reqId, settings: settings() });
                break;
            case 'SETTINGS_SET': {
                const updated = overlaySettings(settings(), patch);
                await storage.set({ fs_settings: updated });
                this.deliver({ type: 'SETTINGS_CHANGED', settings: updated });
                this.downloader?.buffer.setCapacity(cacheShareMB(updated, 1));
                this.downloader?.schedulePump();
                break;
            }
            case 'STORE_GET':
            case 'HISTORY_GET':
                this.deliver({ type: 'STORE_VALUE', reqId, value: type === 'STORE_GET' ? demoValues[key] : demoValues.fs_history?.[key] });
                break;
            case 'STORE_SET':
                await storage.set({ [key]: value });
                break;
            case 'HISTORY_SAVE':
                await storage.set({ fs_history: { ...demoValues.fs_history, [key]: entry } });
                if (reqId) this.deliver({ type: 'HISTORY_SAVED', reqId, ok: true });
                break;
            case 'FIND_FRESH':
                this.deliver({ type: 'FRESH', reqId, url: null });
                break;
        }
    }

    async exportParts(parts, clip) {
        const controller = this.exportController = new AbortController();
        const { signal } = controller;
        try {
            for (const [fileIndex, part] of parts.entries()) {
                const emit = async (type, fields) => {
                    signal.throwIfAborted();
                    this.deliver({ type, fileIndex, fileCount: parts.length, ...fields });
                    await this.player.exportState.chain;
                };
                const filename = 'Hero' + (clip ? '-clip' : '') + '-' + part.role + '.' + part.ext;
                await emit('EXPORT_BEGIN', { filename, mime: part.mime, container: 'fmp4' });
                const init = part.segs[0].map;
                const r = init.byteRange;
                const data = await mediaBytes(init.uri, r && ('bytes=' + r.offset + '-' + (r.offset + r.length - 1)), signal);
                await emit('EXPORT_CHUNK', { kind: 'init', data });
                let bytes = data.byteLength;
                for (const [i, seg] of part.segs.entries()) {
                    const data = await mediaBytes(seg.uri, seg.range, signal);
                    bytes += data.byteLength;
                    await emit('EXPORT_CHUNK', { data, url: seg.uri, start: seg.start, end: seg.start + seg.duration });
                    await emit('EXPORT_PROGRESS', { done: i + 1, total: part.segs.length, bytes });
                }
                await emit('EXPORT_FILE_DONE');
            }
            this.deliver({ type: 'EXPORT_COMPLETE' });
        } catch (err) { this.deliver({ type: 'EXPORT_ERROR', error: signal.aborted ? 'Export cancelled' : err.message }); }
        finally { this.exportController = null; }
    }

    close() {
        this.downloader?.destroy();
        this.exportController?.abort();
        for (const controller of this.requests?.values() || []) controller.abort();
        this.onmessage = null;
    }
}

class WebsitePlayer extends globalThis.VelostreamPlayer {
    mediaKey() { return this.localPlayback ? super.mediaKey() : 'hero'; }
    startExport(options) {
        if (this.stream.type !== 'progressive' || this.localPlayback) return super.startExport(options);
        if (this.stream.url === publicHero) {
            this.downloadPublicHero();
            return;
        }
        const link = document.createElement('a');
        link.href = this.stream.url;
        link.download = 'Hero.mp4';
        link.click();
    }
    async downloadPublicHero() {
        try {
            const response = await fetch(publicHero);
            if (!response.ok) throw Error('HTTP ' + response.status);
            const url = URL.createObjectURL(await response.blob());
            const link = document.createElement('a');
            link.href = url;
            link.download = 'Hero.webm';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (err) { this.announce('Could not download Hero: ' + err.message, 'warn'); }
    }
    configureShaka() {
        super.configureShaka();
        this.player.configure({ abr: { enabled: this.abrAuto } });
    }
    selectQuality(id, announce, clearBuffer) {
        this.player?.configure({ abr: { enabled: id === 'auto' } });
        super.selectQuality(id, announce, clearBuffer);
    }
    bufferSection() {
        if (this.stream.type !== 'dash') return '<p class="hint"><a href="?source=adaptive">Open adaptive Hero for resolution and prefetch controls</a></p>';
        return super.bufferSection();
    }
    bindPopover(kind) {
        super.bindPopover(kind);
        const guide = this.pop.querySelector('.pop-guide');
        if (guide) guide.href = 'index.html#features';
        const cache = this.pop.querySelector('#bf-cache');
        if (cache && this.port.port.memoryOnly) {
            cache.disabled = true;
            cache.insertAdjacentText('afterend', 'Browser storage unavailable · 16 MB memory cache');
        }
        const qualityNote = this.pop.querySelector('#q-cap')?.closest('.pop-body')?.querySelector('p.hint');
        if (qualityNote) qualityNote.textContent = 'Auto adjusts the picture quality as the video plays.';
    }
}

// Label the instructional captions explicitly. Both tracks share cue times so
// the player can demonstrate subtitle styling, dual tracks and transcript search.
function guideTrack(language, label, lines) {
    const times = ['00:00:00.000', '00:00:08.000', '00:00:16.000', '00:00:24.000'];
    return { language, label, vtt: 'WEBVTT\n\n' + lines.map((line, i) =>
        times[i] + ' --> ' + times[i + 1] + '\n' + line).join('\n\n') };
}

async function openDemo() {
    const adaptive = !onlineFilm && window.shaka?.Player.isBrowserSupported();
    const url = onlineFilm ? publicHero : adaptive ? await heroSource() : new URL('assets/hero.mp4', document.baseURI).href;
    const port = new PreviewPort();
    if (adaptive) await port.enablePrefetch();
    const runtime = shared.api.runtime ??= {};
    runtime.getManifest = () => ({ version: AETHVYR_VERSION });
    runtime.sendMessage = async message => {
        if (message.action !== 'BACKUP_RESTORE') return;
        const counts = await shared.restoreBackup(shared.api, message.json);
        port.deliver({ type: 'SETTINGS_CHANGED', settings: shared.mergeSettings(demoValues.fs_settings) });
        return { ok: true, ...counts };
    };
    let startRect;
    const player = new WebsitePlayer(port, { mountMode: 'page', layout({ cmd, ratio, dx, dy }) {
        const box = player.host;
        if (cmd === 'close') location.assign('index.html');
        if (cmd === 'restore' || cmd === 'fill') player.applyHostRect();
        if (cmd === 'mini') Object.assign(box.style, { inset: 'auto 12px 12px auto', width: 'min(420px, 90vw)', height: 'auto', aspectRatio: String(1 / ratio) });
        if (cmd === 'move-start' || cmd === 'resize-start') startRect = box.getBoundingClientRect();
        if (cmd === 'move' && startRect) Object.assign(box.style, {
            left: Math.max(0, Math.min(innerWidth - startRect.width, startRect.left + dx)) + 'px',
            top: Math.max(0, Math.min(innerHeight - startRect.height, startRect.top + dy)) + 'px', right: 'auto', bottom: 'auto'
        });
        if (cmd === 'resize' && startRect) box.style.width = Math.min(innerWidth, Math.max(200, startRect.width - dx)) + 'px';
    } });
    port.player = player;
    const sourceLabel = onlineFilm ? 'Wikimedia stream' : offline ? 'Local preview' : adaptive ? 'Adaptive stream' : 'Hosted MP4';
    const label = document.createElement('div');
    label.style.cssText = 'font:500 12px/1.4 system-ui;text-align:center;padding:2px 8px;font-variant-numeric:tabular-nums';
    const meter = document.createElement('progress');
    meter.setAttribute('aria-label', 'Video buffered');
    meter.style.cssText = 'display:block;width:min(240px,65%);height:4px;margin:4px auto;accent-color:var(--fs-accent)';
    const reading = document.createTextNode('');
    label.append(reading, meter);
    const switcher = document.createElement('a');
    switcher.href = onlineFilm ? '?source=adaptive' : '?source=online';
    switcher.textContent = onlineFilm ? 'Use adaptive Hero' : 'Wikimedia · single quality';
    switcher.style.cssText = 'color:inherit;font-size:0.8em;text-decoration:underline';
    const titles = player.shadow.querySelector('.titles');
    titles.append(switcher);
    player.deck.append(label);
    const credits = document.querySelector('#demo-credits');
    credits.style.cssText = 'text-align:center;font:500 12px/1.4 system-ui';
    credits.querySelector('summary').style.cursor = 'pointer';
    for (const link of credits.querySelectorAll('a')) {
        link.style.color = 'inherit';
        link.target = '_blank';
        link.rel = 'noopener';
    }
    player.deck.append(credits);
    let lastBytes = 0, lastTime = performance.now(), mbps = 0;
    const updateBuffer = () => {
        const seconds = Math.floor(player.bufferAhead());
        const now = performance.now();
        if (now - lastTime >= 750) {
            mbps = (transfer.bytes - lastBytes) / (now - lastTime) / 1000;
            lastTime = now;
            lastBytes = transfer.bytes;
        }
        const video = player.video, duration = video.duration;
        const ranges = port.downloader?.cachedRanges() || [];
        for (let i = 0; i < video.buffered.length; i++) ranges.push({start: video.buffered.start(i), end: video.buffered.end(i)});
        let covered = 0, end = 0;
        for (const r of ranges.sort((a,b) => a.start - b.start)) {
            const stop = Math.min(duration, r.end);
            covered += Math.max(0, stop - Math.max(end, r.start));
            end = Math.max(end, stop);
        }
        const percent = Number.isFinite(duration) && duration > 0 ? Math.min(100, 100 * covered / duration) : 0;
        const network = adaptive && !offline ? transfer.active + ' requests · ↓ ' + mbps.toFixed(2) + ' MB/s · ' : '';
        reading.data = sourceLabel + ' · ' + network + percent.toFixed(1) + '% video buffered · ' + seconds + ' s ready to play';
        meter.max = 100;
        meter.value = percent;
    };
    for (const event of ['progress', 'timeupdate', 'seeked', 'seeking', 'loadedmetadata', 'emptied', 'waiting'])
        player.listen(player.video, event, updateBuffer);
    updateBuffer();
    const refresh = () => { updateBuffer(); player.later(500, refresh); };
    player.later(500, refresh);
    port.deliver({ type: 'INIT', stream: { id: 'hero', type: adaptive ? 'dash' : 'progressive', title: 'Hero', url }, streams: [],
        subtitles: [
            guideTrack('en', 'Player guide · English', ['Open Display in Settings to adjust the picture.', 'Choose a second track in Captions.', 'Search the transcript to revisit a cue.']),
            guideTrack('id', 'Panduan pemutar · Indonesia', ['Buka Tampilan di Pengaturan untuk menyesuaikan gambar.', 'Pilih trek kedua di menu Teks.', 'Cari di transkrip untuk kembali ke bagian ini.'])
        ] });
    await player.ready;
    document.querySelector('#demo-intro').hidden = true;
}
openDemo().catch(error => { document.querySelector('#demo-startup').textContent = error.message; });
