import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OUTPUT, render, wordsOf } from '../deity-words.mjs';
import { personas } from '../personas/index.mjs';

test('the chat page has the words of every persona, as they are now', () => {
  assert.equal(readFileSync(OUTPUT, 'utf8'), render(), 'run: node cloudflare/deity-words.mjs');
});

test('every deity has its page words, and none use the interpunct', () => {
  for (const persona of Object.values(personas)) {
    const words = wordsOf(persona);
    for (const [field, value] of Object.entries(words)) assert.ok(!value.includes('·'), `${persona.id}.${field}`);
  }
});

test('words a persona lacks are refused by name', () => {
  assert.throws(() => wordsOf({ id: 'x', name: '某神', home: '某地' }), /x: missing short, place, greeting, farewell/);
});
