// Keep demo settings separate from the installed extension and other site data.
const demoKey = 'aethvyr.website.player';
let demoValues = {};
try { demoValues = JSON.parse(localStorage.getItem(demoKey)) || {}; } catch { /* Private storage. */ }
function persistDemo() {
    try { localStorage.setItem(demoKey, JSON.stringify(demoValues)); } catch { /* Keep session settings. */ }
}
globalThis.chrome ??= {};
globalThis.chrome.storage = { local: {
    async get(keys) {
        if (keys == null) return { ...demoValues };
        return Object.fromEntries([].concat(keys).map(key => [key, demoValues[key]]));
    },
    async set(entries) { Object.assign(demoValues, entries); persistDemo(); },
    async remove(keys) { for (const key of [].concat(keys)) delete demoValues[key]; persistDemo(); }
} };
