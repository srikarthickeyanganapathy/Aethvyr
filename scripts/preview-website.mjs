// Serve only the built website, including byte-range media requests used by DASH.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../website/', import.meta.url));
const files = new Map();
async function index(directory, prefix) {
    for (const item of await readdir(directory, { withFileTypes: true })) {
        const path = join(directory, item.name), route = prefix + '/' + item.name;
        if (item.isDirectory()) await index(path, route);
        else if (item.isFile()) files.set(route, path);
    }
}
await index(root, '');
files.set('/', files.get('/index.html'));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mpd': 'application/dash+xml',
    '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
    const path = files.get(req.url.split('?')[0]);
    if (!path) return res.writeHead(404).end();
    try {
        const { size } = await stat(path);
        const range = req.headers.range;
        const match = range && /^bytes=(\d+)-(\d*)$/.exec(range);
        const start = match ? Number(match[1]) : 0;
        const end = match?.[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
        if (range && (!match || start > end)) return res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end();
        const headers = { 'Content-Type': types[extname(path)] || 'application/octet-stream',
            'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
        if (range) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
        res.writeHead(range ? 206 : 200, headers);
        if (req.method === 'HEAD' || !size) return res.end();
        const body = createReadStream(path, { start, end });
        res.on('close', () => body.destroy());
        body.on('error', () => res.destroy()).pipe(res);
    } catch { res.writeHead(404).end(); }
});
server.listen(8734, '127.0.0.1', () => console.log('Aethvyr preview: http://127.0.0.1:8734/demo.html'));
