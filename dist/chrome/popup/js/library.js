/**
 * Velostream - Personal video library (popup/library.html, opened in a tab).
 *
 * Reads the per-video watch history (fs_history), the per-video bookmarks (fs_bm_<key>) and the
 * library's own data (fs_library: favorites + collections), all in storage.local. Nothing leaves
 * the device. Every render builds one markup string for the current view and swaps it in with
 * S.setHTML (sanitized, no innerHTML); clicks are handled by delegation on the view container.
 */
(function () {
    'use strict';

    const S = globalThis.VelostreamShared;
    const api = S.api;
    const $ = (id) => document.getElementById(id);

    const LIBRARY_KEY = 'fs_library';
    const BM_PREFIX = 'fs_bm_';
    const MAX_COLLECTIONS = 50;
    const MAX_KEYS = 500;
    const NAME_MAX = 60;
    const SERIES_STATUS = ['Watching', 'Completed', 'Plan to Watch', 'On Hold', 'Dropped'];
    const SERIES_PREFIX = 'fs_series_';
    const seriesStatuses = new Map();
    const expandedSeries = new Set();
    const CATEGORY_PREFIX = 'fs_category_';
    const classifications = new Map();
    let sourceSite = '';
    let queue = {};
    let artwork = false;
    const episodeEdits = new Map();
    const EDIT_PREFIX = 'fs_episode_edit_v1_';
    let stats = {};
    const VIEWS = {
        queue: { title:'Playback queue', empty:'Add videos from Recently watched or from an episode list.' },
        statistics: { title:'Watch statistics', empty:'' },
        local: { title: 'Local files', empty: 'No saved local files.' },
        offline: { title: 'Offline / Cached', empty: 'No cached downloads.' },
        anime: { title: 'Anime', empty: 'Anime appears here after you play it in Aethvyr.' },
        donghua: { title: 'Donghua', empty: 'Chinese animation appears here after you play it in Aethvyr.' },
        cartoon: { title: 'Cartoons', empty: 'Cartoons appear here after you play them in Aethvyr.' },
        education: { title: 'Educational', empty: 'Choose Educational under Edit category for a lecture or course.' },
        video: { title: 'Other videos', empty: 'Clips and unclassified titles appear here.' },
        series: { title: 'Series', empty: 'Series appear here as you watch episodes.' },
        movies: { title: 'Movies', empty: 'Movies appear here as you watch them.' },
        continue: { title: 'Continue watching', empty: 'Nothing in progress. Videos you stop partway through show up here so you can pick up where you left off.' },
        recent: { title: 'Recently watched', empty: 'No watch history yet. Play a video in Aethvyr and it appears here with its position.' },
        favorites: { title: 'Favorites', empty: 'No favorites yet. Select the star on any video to keep it here.' },
        collections: { title: 'Collections', empty: 'No collections yet. Create one above, then use “Collections” on any video to add it.' },
        bookmarked: { title: 'Bookmarked', empty: 'No bookmarks yet. While watching, add bookmarks from the player’s menu and they are listed here.' }
    };

    let settings = S.mergeSettings(null);
    let history = {};
    let library = { favorites: [], collections: [] };
    const bookmarks = new Map(); // history key -> [{t, label}]
    let view = 'recent';
    let query = '';
    let progress = '';
    let searchTimer = 0;
    let sort = 'recent';
    const openPanels = new Set(); // `${scope}|${key}|cols` / `${scope}|${key}|bms`
    let lastMarkup = '';
    let deviceEntries = [];
    const batchSelection = new Set();
    const transferSamples = new Map();
    let storageRemaining = null;
    let deviceStatus = '';
    let deviceRequest = 0;
    let renderTimer = 0;
    let uid = 0;

    // -------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------
    const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    const finite = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : 0);
    const has = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function fmtTime(sec) {
        sec = Math.max(0, Math.floor(sec || 0));
        const h = Math.floor(sec / 3600);
        const m = Math.floor(sec / 60) % 60;
        const s = sec % 60;
        const pad = n => String(n).padStart(2, '0');
        return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
    }

    function fmtAgo(ts) {
        if (!Number.isFinite(ts) || !ts) return 'earlier';
        const d = (Date.now() - ts) / 1000;
        if (d < 90) return 'just now';
        if (d < 3600) return `${Math.round(d / 60)} min ago`;
        if (d < 86400) return `${Math.round(d / 3600)} h ago`;
        const days = Math.round(d / 86400);
        return `${days} day${days === 1 ? '' : 's'} ago`;
    }

    const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || `${one}s`)}`;

    function hostOf(url) {
        try { return new URL(url).hostname.replace(/^www\./, ''); } catch (_) { return ''; }
    }

    /** Returns url only if it is a web page we may open in a tab (http/https). */
    function webUrl(url) {
        if (typeof url !== 'string' || !url || url.length > 4096) return null;
        try {
            const u = new URL(url);
            return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
        } catch (_) {
            return null;
        }
    }

    function timedLink(target, time, direct = false) {
        if (!target || !Number.isFinite(time) || time < 0) return target;
        const url = new URL(target);
        const t = Math.round(time * 1000) / 1000;
        if (direct) url.hash = 't=' + t;
        else {
            const separator = url.hash.startsWith('#/') && !url.hash.includes('?') ? '?' : url.hash ? '&' : '#';
            url.hash += separator + 'velostream-t=' + t;
        }
        return url.href;
    }

    function cleanName(v) {
        // eslint-disable-next-line no-control-regex
        return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim().slice(0, NAME_MAX);
    }

    function cleanTitle(v) {
        return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    }

    function announce(text) {
        const el = $('announcer');
        el.textContent = '';
        setTimeout(() => { el.textContent = text; }, 50);
    }

    let messageTimer = 0;
    function showMessage(text, ok) {
        const el = $('message');
        clearTimeout(messageTimer);
        if (!text) { el.hidden = true; return; }
        el.textContent = text;
        el.classList.toggle('ok', !!ok);
        el.hidden = false;
        if (ok) messageTimer = setTimeout(() => { el.hidden = true; }, 6000);
    }

    function newId() {
        return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    }

    // -------------------------------------------------------------------
    // Storage
    // -------------------------------------------------------------------
    async function loadBookmarks(keys) {
        const want = keys.filter(k => !bookmarks.has(k)).map(k => BM_PREFIX + k);
        if (!want.length) return;
        const res = await api.storage.local.get(want);
        for (const k of want) {
            const key = k.slice(BM_PREFIX.length);
            if (has(history, key) && !bookmarks.has(key)) setBookmarks(key, res[k]);
        }
    }

    function setBookmarks(key, list) {
        const clean = Array.isArray(list)
            ? list.filter(b => isPlainObject(b) && Number.isFinite(b.t) && b.t >= 0)
                .map(b => ({ t: b.t, label: String(b.label == null ? '' : b.label).slice(0, 120) }))
                .sort((a, b) => a.t - b.t).slice(0, 200)
            : [];
        bookmarks.set(key, clean);
    }

    function setHistory(raw) {
        history = Object.create(null);
        if (isPlainObject(raw)) for (const [k, e] of Object.entries(raw)) if (isPlainObject(e)) history[k] = e;
        for (const k of bookmarks.keys()) if (!has(history, k)) bookmarks.delete(k);
    }

    // Retry an edit if a sync merge or another window changed the library before commit.
    let writeChain = Promise.resolve();

    /** Apply a local edit to the current library, or return false to cancel it. */
    function commit(mutate) {
        const run = async () => {
            for (let attempt = 0; attempt < 3; attempt++) {
                const res = await api.storage.local.get(LIBRARY_KEY);
                const base = S.sanitizeLibrary(res[LIBRARY_KEY]);
                const next = structuredClone(base);
                if (mutate(next) === false) return false;
                const result = await api.runtime.sendMessage({ action: 'LIBRARY_WRITE', base, library: next });
                if (result?.conflict) continue;
                if (!result?.ok) throw new Error(result?.error || 'Could not save the library.');
                library = S.sanitizeLibrary(result.library);
                render();
                return true;
            }
            throw new Error('The library changed while saving. Try again.');
        };
        writeChain = writeChain.then(run, run);
        return writeChain.catch((err) => {
            showMessage(`Could not save: ${(err && err.message) || err}`);
            return false;
        });
    }

    // -------------------------------------------------------------------
    // Model
    // -------------------------------------------------------------------
    function buildItems() {
        const fav = new Set(library.favorites);
        const items = [];
        for (const [key, e] of Object.entries(history)) {
            const t = Math.max(0, finite(e.t));
            const d = Math.max(0, finite(e.d));
            const page = webUrl(e.page);
            const direct = webUrl(e.url);
            const target = page || direct;
            const storedMeta = e.pageMeta || {};
            const inferred = S.classifyLibraryMedia({ ...storedMeta, pageUrl: page, title: storedMeta.showTitle || e.title });
            const meta = { ...storedMeta, ...inferred, season: storedMeta.season ?? inferred.season, episode: storedMeta.episode ?? inferred.episode };
            const categoryKey = page || key;
            const manual = classifications.get(categoryKey);
            if (['series','movie','video'].includes(manual)) meta.kind = manual;
            if (['anime','donghua','cartoon'].includes(manual)) meta.medium = manual;
            Object.assign(meta, episodeEdits.get(key));
            const category = manual === 'education' ? manual : meta.medium || meta.kind;
            const episodic = meta.kind === 'series';
            const host = hostOf(webUrl(e.page) || e.url) || hostOf(e.url);
            const title = cleanTitle(e.title);
            const done = !!e.done && !(key.length <= 8 && d > 0 && d <= 20 && t / d < 0.8);
            const pct = done ? 100 : d ? Math.min(100, Math.round((t / d) * 100)) : 0;
            items.push({
                key, t, d, done, pct, target, page, direct, host, meta, categoryKey, category, episodic,
                title: title || host || 'Untitled video',
                updatedAt: finite(e.updatedAt),
                bms: bookmarks.get(key) || [],
                fav: fav.has(key),
                inProgress: t > 0 && d > 0 && t < d && !done
            });
        }
        return items;
    }

    const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

    function sortItems(list) {
        const byRecent = (a, b) => b.updatedAt - a.updatedAt;
        if (sort === 'oldest') return list.sort((a, b) => byRecent(b, a));
        if (sort === 'title') return list.sort((a, b) => collator.compare(a.title, b.title) || byRecent(a, b));
        if (sort === 'progress') return list.sort((a, b) => b.pct - a.pct || byRecent(a, b));
        return list.sort(byRecent);
    }

    // -------------------------------------------------------------------
    // Markup
    // -------------------------------------------------------------------
    const ICON = {
        star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.8 2.5 5.1 5.6.8-4.05 3.95.95 5.6L12 16.6l-5 2.65.95-5.6L3.9 9.7l5.6-.8z"/></svg>',
        folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h4l2 2h7A1.5 1.5 0 0 1 20 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/></svg>',
        bookmark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5h10v15l-5-3.5-5 3.5z"/></svg>',
        trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12.5h8L17 7"/></svg>',
        minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M8.5 12h7"/></svg>',
        open: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" d="M7.5 5.2v13.6a.9.9 0 0 0 1.37.77l10.9-6.8a.9.9 0 0 0 0-1.54l-10.9-6.8a.9.9 0 0 0-1.37.77z"/></svg>',
        chevron: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 10 4 4 4-4"/></svg>'
    };

    /** data-* attributes shared by every control of a card, used to restore focus after a render. */
    function ctl(action, scope, key, extra) {
        let s = `data-action="${action}" data-scope="${esc(scope)}" data-key="${esc(key)}"`;
        if (extra) for (const [k, v] of Object.entries(extra)) s += ` data-${k}="${esc(v)}"`;
        return s;
    }

    function countCategory(items, category) {
        const subset = items.filter(i => i.category === category);
        return seriesGroups(subset).size + subset.filter(i => !i.episodic).length;
    }

    function seriesGroups(items) {
        const groups = new Map();
        for (const item of items) {
            if (!item.episodic) continue;
            const title = item.meta.showTitle || item.title;
            const key = SERIES_PREFIX + (webUrl(item.meta.seriesIdentity) || JSON.stringify([item.host, title.toLocaleLowerCase()]));
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(item);
        }
        return groups;
    }

    function coverMarkup(item, poster = webUrl(item.meta.poster)) {
        const label = S.LIBRARY_TYPES[item.category];
        const format = item.meta.medium && item.meta.kind !== 'video' && item.category === item.meta.medium ? S.LIBRARY_TYPES[item.meta.kind] : '';
        return `<div class="library-cover" data-category="${esc(item.category)}">
            ${artwork && poster ? `<img src="${esc(poster)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
            <span class="library-type">${esc(label)}${format ? ' · ' + esc(format) : ''}</span>
        </div>`;
    }

    function categoryControl(item) {
        const manual = classifications.get(item.categoryKey);
        return `<label class="category-control"><span>Category</span><select data-category-key="${esc(item.categoryKey)}" aria-label="Category for ${esc(item.title)}">
            <option value="">Auto (${esc(S.LIBRARY_TYPES[item.meta.medium || item.meta.kind])})</option>
            ${Object.entries(S.LIBRARY_TYPES).map(([value, label]) => `<option value="${value}"${manual === value ? ' selected' : ''}>${label}</option>`).join('')}
        </select></label>
        <form data-episode-edit="${esc(item.key)}">
        <label>Format<select name="kind">${['video','movie','series'].map(k => `<option value="${k}"${item.meta.kind === k ? ' selected' : ''}>${esc(S.LIBRARY_TYPES[k])}</option>`).join('')}</select></label>
        <label>Medium<select name="medium">${['','anime','donghua','cartoon'].map(k => `<option value="${k}"${item.meta.medium === k ? ' selected' : ''}>${esc(S.LIBRARY_TYPES[k] || 'Unspecified')}</option>`).join('')}</select></label>
        <label>Series title<input name="showTitle" maxlength="180" value="${esc(item.meta.showTitle || '')}"></label>
        <label>Season<input name="season" type="number" min="0" max="999" value="${esc(item.meta.season ?? '')}"></label>
        <label>Episode<input name="episode" type="number" min="0" max="99999" step="any" value="${esc(item.meta.episode ?? '')}"></label>
        <button class="btn small">Save episode details</button><button class="btn small" type="button" ${ctl('episode-reset','main',item.key)}>Use detected details</button></form>`;
    }

    function websiteLink(item) {
        if (!item.page) return '<span class="muted">Website link unavailable</span>';
        return `<a class="website-link" href="${esc(item.page)}" target="_blank" rel="noopener noreferrer">Website Link · ${esc(item.meta.siteName || item.host || 'Website')}</a>`;
    }

    function resumeLink(item, scope = 'main') {
        if (!item.target) return '';
        const t = !item.done && item.t > 0 ? item.t : null;
        const url = timedLink(item.target, t, !item.page);
        return `<a class="btn small btn-primary vc-open" href="${esc(url)}" target="_blank" rel="noopener noreferrer" ${ctl('open', scope, item.key)}>${ICON.open}${item.page ? 'Resume' : 'Direct stream'}</a>`;
    }

    function seriesCard(key, episodes) {
        const recent = episodes.reduce((a, b) => a.updatedAt > b.updatedAt ? a : b);
        const poster = webUrl(recent.meta.poster) || episodes.map(e => webUrl(e.meta.poster)).find(Boolean);
        const status = seriesStatuses.get(key) || 'Watching';
        const unique = new Map();
        for (const episode of [...episodes].sort((a, b) => a.updatedAt - b.updatedAt)) {
            const id = episode.meta.episode == null || episode.meta.season == null ? episode.page || episode.key : `${episode.meta.season ?? 'unknown'}:${episode.meta.episode}`;
            const watched = episode.done || unique.get(id)?.done;
            unique.set(id, { ...episode, done: watched });
        }
        const episodeList = [...unique.values()].sort((a, b) => (a.meta.season ?? 1) - (b.meta.season ?? 1) ||
            (a.meta.episode ?? Infinity) - (b.meta.episode ?? Infinity) || a.updatedAt - b.updatedAt);
        const seasons = new Map();
        for (const episode of episodeList) {
            const season = episode.meta.season;
            if (!seasons.has(season)) seasons.set(season, []);
            seasons.get(season).push(episode);
        }
        const label = episode => episode.meta.episode == null ? episode.title :
            `${episode.meta.season != null ? 'S' + episode.meta.season + ' · ' : ''}Ep ${episode.meta.episode}`;
        return `<li class="card vcard">
            ${coverMarkup(recent, poster)}
            <h3 class="vc-title">${esc(recent.meta.showTitle || recent.title)}</h3>
            <p class="meta vc-meta">${websiteLink(recent)}</p>
            <p class="meta vc-meta">${esc(label(recent))} · ${fmtTime(recent.t)} · ${episodeList.filter(e => e.done).length}/${episodeList.length} watched</p>
            <div class="vc-actions">${resumeLink(recent)}
                <select aria-label="Watch status" data-series-status="${esc(key)}">${SERIES_STATUS.map(s => `<option${s === status ? ' selected' : ''}>${s}</option>`).join('')}</select>
            </div>
            <details data-series="${esc(key)}"${expandedSeries.has(key) ? ' open' : ''}>
                <summary>Episodes (${episodeList.length})</summary>
                ${[...seasons].map(([season,rows]) => `<h4>${season == null ? 'Season unknown' : season === 0 ? 'Specials' : 'Season ' + esc(season)}</h4><ol class="series-episodes">${rows.map(e => `<li><strong>${esc(label(e))}</strong> · ${fmtTime(e.t)}${e.done ? ' · Watched' : ''}
                    <div class="vc-actions">${websiteLink(e)} ${resumeLink(e)} <button class="btn small" ${ctl('queue-add','main',e.key)}>Add to queue</button></div>${e.bms.length ? '<p>' + esc(plural(e.bms.length,'bookmark')) + '</p>' : ''}<details><summary>Edit episode</summary>${categoryControl(e)}</details></li>`).join('')}</ol>`).join('')}
            </details>
        </li>`;
    }

    function cardMarkup(item, scope, level, collection) {
        const n = ++uid;
        const title = item.title;
        const t = esc(title);
        const colsOpen = openPanels.has(`${scope}|${item.key}|cols`);
        const bmsOpen = item.bms.length > 0 && openPanels.has(`${scope}|${item.key}|bms`);
        const timeText = item.d ? `${fmtTime(item.t)} / ${fmtTime(item.d)}` : fmtTime(item.t);
        const status = item.done ? 'Finished' : `${item.pct}%`;
        const valueText = item.done ? 'Finished' : item.d ? `${item.pct}% watched, ${fmtTime(item.t)} of ${fmtTime(item.d)}` : `${fmtTime(item.t)} watched, length unknown`;
        const memberOf = library.collections.filter(c => c.keys.includes(item.key));

        const open = resumeLink(item, scope);

        let colsPanel = '';
        if (colsOpen) {
            const boxes = library.collections.length
                ? library.collections.map(c => `<label class="lib-check"><input type="checkbox" ${ctl('toggle-col', scope, item.key, { col: c.id })}${c.keys.includes(item.key) ? ' checked' : ''}><span>${esc(c.name)}</span></label>`).join('')
                : '<p class="muted">No collections yet.</p>';
            colsPanel = `<fieldset class="vc-panel" id="p${n}c"><legend class="sr-only">Collections for ${t}</legend>${boxes}
                <button type="button" class="btn small btn-quiet" ${ctl('new-col-for', scope, item.key)}>+ New collection…</button></fieldset>`;
        }

        let bmsPanel = '';
        if (bmsOpen) {
            const rows = item.bms.map((b, i) => {
                const label = esc(b.label || `Bookmark ${i + 1}`);
                return item.target
                    ? `<li><a class="bm-link" href="${esc(timedLink(item.target, b.t, !item.page))}" target="_blank" rel="noopener noreferrer" ${ctl('bm-open', scope, item.key, { i })} aria-label="${esc(fmtTime(b.t))}, ${label}: open ${item.page ? 'website' : 'direct stream'} at this time"><span class="num bm-t">${fmtTime(b.t)}</span><span class="bm-label">${label}</span></a></li>`
                    : `<li><span class="bm-link is-static"><span class="num bm-t">${fmtTime(b.t)}</span><span class="bm-label">${label}</span></span></li>`;
            }).join('');
            bmsPanel = `<div class="vc-panel" id="p${n}b"><p class="muted vc-note">Bookmarks open the website and start Aethvyr at the saved time.</p><ol class="bm-list" aria-label="Bookmarks in ${t}">${rows}</ol></div>`;
        }

        const colNote = memberOf.length ? ` · <span class="vc-cols">${esc(memberOf.map(c => c.name).join(', '))}</span>` : '';
        return `<li class="card vcard${item.fav ? ' is-fav' : ''}">
            ${coverMarkup(item)}
            <h${level} class="vc-title name" title="${t}">${t}</h${level}>
            <p class="meta vc-meta">${websiteLink(item)}${colNote}</p>
            <p class="meta num vc-meta">${timeText} · Watched ${esc(fmtAgo(item.updatedAt))}${item.bms.length ? ` · ${plural(item.bms.length, 'bookmark')}` : ''}</p>
            <div class="vc-progress">
                <div class="bar" role="progressbar" aria-label="Progress of ${t}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${item.pct}" aria-valuetext="${esc(valueText)}"><i style="width:${item.pct}%"></i></div>
                <span class="num vc-pct" aria-hidden="true">${status}</span>
            </div>
            <div class="vc-actions">
                ${open}
                ${item.target ? `<button class="btn small" ${ctl('queue-add',scope,item.key)}>Add to queue</button><button class="btn small" ${ctl('queue-first',scope,item.key)}>Play next</button>` : ''}
                <button type="button" class="icon-btn vc-star" ${ctl('star', scope, item.key)} aria-pressed="${item.fav}" aria-label="Favorite ${t}">${ICON.star}</button>
                <button type="button" class="btn small btn-quiet vc-toggle" ${ctl('cols', scope, item.key)} aria-expanded="${colsOpen}"${colsOpen ? ` aria-controls="p${n}c"` : ''} aria-label="Collections for ${t}">${ICON.folder}<span class="vc-tlabel">Collections</span>${ICON.chevron}</button>
                ${item.bms.length ? `<button type="button" class="btn small btn-quiet vc-toggle" ${ctl('bms', scope, item.key)} aria-expanded="${bmsOpen}"${bmsOpen ? ` aria-controls="p${n}b"` : ''} aria-label="${plural(item.bms.length, 'bookmark')} in ${t}">${ICON.bookmark}<span class="num">${item.bms.length}</span>${ICON.chevron}</button>` : ''}
                <span class="vc-spacer"></span>
                ${collection
                    // Inside a collection the "remove" action takes it out of the collection; removing
                    // from history stays available in the other views.
                    ? `<button type="button" class="icon-btn vc-remove" ${ctl('uncollect', scope, item.key, { col: collection.id })} aria-label="Remove ${t} from the collection ${esc(collection.name)}" title="Remove from collection">${ICON.minus}</button>`
                    : `<button type="button" class="icon-btn vc-remove" ${ctl('remove', scope, item.key)} aria-label="Remove ${t} from history" title="Remove from history">${ICON.trash}</button>`}
            </div>
            <details class="card-corrections"><summary>Edit category</summary>${categoryControl(item)}</details>
            ${colsPanel}${bmsPanel}
        </li>`;
    }

    function listMarkup(items, scope, level, collection) {
        return `<ul class="lib-grid">${items.map(it => cardMarkup(it, scope, level, collection)).join('')}</ul>`;
    }

    function emptyMarkup(text, searching) {
        return `<div class="card lib-empty"><p class="muted">${esc(text)}</p>${searching ? '<button type="button" class="btn small" data-action="clear-search" data-scope="" data-key="">Clear filters</button>' : ''}</div>`;
    }

    // -------------------------------------------------------------------
    // Render
    // -------------------------------------------------------------------
    function scheduleRender(delay) {
        clearTimeout(renderTimer);
        renderTimer = setTimeout(render, delay == null ? 150 : delay);
    }

    function clearFilters() {
        clearTimeout(searchTimer);
        $('search').value = query = '';
        $('source-site').value = sourceSite = '';
        $('watch-progress').value = progress = '';
        render();
        $('search').focus();
        announce('Filters cleared');
    }

    function render() {
        clearTimeout(renderTimer);
        uid = 0;
        const deviceView = view === 'local' || view === 'offline';
        document.querySelector('.lib-toolbar').hidden = deviceView || ['queue','statistics'].includes(view);
        const items = buildItems();
        const sources = [...new Set(items.map(i => i.host).filter(Boolean))].sort(collator.compare);
        if (sourceSite && !sources.includes(sourceSite)) sourceSite = '';
        const siteControl = $('source-site');
        const siteSignature = sources.join(' ');
        if (siteControl.dataset.sources !== siteSignature) {
            siteControl.replaceChildren(new Option('All websites', ''), ...sources.map(host => new Option(host, host)));
            siteControl.dataset.sources = siteSignature;
        }
        siteControl.value = sourceSite;
        const byKey = new Map(items.map(i => [i.key, i]));
        const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
        const matches = item => S.matchesLibraryItem(item, tokens, sourceSite, progress);
        const filtering = !!(tokens.length || sourceSite || progress);
        $('reset-filters').hidden = !filtering;
        const groups = seriesGroups(items);
        const counts = {
            series: groups.size,
            education: items.filter(i => i.category === 'education').length,
            anime: countCategory(items, 'anime'),
            donghua: countCategory(items, 'donghua'),
            cartoon: countCategory(items, 'cartoon'),
            video: items.filter(i => i.category === 'video').length,
            movies: items.filter(i => i.meta.kind === 'movie').length,
            continue: items.filter(i => i.inProgress).length,
            recent: items.length,
            favorites: items.filter(i => i.fav).length,
            collections: library.collections.length,
            bookmarked: items.filter(i => i.bms.length).length
        };
        for (const [k, v] of Object.entries(counts)) {
            const el = document.querySelector(`[data-count="${k}"]`);
            if (el.textContent !== String(v)) el.textContent = String(v);
        }
        const summary = items.length
            ? `${plural(items.length, 'video')} · ${counts.continue} in progress · ${plural(counts.favorites, 'favorite')} · ${plural(counts.collections, 'collection')} · ${counts.bookmarked} with bookmarks`
            : 'Your library is empty.';
        if ($('summary').textContent !== summary) $('summary').textContent = summary;
        if (deviceView) {
            $('new-collection').hidden = true;
            renderDeviceItems();
            return;
        }

        let markup;
        let countText;
        $('new-collection').hidden = view !== 'collections';
        if (view === 'queue') {
            const rows = (queue.keys || []).map(key=>byKey.get(key)).filter(Boolean);
            const button = (op,text,key='',disabled=false) => `<button class="btn small" ${ctl('queue-'+op,'queue',key)} ${disabled?'disabled':''}>${text}</button>`;
            markup = `<div class="vc-actions">${button('clear','Clear queue','',!rows.length)} ${button('restore','Restore previous queue','',!queue.previous?.length)} ${button('shuffle','Shuffle','',rows.length<2)} ${button('repeat','Repeat: '+(queue.repeat?'on':'off'))} ${button('autoplay','Autoplay countdown: '+(queue.autoplay?'on':'off'))}</div>` +
                (rows.length ? '<ol>'+rows.map((item,i)=>`<li class="card"><strong>${esc(item.title)}</strong><div class="vc-actions">${button('start','Play',item.key)} ${button('up','Move up',item.key,!i)} ${button('down','Move down',item.key,i===rows.length-1)} ${button('remove','Remove',item.key)}</div></li>`).join('')+'</ol>' : emptyMarkup(VIEWS.queue.empty));
            countText = plural(rows.length,'video');
        } else if (view === 'statistics') {
            const recent = days => Object.entries(stats.days || {}).filter(([date])=>date>=new Date(Date.now()-(days-1)*86400000).toISOString().slice(0,10)).reduce((sum,[,n])=>sum+n,0);
            const categories = Object.entries(stats.categories || {}).sort((a,b)=>b[1]-a[1]).map(([k,v])=>esc(k)+' '+fmtTime(v)).join(', ');
            markup = `<div class="card"><p>Watch time is recorded on this device during full-player playback.</p><button class="btn small" data-action="stats-toggle">${stats.enabled?'Disable':'Enable'} statistics</button>
                <button class="btn small" data-action="stats-clear">Delete statistics</button><dl><dt>Total watch time</dt><dd>${fmtTime(stats.seconds || 0)}</dd><dt>Last 7 days / 30 days</dt><dd>${fmtTime(recent(7))} / ${fmtTime(recent(30))}</dd><dt>Average session</dt><dd>${fmtTime((stats.seconds||0)/(stats.sessions||1))}</dd><dt>Completed episodes / movies</dt><dd>${stats.episodes||0} / ${stats.movies||0}</dd><dt>Most watched categories</dt><dd>${categories || 'No activity yet'}</dd></dl></div>`;
            countText = stats.enabled ? 'Recording locally' : 'Off';
        } else if (['series', 'anime', 'donghua', 'cartoon'].includes(view)) {
            const shelves = [...groups].map(([key, list]) => [key, list.filter(i => view === 'series' || i.category === view)]).filter(([, list]) => list.length)
                .map(([key, list]) => ({ ...list.reduce((a, b) => a.updatedAt > b.updatedAt ? a : b), groupKey: key, list }));
            const singles = items.filter(i => i.category === view && !i.episodic);
            const shown = sortItems([...shelves, ...singles].filter(i => i.list ? i.list.some(matches) : matches(i)));
            markup = shown.length ? `<ul class="lib-grid">${shown.map(i => i.list ? seriesCard(i.groupKey, i.list) : cardMarkup(i, 'main', 3, null)).join('')}</ul>` :
                emptyMarkup(filtering ? 'No titles match these filters.' : VIEWS[view].empty, filtering);
            countText = plural(shown.length, 'title');
        } else if (view === 'collections') {
            if (!library.collections.length) {
                markup = emptyMarkup(VIEWS.collections.empty);
                countText = '';
            } else {
                let shown = 0;
                markup = library.collections.map((c, ci) => {
                    const all = c.keys.map(k => byKey.get(k)).filter(Boolean);
                    const list = sortItems(all.filter(matches));
                    shown += list.length;
                    const body = list.length
                        ? listMarkup(list, c.id, 4, c)
                        : `<p class="muted lib-col-empty">${all.length ? 'No videos in this collection match these filters.' : 'Empty. Open “Collections” on any video to add it here.'}</p>`;
                    return `<section class="lib-collection" aria-labelledby="col-h-${ci}">
                        <div class="lib-col-head">
                            <h3 id="col-h-${ci}" class="lib-col-title"><span class="ellipsis">${esc(c.name)}</span> <span class="count num">${plural(all.length, 'video')}</span></h3>
                            <div class="head-actions">
                                <button type="button" class="btn small btn-quiet" data-action="rename-col" data-scope="${esc(c.id)}" data-key="" data-col="${esc(c.id)}" aria-label="Rename the collection ${esc(c.name)}">Rename</button>
                                <button type="button" class="btn small btn-quiet lib-danger-text" data-action="delete-col" data-scope="${esc(c.id)}" data-key="" data-col="${esc(c.id)}" aria-label="Delete the collection ${esc(c.name)}">Delete</button>
                            </div>
                        </div>
                        ${body}
                    </section>`;
                }).join('');
                countText = `${plural(library.collections.length, 'collection')}${filtering ? ` · ${plural(shown, 'match', 'matches')}` : ''}`;
            }
        } else {
            const base = items.filter(i => view === 'continue' ? i.inProgress : view === 'favorites' ? i.fav : view === 'bookmarked' ? i.bms.length > 0 : view === 'movies' ? i.meta.kind === 'movie' : view === 'education' ? i.category === 'education' : view === 'video' ? i.category === 'video' : true);
            const list = sortItems(base.filter(matches));
            if (!base.length) markup = emptyMarkup(VIEWS[view].empty);
            else if (!list.length) markup = emptyMarkup(`No videos here match “${query.trim()}”.`, true);
            else markup = listMarkup(list, 'main', 3, null);
            countText = filtering ? `${list.length} of ${plural(base.length, 'video')} match` : plural(base.length, 'video');
        }
        if ($('result-count').textContent !== countText) $('result-count').textContent = countText;
        if ($('view-title').textContent !== VIEWS[view].title) $('view-title').textContent = VIEWS[view].title;
        if (markup === lastMarkup) return;
        lastMarkup = markup;

        const container = $('view');
        const focus = focusDescriptor(document.activeElement);
        const y = window.scrollY;
        S.setHTML(container, markup);
        // A live update can drop the focused card from this view (e.g. it finished playing):
        // keep keyboard users inside the main region instead of on <body>.
        if (focus) restoreFocus(focus, $('main'), true);
        if (window.scrollY !== y) window.scrollTo(0, y);
    }

    function focusDescriptor(el) {
        if (!el || !$('view').contains(el) || !el.dataset || !el.dataset.action) return null;
        const { action, scope, key, col, i } = el.dataset;
        return { action, scope, key, col, i };
    }

    function selectorFor(d) {
        let sel = `[data-action="${CSS.escape(d.action)}"][data-scope="${CSS.escape(d.scope || '')}"][data-key="${CSS.escape(d.key || '')}"]`;
        if (d.col) sel += `[data-col="${CSS.escape(d.col)}"]`;
        if (d.i != null) sel += `[data-i="${CSS.escape(String(d.i))}"]`;
        return sel;
    }

    /** Focus the control matching descriptor d (else fallback). quiet: keep the scroll position. */
    function restoreFocus(d, fallback, quiet) {
        const el = $('view').querySelector(selectorFor(d));
        const target = el || fallback;
        if (target && document.activeElement !== target) target.focus({ preventScroll: !!quiet });
        return !!el;
    }

    // -------------------------------------------------------------------
    // Dialog (confirm / name)
    // -------------------------------------------------------------------
    function ask(opts) {
        const dlg = $('dialog');
        if (typeof dlg.showModal !== 'function') {
            // Very old engines: native prompts keep the flow usable.
            if (opts.name !== undefined) {
                const v = window.prompt(opts.title, opts.name);
                const err = v == null ? null : opts.validate(cleanName(v));
                if (err) showMessage(err);
                return Promise.resolve({ ok: v != null && !err, name: cleanName(v), checked: false });
            }
            return Promise.resolve({ ok: window.confirm(`${opts.title}\n\n${opts.text || ''}`), checked: false });
        }
        const returnTo = document.activeElement;
        $('dialog-title').textContent = opts.title;
        $('dialog-text').textContent = opts.text || '';
        $('dialog-text').hidden = !opts.text;
        $('dialog-ok').textContent = opts.okLabel || 'OK';
        $('dialog-ok').classList.toggle('btn-danger', !!opts.danger);
        $('dialog-ok').classList.toggle('btn-primary', !opts.danger);
        const nameField = $('dialog-name-field');
        const input = $('dialog-name');
        const error = $('dialog-error');
        nameField.hidden = opts.name === undefined;
        input.value = opts.name || '';
        error.hidden = true;
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
        $('dialog-check-field').hidden = !opts.check;
        $('dialog-check').checked = false;
        $('dialog-check-label').textContent = opts.check || '';
        dlg.returnValue = '';
        return new Promise((resolve) => {
            $('dialog-form').onsubmit = (e) => {
                if (opts.name === undefined) return;
                const msg = opts.validate(cleanName(input.value));
                if (msg) {
                    e.preventDefault();
                    error.textContent = msg;
                    error.hidden = false;
                    input.setAttribute('aria-invalid', 'true');
                    input.setAttribute('aria-describedby', 'dialog-error');
                    input.focus();
                }
            };
            $('dialog-cancel').onclick = () => dlg.close('');
            dlg.onclose = () => {
                dlg.onclose = null;
                const ok = dlg.returnValue === 'ok';
                resolve({ ok, name: cleanName(input.value), checked: $('dialog-check').checked, returnTo });
                if (returnTo && returnTo.isConnected) returnTo.focus();
            };
            dlg.showModal();
            if (opts.name !== undefined) { input.focus(); input.select(); } else if (opts.danger) $('dialog-cancel').focus();
            else $('dialog-ok').focus();
        });
    }

    function nameValidator(exceptId) {
        return (name) => {
            if (!name) return 'Enter a name.';
            const clash = library.collections.find(c => c.id !== exceptId && c.name.toLowerCase() === name.toLowerCase());
            return clash ? `A collection named “${clash.name}” already exists.` : '';
        };
    }

    // -------------------------------------------------------------------
    // Actions
    // -------------------------------------------------------------------
    const titleOf = (key) => {
        const e = history[key];
        if (!e) return 'this video';
        return cleanTitle(e.title) || hostOf(webUrl(e.page) || e.url) || 'this video';
    };
    const collectionById = (id) => library.collections.find(c => c.id === id);

    function toggleFavorite(key) {
        const title = titleOf(key);
        let nowFav = false;
        commit((lib) => {
            const i = lib.favorites.indexOf(key);
            if (i >= 0) lib.favorites.splice(i, 1);
            else {
                if (lib.favorites.length >= MAX_KEYS) { showMessage(`You can keep up to ${MAX_KEYS} favorites.`); return false; }
                lib.favorites.unshift(key);
                nowFav = true;
            }
        }).then(ok => { if (ok) announce(nowFav ? `Added ${title} to favorites` : `Removed ${title} from favorites`); });
    }

    function setMembership(colId, key, member) {
        const title = titleOf(key);
        const c = collectionById(colId);
        const name = c ? c.name : 'the collection';
        commit((lib) => {
            const col = lib.collections.find(x => x.id === colId);
            if (!col) return false;
            const i = col.keys.indexOf(key);
            if (member && i < 0) {
                if (col.keys.length >= MAX_KEYS) { showMessage(`“${col.name}” is full (${MAX_KEYS} videos).`); return false; }
                col.keys.unshift(key);
            } else if (!member && i >= 0) col.keys.splice(i, 1);
            else return false;
        }).then(ok => { if (ok) announce(member ? `Added ${title} to ${name}` : `Removed ${title} from ${name}`); });
    }

    async function createCollection(name, firstKey) {
        let created = null;
        const ok = await commit((lib) => {
            if (lib.collections.length >= MAX_COLLECTIONS) { showMessage(`You can have up to ${MAX_COLLECTIONS} collections. Delete one first.`); return false; }
            if (lib.collections.some(c => c.name.toLowerCase() === name.toLowerCase())) { showMessage(`A collection named “${name}” already exists.`); return false; }
            created = { id: newId(), name, keys: firstKey ? [firstKey] : [], createdAt: Date.now() };
            lib.collections.push(created);
        });
        return ok ? created : null;
    }

    /** Returns the data-* descriptor of the same control on the neighbouring card, for focus. */
    function neighbourDescriptor(el, action) {
        const li = el.closest('li.vcard');
        const next = li && (li.nextElementSibling || li.previousElementSibling);
        const ctlEl = next && next.querySelector(`[data-action="${action}"]`);
        return ctlEl ? focusDescriptor(ctlEl) : null;
    }

    async function removeFromHistory(el, key) {
        const title = titleOf(key);
        const desc = focusDescriptor(el);
        const n = (bookmarks.get(key) || []).length;
        const res = await ask({
            title: `Remove “${title}” from history?`,
            text: 'Its saved position, favorite and collection entries are removed. You cannot undo this.',
            check: n ? `Also delete its ${plural(n, 'bookmark')}` : '',
            okLabel: 'Remove',
            danger: true
        });
        if (!res.ok) return;
        // A live update may have re-rendered the list while the dialog was open.
        const live = (desc && $('view').querySelector(selectorFor(desc))) || el;
        const next = live.isConnected ? neighbourDescriptor(live, 'remove') : null;
        const result = await api.runtime.sendMessage({ action: 'HISTORY_REMOVE', key, removeBookmarks: res.checked }).catch(() => null);
        if (!result?.ok) { showMessage(result?.error || 'Could not remove history.'); return; }
        library = S.sanitizeLibrary(result.library);
        setHistory(result.history);
        render();
        openPanels.forEach(p => { if (p.split('|')[1] === key) openPanels.delete(p); });
        if (!next || !restoreFocus(next)) $('main').focus();
        announce(`Removed ${title} from history${res.checked ? ' with its bookmarks' : ''}`);
    }

    async function onViewClick(e) {
        const el = e.target.closest('[data-action]');
        if (!el || !$('view').contains(el)) return;
        const { action, key, scope, col } = el.dataset;
        if (action.startsWith('queue-') || action.startsWith('stats-')) {
            const [group,op] = action.split('-');
            if (group === 'stats' && op === 'clear' && !(await ask({title:'Delete watch statistics?',text:'This clears recorded activity and turns recording off.',okLabel:'Delete',danger:true})).ok) return;
            if (op === 'start') {
                const item = history[key];
                if (!item) return;
                const result = await api.runtime.sendMessage({action:'LIBRARY_RESUME',page:webUrl(item.page)||webUrl(item.url),streamUrl:webUrl(item.url),time:item.done?0:item.t});
                if (!result?.ok) { showMessage(result?.error || 'Could not open video.'); return; }
            }
            const result = await api.runtime.sendMessage({action:group==='queue'?'WATCH_QUEUE':'WATCH_STATS',op:op==='start'?'played':op,key}).catch(()=>null);
            if (!result?.ok) showMessage(result?.error || 'Could not save this change.');
            else announce(group==='queue'?'Playback queue updated':'Watch statistics updated');
            return;
        }
        if (action === 'episode-reset') {
            await api.storage.local.remove(EDIT_PREFIX + key);
            return;
        }
        switch (action) {
            case 'star': toggleFavorite(key); break;
            case 'remove': await removeFromHistory(el, key); break;
            case 'cols':
            case 'bms': {
                const id = `${scope}|${key}|${action}`;
                const opening = !openPanels.has(id);
                if (opening) openPanels.add(id); else openPanels.delete(id);
                render();
                break;
            }
            case 'uncollect': {
                const next = neighbourDescriptor(el, 'uncollect');
                setMembership(col, key, false);
                await writeChain;
                if (!next || !restoreFocus(next)) {
                    const rename = $('view').querySelector(`[data-action="rename-col"][data-col="${CSS.escape(col)}"]`);
                    (rename || $('main')).focus();
                }
                break;
            }
            case 'new-col-for': {
                const res = await ask({ title: 'New collection', text: `“${titleOf(key)}” will be added to it.`, name: '', okLabel: 'Create', validate: nameValidator(null) });
                if (!res.ok) return;
                const c = await createCollection(res.name, key);
                if (c) announce(`Created ${c.name} and added ${titleOf(key)}`);
                break;
            }
            case 'rename-col': {
                const c = collectionById(col);
                if (!c) return;
                const res = await ask({ title: 'Rename collection', name: c.name, okLabel: 'Rename', validate: nameValidator(c.id) });
                if (!res.ok || res.name === c.name) return;
                const ok = await commit((lib) => {
                    const x = lib.collections.find(y => y.id === col);
                    if (!x) return false;
                    x.name = res.name;
                });
                if (ok) {
                    restoreFocus({ action: 'rename-col', scope: col, key: '', col });
                    announce(`Renamed to ${res.name}`);
                }
                break;
            }
            case 'delete-col': {
                const c = collectionById(col);
                if (!c) return;
                const res = await ask({ title: `Delete the collection “${c.name}”?`, text: 'The videos stay in your history; only the collection is removed.', okLabel: 'Delete', danger: true });
                if (!res.ok) return;
                const idx = library.collections.findIndex(x => x.id === col);
                const ok = await commit((lib) => {
                    const i = lib.collections.findIndex(x => x.id === col);
                    if (i < 0) return false;
                    lib.collections.splice(i, 1);
                });
                if (!ok) return;
                const neighbour = library.collections[Math.min(idx, library.collections.length - 1)];
                if (!neighbour || !restoreFocus({ action: 'delete-col', scope: neighbour.id, key: '', col: neighbour.id })) $('new-collection-name').focus();
                announce(`Deleted the collection ${c.name}`);
                break;
            }
            case 'clear-search':
                clearFilters();
                break;
            case 'open':
            case 'bm-open': {
                if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) break;
                const entry = history[key];
                if (!webUrl(entry?.page)) break;
                e.preventDefault();
                const time = action === 'bm-open' ? bookmarks.get(key)?.[Number(el.dataset.i)]?.t : entry.done ? null : entry.t;
                const result = await api.runtime.sendMessage({
                    action: 'LIBRARY_RESUME',
                    page: webUrl(entry.page),
                    streamUrl: webUrl(entry.url),
                    time
                }).catch(() => null);
                if (result?.ok) announce('Opened in a new tab');
                else showMessage(result?.error || 'Could not open this video.');
                break;
            }
            default:
                break;
        }
    }

    function onViewChange(e) {
        const el = e.target;
        if (el.dataset.categoryKey && (!el.value || Object.hasOwn(S.LIBRARY_TYPES, el.value))) {
            const key = CATEGORY_PREFIX + el.dataset.categoryKey;
            const form = el.closest('label')?.nextElementSibling;
            const editedKey = form?.dataset.episodeEdit;
            const edit = episodeEdits.get(editedKey);
            const patch = {};
            if (edit) {
                const next = {...edit};
                if (['movie','series','video'].includes(el.value) || !el.value) delete next.kind;
                if (['anime','donghua','cartoon'].includes(el.value) || !el.value) delete next.medium;
                patch[EDIT_PREFIX + editedKey] = next;
            }
            const save = el.value ? api.storage.local.set({ ...patch, [key]: el.value }) :
                api.storage.local.set(patch).then(() => api.storage.local.remove(key));
            save.then(() => announce('Category updated'), () => showMessage('Could not save this category.'));
            return;
        }
        if (el.dataset.seriesStatus && SERIES_STATUS.includes(el.value)) {
            api.storage.local.set({ [el.dataset.seriesStatus]: el.value }).catch(() => showMessage('Could not save watch status.'));
            return;
        }
        if (!el.dataset || el.dataset.action !== 'toggle-col') return;
        setMembership(el.dataset.col, el.dataset.key, el.checked);
    }

    // -------------------------------------------------------------------
    // Views, settings, export
    // -------------------------------------------------------------------
    function renderDeviceItems() {
        const local = view === 'local';
        $('view-title').textContent = VIEWS[view].title;
        $('result-count').textContent = deviceStatus ? '' : plural(deviceEntries.length, local ? 'file' : 'download');
        const openFile = local ? '<a class="btn btn-primary small" href="../player/player.html?mode=local">Open Local File</a>' : '';
        const rows = deviceEntries.map(item => {
            const running = item.status === 'running';
            const sample = transferSamples.get(item.id);
            const rate = running && sample?.speed > 0 ? ' · ' + Math.round(sample.speed / 1024) + ' KiB/s' : '';
            const eta = rate && item.totalBytes > item.bytes ? ' · about ' + fmtTime((item.totalBytes-item.bytes)/sample.speed) + ' remaining' : '';
            const segmentCount = item.total ? ` · ${item.completed}/${item.total} segments` : '';
            const size = `${((item.bytes || 0) / (1024 * 1024)).toFixed(1)} MB`;
            const status = local ? (item.time > 0 ? `Resume at ${fmtTime(item.time)}` : 'Ready to play')
                : `${running ? 'In progress' : item.status === 'failed' ? (item.failure === 'storage' ? 'Storage full · free space and retry' : 'Transfer failed · retry available') : item.status === 'cached' ? 'Ready to export' : 'Paused'} · ${size}${segmentCount}${rate}${eta}${item.savedAt ? ' · Last saved ' + new Date(item.savedAt).toLocaleString() : ''}`;
            const expected = item.total || item.totalBytes;
            const received = item.total ? item.completed : item.bytes;
            const percent = expected ? Math.min(100, Math.round(100 * (received || 0) / expected)) : null;
            const progress = local || percent == null ? '' : `<progress max="100" value="${percent}" aria-label="Cached progress for ${esc(item.name)}"></progress>`;
            const target = local ? 'mode=local&amp;file=' : 'mode=offline&amp;id=';
            const label = local ? (item.time > 0 ? 'Resume' : 'Play') : item.status === 'cached' ? 'Export' : item.status === 'failed' ? 'Retry' : 'Resume';
            return `<li class="card lib-device-row">
                ${!local && !running ? `<label><input type="checkbox" data-batch="${esc(item.id)}" ${batchSelection.has(item.id)?'checked':''}> Select</label>` : ''}
                <div class="lib-device-details"><h3 class="vc-title">${esc(item.name)}</h3><p class="muted num">${esc(status)}${percent == null || local ? '' : ` · ${percent}%`}</p>${progress}</div>
                ${running ? `<button type="button" class="btn small" data-device-pause="${esc(item.id)}">Pause download</button>` : `<div class="lib-device-actions">
                    <a class="btn btn-primary small" data-device-open="${esc(item.id)}" aria-label="${label} ${esc(item.name)}" href="../player/player.html?${target}${encodeURIComponent(item.id)}">${label}</a>
                    <button type="button" class="btn btn-quiet small lib-danger-text" data-device-remove="${esc(item.id)}" aria-label="${local ? 'Remove' : 'Delete'} ${esc(item.name)}">${local ? 'Remove' : 'Delete'}</button>
                </div>`}
            </li>`;
        }).join('');
        const batch = !local && rows ? `<div class="vc-actions"><button class="btn small" data-batch-start ${batchSelection.size?'':'disabled'}>Export selected (${batchSelection.size})</button>
            ${storageRemaining == null ? '' : '<span class="muted">'+Math.round(storageRemaining/1048576)+' MiB available to the extension</span>'}</div>` : '';
        const content = batch + openFile + (rows ? `<ul class="lib-device-list">${rows}</ul>` : emptyMarkup(deviceStatus || VIEWS[view].empty));
        if (lastMarkup === content) return;
        lastMarkup = content;
        const active = document.activeElement;
        const restore = $('view').contains(active);
        const open = active?.dataset.deviceOpen;
        const remove = active?.dataset.deviceRemove;
        S.setHTML($('view'), content);
        if (restore) {
            const keep = Array.from($('view').querySelectorAll('[data-device-open], [data-device-remove]'))
                .find(el => (open && el.dataset.deviceOpen === open) || (remove && el.dataset.deviceRemove === remove));
            (keep || $('main')).focus({ preventScroll: true });
        }
    }

    async function reloadDeviceItems() {
        if (!['local', 'offline'].includes(view)) return;
        const current = view;
        const request = ++deviceRequest;
        try {
            let items;
            if (current === 'local') items = await globalThis.VelostreamLocal.list();
            else {
                const result = await api.runtime.sendMessage({ action: 'VAULT_LIST' });
                if (!result?.ok) throw new Error(result?.error || 'Could not load cached downloads.');
                items = result.jobs;
                const estimate = await navigator.storage?.estimate?.().catch(()=>null);
                storageRemaining = estimate ? Math.max(0,estimate.quota-estimate.usage) : null;
                const now = Date.now();
                for (const job of items) {
                    const old = transferSamples.get(job.id);
                    transferSamples.set(job.id,{bytes:job.bytes, at:now, speed:old && now>old.at ? Math.max(0,job.bytes-old.bytes)*1000/(now-old.at):0});
                }
                for (const id of batchSelection) if (!items.some(i=>i.id===id && i.status!=='running')) batchSelection.delete(id);
            }
            if (view !== current || request !== deviceRequest) return;
            deviceEntries = items.sort((a, b) => collator.compare(a.name, b.name));
            deviceStatus = '';
        } catch (error) {
            if (view !== current || request !== deviceRequest) return;
            deviceEntries = [];
            deviceStatus = error.message;
        }
        render();
    }

    async function removeDeviceItem(event) {
        if (event.target.matches('[data-batch]')) {
            const id = event.target.dataset.batch;
            if (event.target.checked) batchSelection.add(id); else batchSelection.delete(id);
            render();
            $('view').querySelector('[data-batch="'+CSS.escape(id)+'"]')?.focus();
            return;
        }
        if (event.target.closest('[data-batch-start]') && batchSelection.size) {
            const ids = [...batchSelection];
            const params = new URLSearchParams({mode:'offline',id:ids.shift()});
            ids.forEach(id=>params.append('next',id));
            await api.tabs.create({url:api.runtime.getURL('player/player.html')+'?'+params});
            return;
        }
        const pause = event.target.closest('[data-device-pause]');
        if (pause) {
            const r = await api.runtime.sendMessage({action:'VAULT_PAUSE',id:pause.dataset.devicePause});
            if (!r?.ok) showMessage('Download is no longer running.');
            await reloadDeviceItems();
            return;
        }
        const button = event.target.closest('[data-device-remove]');
        if (!button || !['local', 'offline'].includes(view)) return;
        const item = deviceEntries.find(entry => entry.id === button.dataset.deviceRemove);
        if (!item) return;
        const local = view === 'local';
        const label = local ? 'Remove' : 'Delete';
        const confirm = await ask({
            title: `${label} ${item.name}?`, okLabel: label, danger: true,
            text: local ? 'The original file stays on your device.' : 'Aethvyr will delete the cached bytes and saved download progress.'
        });
        if (!confirm.ok) return;
        button.disabled = true;
        try {
            if (local) await globalThis.VelostreamLocal.remove(item.id);
            else {
                const result = await api.runtime.sendMessage({ action: 'VAULT_DELETE', id: item.id });
                if (!result?.ok) throw new Error(result?.error || 'Could not delete cached download.');
            }
            await reloadDeviceItems();
            showMessage(local ? 'Removed from Local files.' : 'Cached download deleted.', true);
        } catch (error) {
            showMessage(error.message);
        } finally {
            button.disabled = false;
        }
    }

    function setView(next, fromUser) {
        const previous = view;
        view = Object.hasOwn(VIEWS, next) ? next : 'recent';
        if (view !== previous && ['local', 'offline'].includes(view)) {
            deviceEntries = [];
            deviceStatus = 'Loading…';
        }
        document.querySelectorAll('.lib-tabs a').forEach(a => {
            if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
        });
        document.title = `${VIEWS[view].title} · Aethvyr Library`;
        render();
        reloadDeviceItems();
        if (fromUser) announce(VIEWS[view].title);
    }

    function applyTheme() {
        $('sync-footer').textContent = settings.syncEnabled ? 'Eligible library data syncs through your browser account. Series status stays on this device.' : 'Your library is stored on this device.';
        const app = $('app');
        const accent = S.ACCENTS[settings.theme] || S.ACCENTS.blue;
        app.dataset.accent = settings.theme;
        app.style.setProperty('--accent', accent.fill);
        app.style.setProperty('--accent-strong', accent.strong);
        document.body.classList.toggle('hc', !!settings.highContrast);
        document.body.classList.toggle('reduce-motion', settings.reducedMotion === 'on');
        const scale = Math.min(1.5, Math.max(0.85, Number(settings.uiScale) || 1));
        document.documentElement.style.setProperty('--scale', String(scale));
    }

    async function exportBackup() {
        const btn = $('export-backup');
        btn.disabled = true;
        try {
            const backup = await S.buildBackup(api);
            const json = JSON.stringify(backup, null, 2);
            // Chromium: a data: URL; Firefox's downloads API refuses data: URLs, so it gets a blob:
            // URL (revoked once the download finishes).
            let url;
            let blobUrl = null;
            if (S.IS_FIREFOX) url = blobUrl = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
            else url = `data:application/json;base64,${S.toBase64(new TextEncoder().encode(json))}`;
            const id = await api.downloads.download({ url, filename: S.backupFilename(), saveAs: false });
            if (blobUrl) {
                const done = (d) => {
                    if (d.id !== id || !d.state || d.state.current === 'in_progress') return;
                    api.downloads.onChanged.removeListener(done);
                    URL.revokeObjectURL(blobUrl);
                };
                api.downloads.onChanged.addListener(done);
            }
            showMessage('Backup saved to your Downloads folder.', true);
            announce('Backup saved to your Downloads folder');
        } catch (e) {
            showMessage(`Export failed: ${(e && e.message) || e}`);
        } finally {
            btn.disabled = false;
        }
    }

    // -------------------------------------------------------------------
    // Init
    // -------------------------------------------------------------------
    document.addEventListener('DOMContentLoaded', async () => {
        try { $('version').textContent = `Aethvyr v${api.runtime.getManifest().version}`; } catch (_) { /* no manifest */ }

        $('view').addEventListener('submit', async event => {
            const form = event.target.closest('[data-episode-edit]');
            if (!form) return;
            event.preventDefault();
            const fields = new FormData(form);
            const details = {showTitle:fields.get('showTitle').trim(), kind:fields.get('kind'), medium:fields.get('medium')};
            for (const field of ['season','episode']) details[field] = fields.get(field) === '' ? null : Number(fields.get(field));
            try {
                await api.storage.local.set({[EDIT_PREFIX + form.dataset.episodeEdit]:details});
                announce('Episode details saved');
            } catch (_) { showMessage('Could not save episode details.'); }
        });
        const res = await api.storage.local.get(null);
        artwork = res.fs_library_artwork === true;
        $('library-artwork').checked = artwork;
        $('library-artwork').onchange = e => api.storage.local.set({fs_library_artwork:e.target.checked});
        for (const [key,value] of Object.entries(res)) if (key.startsWith(EDIT_PREFIX)) episodeEdits.set(key.slice(EDIT_PREFIX.length),value);
        queue = res.fs_watch_queue || {};
        stats = res.fs_watch_stats || {};
        const layout = list => {
            document.body.classList.toggle('library-list',list);
            $('list-layout').setAttribute('aria-pressed',String(list));
        };
        layout(!!res.fs_library_list);
        $('list-layout').onclick = () => { const list = !document.body.classList.contains('library-list'); layout(list); api.storage.local.set({fs_library_list:list}); };
        for (const [k, v] of Object.entries(res)) if (k.startsWith(SERIES_PREFIX) && SERIES_STATUS.includes(v)) seriesStatuses.set(k, v);
        for (const [key, value] of Object.entries(res)) if (key.startsWith(CATEGORY_PREFIX) && Object.hasOwn(S.LIBRARY_TYPES, value)) classifications.set(key.slice(CATEGORY_PREFIX.length), value);
        settings = S.mergeSettings(res[S.SETTINGS_KEY]);
        applyTheme();
        setHistory(res[S.HISTORY_KEY]);
        library = S.sanitizeLibrary(res[LIBRARY_KEY]);
        try { await loadBookmarks(Object.keys(history)); } catch (_) { /* render without bookmarks */ }

        const hash = location.hash.slice(1);
        const initial = Object.hasOwn(VIEWS, hash) ? hash : (buildItems().some(i => i.inProgress) ? 'continue' : 'recent');
        setView(initial, false);

        $('library-filters').addEventListener('click', () => {
            const button = $('library-filters');
            const expanded = button.getAttribute('aria-expanded') === 'true';
            button.setAttribute('aria-expanded', String(!expanded));
        });
        window.addEventListener('hashchange', () => setView(location.hash.slice(1), true));
        window.addEventListener('focus', reloadDeviceItems);
        $('view').addEventListener('click', event => {
            const link = event.target.closest('a[href*="mode=local"]');
            if (!link || view !== 'local' || event.ctrlKey || event.metaKey || event.shiftKey) return;
            event.preventDefault();
            const overlay = $('local-overlay');
            const frame = overlay.querySelector('iframe');
            const url = new URL(link.href);
            url.searchParams.set('session', crypto.randomUUID());
            frame.src = url.href;
            overlay.showModal();
            const onMessage = message => {
                if (message.source === frame.contentWindow && message.data?.__velostream === 'layout' &&
                    message.data.session === url.searchParams.get('session') && message.data.cmd === 'close') overlay.close();
            };
            window.addEventListener('message', onMessage);
            overlay.addEventListener('close', () => {
                window.removeEventListener('message', onMessage);
                frame.removeAttribute('src');
                if (link.isConnected) link.focus();
            }, { once: true });
        });
        $('view').addEventListener('click', removeDeviceItem);
        $('view').addEventListener('click', onViewClick);
        $('view').addEventListener('change', onViewChange);
        $('view').addEventListener('toggle', e => {
            const key = e.target.dataset.series;
            if (key && e.target.isConnected) {
                if (e.target.open) expandedSeries.add(key); else expandedSeries.delete(key);
            }
        }, true);

        $('reset-filters').addEventListener('click', clearFilters);
        $('watch-progress').addEventListener('change', event => {
            progress = event.target.value;
            render();
        });
        document.addEventListener('keydown', event => {
            if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
                event.target.isContentEditable || event.target.closest('input, textarea, select, dialog') ||
                document.querySelector('.lib-toolbar').hidden || document.querySelector('dialog[open]')) return;
            event.preventDefault();
            $('search').focus();
            $('search').select();
        });
        $('search').addEventListener('input', () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                query = $('search').value;
                render();
            }, 120);
        });
        $('search').addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && $('search').value) {
                e.preventDefault();
                $('search').value = '';
                query = '';
                render();
                announce('Search cleared');
            }
        });
        $('source-site').addEventListener('change', () => { sourceSite = $('source-site').value; render(); });
        $('sort').addEventListener('change', () => {
            sort = $('sort').value;
            render();
            announce(`Sorted by ${$('sort').selectedOptions[0].textContent.toLowerCase()}`);
        });
        $('new-collection').addEventListener('submit', async (e) => {
            e.preventDefault();
            const input = $('new-collection-name');
            const name = cleanName(input.value);
            if (!name) { showMessage('Enter a name for the collection.'); input.focus(); return; }
            const c = await createCollection(name, null);
            if (c) {
                input.value = '';
                showMessage('');
                announce(`Created the collection ${c.name}`);
            }
            input.focus();
        });
        $('export-backup').addEventListener('click', exportBackup);

        // Live updates from the player / popup / another library tab, coalesced.
        api.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local') return;
            let dirty = false;
            if (changes.fs_library_artwork) {
                artwork = changes.fs_library_artwork.newValue === true;
                $('library-artwork').checked = artwork;
                dirty = true;
            }
            if (changes.fs_watch_queue) { queue = changes.fs_watch_queue.newValue || {}; dirty = true; }
            if (changes.fs_watch_stats) { stats = changes.fs_watch_stats.newValue || {}; dirty = true; }
            if (changes[S.SETTINGS_KEY]) {
                settings = S.mergeSettings(changes[S.SETTINGS_KEY].newValue);
                applyTheme();
            }
            if (changes[LIBRARY_KEY]) { library = S.sanitizeLibrary(changes[LIBRARY_KEY].newValue); dirty = true; }
            for (const [k, ch] of Object.entries(changes)) {
                if (k.startsWith(EDIT_PREFIX)) {
                    if (ch.newValue) episodeEdits.set(k.slice(EDIT_PREFIX.length),ch.newValue);
                    else episodeEdits.delete(k.slice(EDIT_PREFIX.length));
                    dirty = true;
                }
                if (k.startsWith(BM_PREFIX) && has(history, k.slice(BM_PREFIX.length))) { setBookmarks(k.slice(BM_PREFIX.length), ch.newValue); dirty = true; }
                if (k.startsWith(CATEGORY_PREFIX)) {
                    const key = k.slice(CATEGORY_PREFIX.length);
                    if (Object.hasOwn(S.LIBRARY_TYPES, ch.newValue)) classifications.set(key, ch.newValue); else classifications.delete(key);
                    dirty = true;
                }
                if (k.startsWith(SERIES_PREFIX)) {
                    if (SERIES_STATUS.includes(ch.newValue)) seriesStatuses.set(k, ch.newValue); else seriesStatuses.delete(k);
                    dirty = true;
                }
            }
            if (changes[S.HISTORY_KEY]) {
                setHistory(changes[S.HISTORY_KEY].newValue);
                dirty = true;
                loadBookmarks(Object.keys(history)).then(() => scheduleRender(), () => {});
            }
            if (dirty) scheduleRender();
        });
        // "Watched x ago" labels; the markup comparison makes this a no-op when nothing changed.
        setInterval(() => { if (!document.hidden) render(); }, 60000);
        setInterval(() => {
            if (!document.hidden && view === 'offline' && !$('dialog').open) reloadDeviceItems();
        }, 5000);
    });
})();
