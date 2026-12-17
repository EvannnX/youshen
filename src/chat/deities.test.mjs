import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEITIES, DEFAULT_DEITY, chatAddressFor, chatIdFor, deityFromAddress } from './deities.js';
import { DEITY_WORDS } from './deity-words.js';

test('every persona has a figure on the page, and every figure a persona', () => {
  assert.deepEqual(Object.keys(DEITIES).sort(), Object.keys(DEITY_WORDS).sort());
  for (const [id, deity] of Object.entries(DEITIES)) {
    assert.ok(deity.name && deity.short && deity.greeting && deity.farewell, id);
    assert.ok(deity.figure.url && deity.figure.height > 0 && ['+x', '+z'].includes(deity.figure.forward), id);
  }
});

test('a figure that speaks says where its mouth is', () => {
  for (const [id, { figure }] of Object.entries(DEITIES)) {
    if (!figure.jaw) continue;
    assert.equal(figure.jaw.mouth.length, 3, id);
    assert.ok(figure.jaw.halfWidth > 0 && figure.jaw.halfWidth < 0.05, id);
  }
});

test('the address picks the deity, and anything else gives 赵世子', () => {
  assert.equal(deityFromAddress('?deity=nezha'), 'nezha');
  assert.equal(deityFromAddress('?deity=toString'), DEFAULT_DEITY);
  assert.equal(deityFromAddress(''), DEFAULT_DEITY);
});

test("the temple finds the chat by the figure's name", () => {
  assert.equal(chatIdFor('五福大帝'), 'wufu-dadi');
  assert.equal(chatAddressFor('关帝'), 'deity-chat.html?deity=guandi');
  assert.equal(chatAddressFor('不在殿中'), null);
});
