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

const toggle = document.querySelector('.toggle');
const translation = document.querySelector('#translation');
toggle.addEventListener('click', () => {
    const enabled = toggle.getAttribute('aria-pressed') === 'false';
    toggle.setAttribute('aria-pressed', String(enabled));
    translation.hidden = !enabled;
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
