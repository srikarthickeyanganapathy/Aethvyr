const comparison = document.querySelector('#comparison');
const demoLink = document.querySelector('.hero-frame a');
const demoVideo = document.querySelector('#demo video');
demoLink.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    demoVideo.play().catch(() => { /* Native controls remain available. */ });
});

const split = comparison.querySelector('input');
split.addEventListener('input', () => {
    comparison.style.setProperty('--split', split.value + '%');
});

const tools = document.querySelector('.compare-tools');
const effect = tools.querySelector('select');
const enhanced = comparison.querySelector('.processed img');
const effectName = comparison.querySelector('.processed span');
const layouts = tools.querySelectorAll('button');
for (const button of layouts) {
    button.addEventListener('click', () => {
        comparison.dataset.layout = button.dataset.layout;
        for (const item of layouts) item.setAttribute('aria-pressed', String(item === button));
        split.hidden = comparison.querySelector('.divider').hidden = button.dataset.layout !== 'split';
    });
}
effect.addEventListener('change', async () => {
    const choice = effect.selectedOptions[0];
    const next = new Image();
    next.src = 'assets/' + choice.value + '.png?v=3.0.0';
    try {
        await next.decode();
        if (choice !== effect.selectedOptions[0]) return;
        enhanced.src = next.src;
        enhanced.alt = 'Hero at 17.7 seconds with ' + choice.textContent;
        effectName.textContent = choice.textContent;
    } catch {
        if (choice !== effect.selectedOptions[0]) return;
        effect.selectedIndex = [...effect.options].findIndex(item => item.textContent === effectName.textContent);
        document.querySelector('#comparison-error').hidden = false;
        return;
    }
    document.querySelector('#comparison-error').hidden = true;
});
effect.selectedIndex = 0;
tools.hidden = false;

const toggle = document.querySelector('.toggle');
const translation = document.querySelector('#translation');
const trackLabel = document.querySelector('.caption-example small');
toggle.addEventListener('click', () => {
    const enabled = toggle.getAttribute('aria-pressed') === 'false';
    toggle.setAttribute('aria-pressed', String(enabled));
    translation.src = enabled ? 'assets/subtitle-showcase.jpg?v=3.0.0' : 'assets/subtitle-single.jpg?v=3.0.0';
    trackLabel.textContent = enabled ? 'English + Indonesian' : 'English';
    translation.alt = 'Hero with sample subtitles in ' + trackLabel.textContent;
});

const playhead = document.querySelector('#buffer-playhead');
const bufferPosition = document.querySelector('#buffer-position');
const segments = document.querySelectorAll('.segment-strip i');

function renderBufferExample() {
    const playing = playhead.valueAsNumber;
    segments.forEach((segment, index) => {
        const offset = index + 1 - playing;
        segment.classList.toggle('played', offset < 0);
        segment.classList.toggle('playing', offset === 0);
        segment.classList.toggle('prefetched', offset > 0 && offset <= 2);
    });
    bufferPosition.value = `Segment ${playing} of ${segments.length}`;
}

playhead.addEventListener('input', renderBufferExample);
renderBufferExample();

const transcriptQuery = document.querySelector('#transcript-query');
const transcriptLines = [...document.querySelectorAll('#transcript-lines li')];
const transcriptEmpty = document.querySelector('#transcript-empty');

transcriptQuery.addEventListener('input', () => {
    const query = transcriptQuery.value.trim().toLowerCase();
    for (const line of transcriptLines) {
        line.hidden = !line.textContent.toLowerCase().includes(query);
    }
    transcriptEmpty.hidden = transcriptLines.some(line => !line.hidden);
});

const chooser = document.querySelector('.chooser');
const choices = [...chooser.querySelectorAll('button')];
function showPanel(choice) {
    for (const item of choices) {
        const selected = item === choice;
        item.setAttribute('aria-pressed', String(selected));
        document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
    }
}
choices.forEach(item => item.addEventListener('click', () => showPanel(item)));
showPanel(choices[0]);
chooser.hidden = false;

const viewer = document.querySelector('dialog');
const preview = viewer.querySelector('img');
for (const link of document.querySelectorAll('.zoom, .product-shot a')) {
    link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || !viewer.showModal) return;
        event.preventDefault();
        preview.src = link.href;
        preview.alt = link.querySelector('img').alt;
        viewer.showModal();
    });
}
viewer.addEventListener('click', event => {
    if (event.target === viewer) viewer.close();
});

const chapters = document.querySelector('.chapters');
const moments = [...chapters.querySelectorAll('button')];
let currentMoment;
function followRecording() {
    const current = moments.filter(item => Number(item.dataset.time) <= demoVideo.currentTime).pop();
    if (current === currentMoment) return;
    currentMoment?.removeAttribute('aria-current');
    current?.setAttribute('aria-current', 'true');
    currentMoment = current;
}
chapters.addEventListener('click', event => {
    const moment = event.target.closest('button');
    if (!moment) return;
    demoVideo.currentTime = Number(moment.dataset.time);
    demoVideo.play().catch(() => demoVideo.focus());
    demoVideo.scrollIntoView({ block: 'nearest' });
});
demoVideo.addEventListener('timeupdate', followRecording);
// Static preview servers without byte ranges can only play sequentially.
const seekNotice = document.createElement('p');
seekNotice.setAttribute('role', 'status');
seekNotice.hidden = true;
seekNotice.textContent = 'This server only supports continuous playback. Follow the timestamps as you watch.';
chapters.after(seekNotice);
function checkSeeking() {
    const available = demoVideo.seekable.length > 0 && demoVideo.seekable.end(0) > 0;
    seekNotice.hidden = available;
    for (const moment of moments) moment.disabled = !available;
}
demoVideo.addEventListener('loadeddata', checkSeeking);
demoVideo.addEventListener('progress', () => {
    if (demoVideo.readyState >= 2) checkSeeking();
});
chapters.hidden = false;

// Content stays visible without JavaScript or when motion is disabled.
if ('IntersectionObserver' in window && matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    const entrances = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entrances.unobserve(entry.target);
            if (entry.boundingClientRect.top > 0 && !entry.target.matches(':focus-within')) {
                entry.target.classList.add('enter');
            }
        }
    }, { threshold: 0.08 });
    document.querySelectorAll('.steps li, .chapter-heading, .feature-plate, .demo-recording, .platforms article, #studio h2').forEach(item => entrances.observe(item));
}

// Keep the full recording idle until a visitor asks to watch it.
const reel = document.querySelector('.reel');
const reelControl = document.querySelector('.reel-control');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let previewEnabled = !motionPreference.matches && !navigator.connection?.saveData;
let onScreen = false;
function syncPreview() {
    if (!previewEnabled || !onScreen || document.hidden || !demoVideo.paused) {
        reel.pause();
        return;
    }
    if (!reel.src) reel.src = reel.dataset.src;
    reel.muted = true;
    reel.play().catch(error => {
        if (error.name !== 'AbortError') previewEnabled = false;
    });
}
reel.addEventListener('playing', () => {
    reel.classList.add('ready');
    reelControl.textContent = 'Pause preview';
});
reel.addEventListener('pause', () => reelControl.textContent = 'Play preview');
reel.addEventListener('error', () => { reelControl.hidden = true; });
reelControl.addEventListener('click', () => {
    previewEnabled = reel.paused;
    if (previewEnabled) demoVideo.pause();
    syncPreview();
});
motionPreference.addEventListener('change', () => {
    previewEnabled = !motionPreference.matches && !navigator.connection?.saveData;
    syncPreview();
});
document.addEventListener('visibilitychange', syncPreview);
demoVideo.addEventListener('play', syncPreview);
demoVideo.addEventListener('pause', syncPreview);
new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    syncPreview();
}).observe(reel);
reelControl.hidden = false;
