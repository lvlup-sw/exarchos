import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const KIT_SHA256 = {
  'src/kit/badge.js': '8584158760e33d418e1ace0ec814f9fcf02472afd7441658a3012d32bb4d7f69',
  'src/kit/button.js': '275d5d971b43e13a2285ea897ba47346905f5fc79dcdff3ec7fb614ad96730ce',
  'src/kit/card.js': '09c6b4dc93204ea7b5b803bf80c32e2f88929211b7fdc4318f51f18ec0913bcc',
  'src/kit/chip.js': 'be5ce2917c9bf4e95d1ba313f72f7ea1bd21a14877bcc7f01b37ef67e4264c1c',
  'src/kit/html.js': '3ba7b2eea8e582688d4a83290dd9f99f650c6b08b99bfb799cf23b55927b6224',
  'src/kit/index.js': 'ff77104ea41f1d1a09a92909f71dcd8e42ccaa8cb84704cad3f6dc1933b2488a',
  'src/kit/kit.css': 'cca0ab10d8cee956eb1a98409ea4b751c1a4ec676cab3d289bcfa60db7d9b293',
  'src/kit/popover.js': 'f2d98c0671e86da53326b14921b7cace81bcbc9a3b7674af0db1022ec73ff7b0',
  'src/kit/skeleton.js': 'ad088b57c446d025ef750871bef63b932c05401677c45da906bce7e48146b76a',
};

for (const [path, expected] of Object.entries(KIT_SHA256)) {
  test(`${path} stays as it is (the design forbids an edit under src/kit/)`, () => {
    const actual = createHash('sha256').update(readFileSync(path)).digest('hex');
    assert.equal(actual, expected, `${path} was edited, but each file under src/kit/ must stay as it is`);
  });
}
