import assert from 'node:assert/strict';
import test from 'node:test';
import '../common/shared.js';

const { classifyLibraryMedia, sanitizePageMeta } = globalThis.VelostreamShared;

test('mixed-site movies and series follow page evidence', () => {
    assert.equal(classifyLibraryMedia({ pageUrl: 'https://flixer.example/movie/title' }).kind, 'movie');
    assert.deepEqual(classifyLibraryMedia({ pageUrl: 'https://flixer.example/watch/show/S02-E04.5' }), {
        kind: 'series', medium: '', season: 2, episode: 4.5
    });
    assert.equal(classifyLibraryMedia({ pageUrl: 'https://flixer.example/watch/123' }).kind, 'video');
});

test('Anime, Donghua and Cartoons stay distinct from format', () => {
    assert.deepEqual(classifyLibraryMedia({ pageUrl: 'https://www.animexin.example/watch/title-episode-3' }), {
        kind: 'series', medium: 'donghua', season: null, episode: 3
    });
    const animeFilm = classifyLibraryMedia({ pageUrl: 'https://aniwave.example/watch/feature', type: 'Movie', title: 'Episode Zero' });
    assert.equal(animeFilm.medium, 'anime');
    assert.equal(animeFilm.kind, 'movie');
    assert.equal(classifyLibraryMedia({ pageUrl: 'https://mixed.example/watch/1', hints: 'Chinese animation' }).medium, 'donghua');
    assert.equal(classifyLibraryMedia({ pageUrl: 'https://toontales.example/watch/1' }).medium, 'cartoon');
    assert.equal(classifyLibraryMedia({ pageUrl: 'https://notanimexin.example/watch/1' }).medium, '');
});

test('saved format survives later inference and metadata sanitization', () => {
    const meta = sanitizePageMeta({ pageUrl: 'https://mixed.example/watch/2', kind: 'movie', medium: 'anime', episode: 0 });
    assert.equal(meta.medium, 'anime');
    assert.equal(meta.episode, 0);
    assert.equal(classifyLibraryMedia({ ...meta, title: 'Episode 0' }).kind, 'movie');
});

test('numbered animation specials retain fractional numbering in season zero', () => {
    const meta = classifyLibraryMedia({title:'Observatory OVA 2.5',medium:'anime'});
    assert.deepEqual(meta,{kind:'series',medium:'anime',season:0,episode:2.5});
});

const sample = {
    title: 'Episode 7', host: 'cinema.example', meta: {showTitle: 'Night Sky'},
    bms: [{label: 'First Sunrise'}], inProgress: true, done: false
};
const { matchesLibraryItem } = globalThis.VelostreamShared;

test('library search combines series, title, site and bookmark words', () => {
    assert.ok(matchesLibraryItem(sample, ['sky','7','cinema','sunrise'], '', ''));
    assert.ok(!matchesLibraryItem(sample, ['sky','sunset'], '', ''));
    assert.ok(!matchesLibraryItem({...sample, bms: []}, ['sunrise'], '', ''));
});

test('progress and source filters work together even without search text', () => {
    assert.ok(matchesLibraryItem(sample, [], sample.host, 'watching'));
    assert.ok(!matchesLibraryItem(sample, [], 'other.example', 'watching'));
    assert.ok(!matchesLibraryItem(sample, [], '', 'done'));
    const finished = {...sample, done: true, inProgress: false};
    assert.ok(matchesLibraryItem(finished, ['sky'], sample.host, 'done'));
    assert.ok(!matchesLibraryItem(finished, [], '', 'watching'));
    assert.ok(matchesLibraryItem(finished, [], '', ''));
});
