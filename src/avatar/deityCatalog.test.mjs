// The 顶塔骨 figures: every one has a model and a portrait for the picker on disk.
//   node --test src/avatar/deityCatalog.test.mjs
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { MOTION_DEITIES } from './deityCatalog.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const onDisk = (address) => existsSync(`${ROOT}${address.split('?')[0]}`);

test('every figure has a name in both languages', () => {
    for (const deity of MOTION_DEITIES) {
        assert.ok(deity.name && deity.nameEn, JSON.stringify(deity));
        assert.ok(!deity.name.includes('·') && !deity.nameEn.includes('·'), deity.name);
    }
});

test('every figure has its model on disk', () => {
    const missing = MOTION_DEITIES.filter((deity) => !onDisk(deity.modelUrl)).map((deity) => deity.modelUrl);
    assert.deepEqual(missing, []);
});

test('every figure has its picker portrait on disk', () => {
    const missing = MOTION_DEITIES.filter((deity) => !onDisk(deity.previewUrl)).map((deity) => deity.name);
    assert.deepEqual(missing, [], 'run: Blender -b --python blender/motion_previews.py -- <name>');
});
