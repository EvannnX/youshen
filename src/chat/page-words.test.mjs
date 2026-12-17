// Run: node --test src/chat/
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEITY_WORDS } from './deity-words.js';
import { DEITY_WORDS_EN, deityIn, langFromAddress, otherLanguageAddress, pageWords } from './page-words.js';
import { CASTS } from './divination.js';
import { takeSentences } from './conversation.js';

test('every deity that can be asked has its English words', () => {
  assert.deepEqual(Object.keys(DEITY_WORDS_EN).sort(), Object.keys(DEITY_WORDS).sort());
  for (const [id, words] of Object.entries(DEITY_WORDS_EN)) {
    for (const field of ['name', 'place', 'greeting', 'farewell']) {
      assert.ok(typeof words[field] === 'string' && words[field].trim(), `${id}.${field}`);
    }
  }
});

test('no English or Chinese page words use the interpunct', () => {
  const all = JSON.stringify([DEITY_WORDS_EN, pageWords('zh'), pageWords('en')]);
  assert.ok(!all.includes('·'));
});

test('the address chooses the language, Chinese unless it asks for English', () => {
  assert.equal(langFromAddress('?deity=guandi&lang=en'), 'en');
  assert.equal(langFromAddress('?deity=guandi'), 'zh');
  assert.equal(langFromAddress('?lang=fr'), 'zh');
});

test('the switch leads to the same deity in the other language', () => {
  assert.equal(otherLanguageAddress('zh', 'guandi'), 'deity-chat.html?deity=guandi&lang=en');
  assert.equal(otherLanguageAddress('en', 'guandi'), 'deity-chat.html?deity=guandi');
});

test('the English page gives the deity its English words without changing the Chinese ones', () => {
  const zh = { name: '关帝', short: '关帝', place: '山西 解州', greeting: '圣杯既得', farewell: '去吧', figure: {} };
  const en = deityIn('en', zh, 'guandi');
  assert.equal(en.name, 'Guan Di');
  assert.equal(en.nameZh, '关帝');
  assert.equal(en.figure, zh.figure);
  assert.equal(zh.name, '关帝');
  assert.equal(deityIn('zh', zh, 'guandi'), zh);
});

test('both languages read every cast and every failure', () => {
  for (const lang of ['zh', 'en']) {
    const words = pageWords(lang);
    assert.deepEqual(Object.keys(words.casts).sort(), Object.keys(CASTS).sort());
    for (const code of ['not-configured', 'busy', 'offline', 'fallback']) assert.ok(words.lines[code]);
  }
  assert.equal(pageWords('en').silent({ name: 'Prince Zhao' }), 'Prince Zhao keeps silent.');
});

test('English answers are spoken a sentence at a time', () => {
  const { sentences, rest } = takeSentences('Walk steady. May your road be bright. And');
  assert.deepEqual(sentences, ['Walk steady.', 'May your road be bright.']);
  assert.equal(rest, ' And');
  assert.deepEqual(takeSentences('It costs 3.5 coins', { force: true }).sentences, ['It costs 3.5 coins']);
});
