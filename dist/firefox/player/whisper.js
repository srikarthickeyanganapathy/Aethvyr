/* Study controls for the player transcript. All model operations require a user click. */
(() => {
    const markup = `<details class="study"><summary>Whisper · Language learning</summary>
        <div class="study-controls">
        <button data-study="previous">Previous line</button><button data-study="next">Next line</button>
        <button data-study="sentence">Play sentence</button><button data-study="bookmark">Bookmark sentence</button>
        <label><input type="checkbox" data-field="pause-lines"> Pause after every line</label>
        <label>At sentence end <select data-field="boundary"><option>Pause</option><option>Repeat</option></select></label>
        <label><input type="checkbox" data-field="hide"> Hide primary subtitles</label>
        <label><input type="checkbox" data-field="hide-secondary"> Hide secondary subtitles</label>
        <label>Secondary size <input type="number" min="50" max="300" value="86" data-field="size">%</label>
        <label>Secondary delay <input type="number" min="-60" max="60" step="0.1" value="0" data-field="delay"> seconds</label>
        <label>Secondary text <input type="color" value="#ffffff" data-field="color"></label>
        <label>Word or phrase <input data-field="term" maxlength="160" placeholder="Select or type a word"></label>
        <button data-study="save">Save word</button><button data-study="remove">Remove saved word</button><button data-study="dictionary">Look up in Wiktionary</button><button data-study="dictionary-confirm" hidden>Send word to Wiktionary</button>
        <button data-study="export">Export flashcards (.tsv)</button>
        <label>Subtitle / audio language <input data-field="from" value="en" maxlength="32"></label>
        <label>Translation language <input data-field="to" value="es" maxlength="32"></label>
        <button data-study="live">Translate as I watch</button>
        <button data-study="translate">Translate subtitle track locally</button>
        <button data-study="speech">Transcribe playback locally</button><button data-study="stop">Stop processing</button>
        <p>Uses installed browser language packs. Availability, storage size and speed vary by language and device. Review generated text for errors.</p>
        <output role="status" aria-live="polite"></output></div></details>`;
    function bind(p, download) {
        const panel = p.$('.study');
        const field = name => panel.querySelector('[data-field="'+name+'"]');
        const status = text => { panel.querySelector('output').textContent = text; };
        const api = globalThis.VelostreamShared.api;
        const privateWords = new Map();
        let sentence, recognition, stream, job, selectedCue, pendingTerm;
        let speechTimer, translationTimer, live, boundary;
        const autoPause = field('pause-lines');
        const cues = () => p.subs.activeCues() || [];
        const current = () => {
            const t = p.subs.cueTime(p.video.currentTime);
            return Math.max(0,cues().findLastIndex(c=>c.start<=t));
        };
        function stop() {
            clearTimeout(speechTimer);
            clearTimeout(translationTimer);
            job?.abort();
            job = null;
            if (live) {
                live.translator.destroy();
                if (p.subs.secondaryCues === live.rows) {
                    Object.assign(p.subs, live.previous);
                    p.subs.render(p.video.currentTime);
                }
                live = null;
            }
            if (recognition) { recognition.onend = recognition.onresult = recognition.onerror = null; try { recognition.abort(); } catch (_) { /* already stopped */ } recognition = null; }
            stream?.getTracks().forEach(track=>track.stop());
            stream = null;
        }
        // Keep only a small moving window. A seek never starts a second translation worker.
        async function translateWindow() {
            const state = live;
            if (!state) return;
            if (state.track !== cues() || state.rows !== p.subs.secondaryCues || p.settings.resourceProfile === 'eco') {
                stop();
                return status('Live translation stopped because the track or playback mode changed.');
            }
            if (state.busy) return;
            state.busy = true;
            try {
                for (let i = 0; i < 4; i++) {
                    const at = p.subs.cueTime(p.video.currentTime);
                    const index = current();
                    const windowCues = state.track.slice(index, index + 5)
                        .filter(c => c.end > at && c.text.length <= 2000);
                    const next = windowCues.find(c => !state.cache.has(c.text));
                    if (next) {
                        const text = await state.translator.translate(next.text, {signal:state.signal});
                        if (state !== live || state.rows !== p.subs.secondaryCues || state.track !== cues()) return;
                        if (state.cache.size >= 128) state.cache.delete(state.cache.keys().next().value);
                        state.cache.set(next.text, text);
                    }
                    state.rows.length = 0;
                    for (const c of windowCues) {
                        if (state.cache.has(c.text)) state.rows.push({
                            start:p.cueMediaTime(c.start), end:p.cueMediaTime(c.end), text:state.cache.get(c.text)
                        });
                    }
                    p.subs.render(p.video.currentTime);
                    if (!next) break;
                }
            } catch (error) {
                if (state === live) { stop(); status(error.message || 'Live translation stopped.'); }
            } finally { state.busy = false; }
        }

        function armPause() {
            const track = cues();
            const time = p.subs.cueTime(p.video.currentTime);
            const cue = track.find(c => c.end > time);
            boundary = cue ? {track, cue} : null;
        }
        p.listen(autoPause,'change',armPause);
        p.listen(p.video,'play',armPause);
        p.listen(p.video,'seeked',()=>{ armPause(); translateWindow(); });
        p.listen(p.video,'timeupdate',()=>{
            translateWindow();
            if (p.video.paused || p.video.seeking) return;
            if (!sentence && autoPause.checked) {
                if (boundary?.track !== cues()) armPause();
                if (boundary && p.video.currentTime >= p.cueMediaTime(boundary.cue.end)) {
                    boundary = null;
                    p.video.pause();
                    return;
                }
            }
            if (!sentence || p.video.paused) return;
            if (sentence.track !== cues()) { sentence = null; return; }
            if (p.video.currentTime < p.cueMediaTime(sentence.cue.end)) return;
            if (field('boundary').value === 'Repeat') p.seekTo(p.cueMediaTime(sentence.cue.start),false);
            else { sentence = null; p.video.pause(); }
        });
        p.listen(p.video,'seeking',()=>{ if (recognition) { stop(); status('Transcription stopped after seeking.'); } });
        p.listen(p.video,'pause',()=>{ if (recognition) { stop(); status('Transcription stopped when playback paused.'); } });
        p.listen(p.video,'emptied',()=>{ sentence = null; stop(); });
        p.listen(field('hide'),'change',()=>{ p.subs.layer.hidden = field('hide').checked; });
        p.listen(field('color'),'input',()=>{ p.saveSettings({ subtitles: { secondaryColor: field('color').value } }); });
        const list = p.$('.tr-list');
        p.listen(field('hide-secondary'),'change',()=>{ p.subs.secondaryLayer.hidden = field('hide-secondary').checked; });
        p.listen(field('size'),'change',()=>{ p.saveSettings({ subtitles: { secondarySize: field('size').valueAsNumber } }); });
        p.listen(field('delay'),'change',()=>{ p.saveSettings({ subtitles: { secondaryDelay: field('delay').valueAsNumber } }); });
        const captureSelection = () => {
            const selection = p.shadow.getSelection?.() || window.getSelection();
            const row = selection?.anchorNode?.parentElement?.closest('.tr-row');
            const selected = selection?.toString().trim();
            if (row && list.contains(row) && selected) {
                selectedCue = {track:cues(), cue:cues()[Number(row.dataset.i)]};
                field('term').value = selected.slice(0,160);
            }
        };
        p.listen(list,'pointerup',captureSelection);
        p.listen(list,'keyup',captureSelection);
        p.listen(field('term'),'input',()=>{ selectedCue = null; });
        const safeCell = value => String(value).replace(/[\t\r\n]+/g,' ').replace(/^[=+@-]/,"'$&");
        async function act(action) {
            const track = cues();
            const idx = current();
            const cue = track[idx];
            const term = field('term').value.trim();
            const lang = field('from').value.trim();
            if (action === 'stop') {
                stop();
                sentence = boundary = null;
                autoPause.checked = false;
                return status('Stopped.');
            }
            if (action === 'dictionary-confirm') {
                if (pendingTerm && pendingTerm === term) window.open('https://en.wiktionary.org/wiki/'+encodeURIComponent(term),'_blank','noopener,noreferrer');
                pendingTerm = null;
                panel.querySelector('[data-study="dictionary-confirm"]').hidden = true;
                panel.querySelector('[data-study="dictionary"]').focus();
                return status('');
            }
            if (action === 'dictionary') {
                if (!term) return status('Select or enter a word first.');
                pendingTerm = term;
                const confirm = panel.querySelector('[data-study="dictionary-confirm"]');
                confirm.hidden = false;
                confirm.focus();
                return status('Wiktionary receives the word “'+term+'” when you confirm.');
            }
            if (action === 'save' || action === 'remove') {
                if (!term) return status('Select or enter a word first.');
                const context = selectedCue?.track === track ? selectedCue.cue : cue;
                const row = [term,(context?.text || '').slice(0,2000),lang];
                const key = 'fs_whisper_word_'+JSON.stringify([lang,term]);
                if (action === 'remove') {
                    if (api.extension?.inIncognitoContext) privateWords.delete(key);
                    else await api.storage.local.remove(key);
                    return status('Removed '+term+' from saved words.');
                }
                if (api.extension?.inIncognitoContext) privateWords.set(key,row);
                else await api.storage.local.set({[key]:row});
                return status('Saved '+term+'.');
            }
            if (action === 'export') {
                const rows = api.extension?.inIncognitoContext ? [...privateWords.values()] :
                    Object.entries(await api.storage.local.get(null)).filter(([k])=>k.startsWith('fs_whisper_word_')).map(([,v])=>v);
                if (!rows.length) return status('Save a word before exporting.');
                await download(new Blob([rows.map(r=>r.map(safeCell).join('\t')).join('\n')],{type:'text/tab-separated-values'}),'aethvyr-flashcards.tsv');
                return status('Exported '+rows.length+' flashcards.');
            }
            if (['speech','translate','live'].includes(action) && (p.settings.resourceProfile === 'eco' ||
                (navigator.deviceMemory > 0 && navigator.deviceMemory <= 2))) return status('Local language processing is paused on this device or in Eco mode.');
            if (action === 'speech') {
                stop();
                const R = window.SpeechRecognition || window.webkitSpeechRecognition;
                if (!R?.available || !('processLocally' in R.prototype) || !p.video.captureStream || p.video.mediaKeys)
                    return status('Local playback transcription is unavailable in this player.');
                const work = job = new AbortController();
                if (await R.available({langs:[lang],processLocally:true}) !== 'available') return status('No installed local speech pack for '+lang+'.');
                if (work.signal.aborted) return;
                stream = p.video.captureStream();
                const audio = stream.getAudioTracks()[0];
                if (p.video.paused || !audio || audio.readyState !== 'live') { stop(); return status('Play media with a capturable audio track first.'); }
                const r = recognition = new R();
                r.processLocally = true; r.lang = lang; r.continuous = true;
                let start = p.video.currentTime;
                const result = [];
                speechTimer = setTimeout(()=>{ stop(); status('Transcription reached the 10-minute session limit.'); },600000);
                r.onresult = event => {
                    for (let i=event.resultIndex;i<event.results.length;i++) {
                        if (!event.results[i].isFinal) continue;
                        const end = p.video.currentTime;
                        if (end>start) result.push({start:p.subs.cueTime(start),end:p.subs.cueTime(end),text:String(event.results[i][0].transcript).slice(0,2000)});
                        start=end;
                    }
                    if (result.length > 1000) result.splice(1000);
                    if (result.length) {
                        p.subs.externalCues=result; p.subs.externalName='Local transcription'; p.subs.capturedIndex=null;
                        p.selectSubtitle('external'); p.renderTranscript(true);
                        status('Transcribed '+result.length+' lines on this device.');
                    }
                    if (result.length >= 1000) {
                        stop();
                        status('Transcription reached the 1,000-line session limit.');
                    }
                };
                r.onerror = e => { stop(); status('Local transcription stopped: '+e.error); };
                r.onend = () => { stop(); status('Local transcription finished.'); };
                try { r.start(audio); } catch (error) { stop(); throw error; }
                return status('Transcribing playback on this device.');
            }
            if (!cue) return status('Choose a subtitle track or load a subtitle file first.');
            if (action === 'translate' || action === 'live') {
                stop();
                if (action !== 'live' && (track.length > 1500 || track.some(c=>c.text.length > 2000) ||
                    track.reduce((size,c)=>size+c.text.length,0) > 120000)) return status('Subtitle track exceeds the local translation limit.');
                const T = window.Translator;
                if (!T?.availability) return status('Local translation is unavailable in this player.');
                const options = {sourceLanguage:lang,targetLanguage:field('to').value.trim()};
                const work = job = new AbortController();
                if (await T.availability(options) !== 'available') return status('No installed translation pack for this language pair.');
                work.signal.throwIfAborted();
                const translator = await T.create({...options,signal:work.signal});
                if (work.signal.aborted || track !== cues()) { translator.destroy(); return; }
                if (action === 'live') {
                    const {secondaryCues, secondaryIndex, secondaryName} = p.subs;
                    live = {track, translator, rows:[], signal:work.signal, cache:new Map(),
                        previous:{secondaryCues, secondaryIndex, secondaryName}};
                    p.subs.secondaryCues = live.rows;
                    p.subs.secondaryIndex = -1;
                    p.subs.secondaryName = options.targetLanguage;
                    status('Live translation to ' + options.targetLanguage + ' is on. Stop processing to restore the previous track.');
                    return translateWindow();
                }
                translationTimer = setTimeout(() => {
                    work.abort();
                    status('Translation reached its two-minute processing limit.');
                },120000);
                try {
                    const translated=[];
                    for (const c of track.slice()) {
                        work.signal.throwIfAborted();
                        if (track !== cues()) return status('Subtitle source changed.');
                        translated.push({...c,text:await translator.translate(c.text,{signal:work.signal})});
                        status('Translated '+translated.length+' of '+track.length+' lines.');
                    }
                    work.signal.throwIfAborted();
                    if (track !== cues()) return;
                    p.subs.secondaryCues=translated; p.subs.secondaryIndex=-1; p.subs.secondaryName=options.targetLanguage;
                    p.subs.render(p.video.currentTime);
                    status('Translated '+translated.length+' lines to the secondary track.');
                } finally {
                    if (job === work) {
                        clearTimeout(translationTimer);
                        job = null;
                    }
                    translator.destroy();
                }
                return;
            }
            if (action === 'bookmark') { p.seekTo(p.cueMediaTime(cue.start),false); p.addBookmark(cue.text); return status('Bookmarked this sentence.'); }
            sentence = null;
            const t = p.subs.cueTime(p.video.currentTime);
            let index = idx;
            if (action === 'previous' && t < cue.end) index = Math.max(0, idx-1);
            if (action === 'next') index = t < track[0].start ? 0 : Math.min(track.length-1, idx+1);
            p.seekTo(p.cueMediaTime(track[index].start)+0.001,false);
            if (action==='sentence') { sentence={cue,track}; await p.video.play(); }
        }
        p.listen(panel,'click',event=>{
            const button=event.target.closest('[data-study]');
            if (button) act(button.dataset.study).catch(error=>{ if (error.name!=='AbortError') status(error.message || 'Operation unavailable.'); });
        });
        return () => { stop(); sentence = null; selectedCue = null; pendingTerm = null; };
    }
    window.AethvyrWhisper = {markup,bind};
})();
