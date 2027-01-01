import assert from 'node:assert/strict';
import test from 'node:test';
import { choose } from '../scenes/north-road/quality.mjs';
import { screenToggle, visibleBox } from '../scenes/north-road/viewport.mjs';

test('Android browser controls constrain the playable area and drawing buffer', () => {
  const root = { clientWidth: 384, clientHeight: 638 };
  const view = { width: 384, height: 637.86, offsetLeft: 0, offsetTop: 0 };
  const { width, height } = visibleBox(root, view);
  assert.equal(width, 384);
  assert.equal(height, 637);
  const s = choose('light').scale(width, height, 2.8125);
  assert.ok(Math.floor(width * s) * Math.floor(height * s) <= 960 * 540);
  assert.deepEqual(visibleBox({ clientWidth: 832, clientHeight: 384 }, null), {
    left: 0,
    top: 0,
    width: 832,
    height: 384,
  });
  assert.deepEqual(visibleBox(root, { ...view, height: 583, offsetTop: 32 }), {
    left: 0,
    top: 32,
    width: 384,
    height: 583,
  });
});
test('full screen follows browser entry and system exit and handles a refusal', async () => {
  const doc = new EventTarget();
  doc.fullscreenEnabled = true;
  doc.documentElement = {
    requestFullscreen: async () => {
      doc.fullscreenElement = doc.documentElement;
      doc.dispatchEvent(new Event('fullscreenchange'));
    },
  };
  doc.exitFullscreen = async () => {
    doc.fullscreenElement = null;
    doc.dispatchEvent(new Event('fullscreenchange'));
  };
  const b = {
    setAttribute(k, v) {
      this[k] = v;
    },
    blur() {},
  };
  let updates = 0;
  screenToggle(doc, b, () => updates++);
  await b.onclick();
  assert.equal(b['aria-label'], 'Exit full screen');
  await doc.exitFullscreen();
  assert.equal(b['aria-label'], 'Full screen');
  await b.onclick();
  await b.onclick();
  assert.equal(b['aria-pressed'], 'false');
  assert.ok(updates >= 4);
  doc.documentElement.requestFullscreen = async () => {
    throw new Error('refused');
  };
  await b.onclick();
  assert.equal(b['aria-pressed'], 'false');
});
