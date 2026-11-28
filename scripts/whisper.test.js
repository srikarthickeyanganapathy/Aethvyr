import assert from 'node:assert/strict';
import test from 'node:test';
import {parseSubtitleFile} from '../player/subtitle-parser.js';
import {SubtitleEngine} from '../player/subtitle-engine.js';

test('ASS Events preserves Unicode and commas and rejects reversed timing', () => {
    const file = '[Script Info]\n[V4+ Styles]\nFormat: Name, Fontname\n[Events]\nFormat: Layer, End, Start, Text\n' +
        'Dialogue: 0,0:00:02.00,0:00:01.50,{\\i1}日本語, مرحبا\\Nhello\nDialogue: 0,0:00:01.00,0:00:03.00,invalid';
    assert.deepEqual(parseSubtitleFile(file),[{start:1.5,end:2,text:'日本語, مرحبا\nhello'}]);
});

test('VTT keeps provided readings and display markup safely escapes Unicode captions', () => {
    const cues = parseSubtitleFile('WEBVTT\n\n00:00:01.000 --> 00:00:02.500\n<ruby>日<rt>にち</rt></ruby> &lt;tag&gt;');
    assert.deepEqual(SubtitleEngine.activeAt(cues,1.5),['日（にち） <tag>']);
    assert.match(SubtitleEngine.linesHtml([cues[0].text]),/日（にち） &lt;tag&gt;/);
    assert.deepEqual(SubtitleEngine.activeAt(cues,2.5),[]);
});
