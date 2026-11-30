import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const runtime = new URL('website/player-runtime/', root);

for (const directory of ['common', 'player', 'lib']) {
    await mkdir(new URL(directory, runtime), { recursive: true });
}

for (const file of ['ports.js', 'tokens.css', 'shared.js', 'local-files.js']) {
    await copyFile(new URL('common/' + file, root), new URL('common/' + file, runtime));
}
for (const file of await readdir(new URL('player/', root))) {
    if (file === 'player.js' || !/\.(js|css|txt)$/.test(file)) continue;
    await copyFile(new URL('player/' + file, root), new URL('player/' + file, runtime));
}
for (const file of ['shaka-player.compiled.js', 'SHAKA-LICENSE.txt']) {
    await copyFile(new URL('website/assets/' + file, root), new URL('lib/' + file, runtime));
}

const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
// Local-file origins cannot read a sibling MP4 into a canvas. Embed the same
// bytes for offline previews so snapshots, Web Audio and shaders can use them.
const hero = {};
const playlists = {};
const stream = new URL('website/assets/hero-stream/', root);
for (const name of await readdir(stream)) {
    const bytes = await readFile(new URL(name, stream));
    hero[name] = bytes.toString('base64');
    if (!name.endsWith('.mp4')) continue;
    // The DASH and prefetch indexes must reference the exact same byte ranges.
    let box = 0;
    while (bytes.toString('ascii', box + 4, box + 8) !== 'sidx') {
        const size = bytes.readUInt32BE(box);
        if (size < 8) throw Error('Missing segment index: ' + name);
        box += size;
    }
    const wide = bytes[box + 8] === 1;
    const scale = bytes.readUInt32BE(box + 16);
    const first = wide ? Number(bytes.readBigUInt64BE(box + 28)) : bytes.readUInt32BE(box + 24);
    let offset = box + bytes.readUInt32BE(box) + first;
    let pos = box + (wide ? 38 : 30);
    const count = bytes.readUInt16BE(pos);
    pos += 2;
    const lines = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-PLAYLIST-TYPE:VOD'];
    let longest = 0;
    for (let i = 0; i < count; i++, pos += 12) {
        const size = bytes.readUInt32BE(pos);
        const duration = bytes.readUInt32BE(pos + 4) / scale;
        if (!duration || size > 0x7fffffff || offset + size > bytes.length) throw Error('Invalid segment index: ' + name);
        longest = Math.max(longest, duration);
        lines.push('#EXTINF:' + duration + ',', '#EXT-X-BYTERANGE:' + size + '@' + offset, name);
        offset += size;
    }
    lines.splice(2, 0, '#EXT-X-TARGETDURATION:' + Math.ceil(longest));
    playlists[name] = [...lines, '#EXT-X-ENDLIST'].join('\n');
}
await writeFile(new URL('hero-local.js', runtime),
    'globalThis.heroStreamFiles = ' + JSON.stringify(hero) + ';');
// A classic bundle also runs when a visitor opens demo.html directly from disk.
await build({
    entryPoints: [fileURLToPath(new URL('website/online-demo.js', root))],
    outfile: fileURLToPath(new URL('player/demo.js', runtime)),
    bundle: true,
    format: 'iife',
    define: { AETHVYR_VERSION: JSON.stringify(version), HERO_SEGMENT_INDEXES: JSON.stringify(playlists) },
    target: 'es2022',
});
await writeFile(new URL('player/index.html', runtime),
    '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=../../demo.html"><a href="../../demo.html">Open Hero in Aethvyr</a>');
