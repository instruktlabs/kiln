import assert from 'node:assert/strict';
import test from 'node:test';
import * as browser from '../tools/chrome.mjs';

test('a software browser is opt-in and supports both the oak and gallery renderers', () => {
  assert.deepEqual(browser.renderFlags({}), []);
  assert.deepEqual(browser.renderFlags({ KILN_CHROME_SOFTWARE: '0' }), []);
  const flags = browser.renderFlags({ KILN_CHROME_SOFTWARE: '1' });
  assert.ok(flags.includes('--use-vulkan=swiftshader'));
  assert.ok(flags.includes('--use-angle=swiftshader'));
  assert.ok(!flags.includes('--no-sandbox'));
});

if (process.env.KILN_CHROME_SOFTWARE === '1')
  test('the software capture profile has both WebGPU and WebGL2', async () => {
    const contexts = await browser.inChrome(
      '',
      `(async()=>{
    const adapter=await navigator.gpu?.requestAdapter();
    const device=await adapter?.requestDevice();
    const gl=document.createElement("canvas").getContext("webgl2");
    return {gpu:!!device,gl:!!gl};
  })()`,
    );
    assert.deepEqual(contexts, { gpu: true, gl: true });
  });

test('only a software picture bake uses the CPU time budget', () => {
  assert.equal(browser.bakeTimeout(20000, {}), 20000);
  assert.equal(browser.bakeTimeout(55000, { KILN_CHROME_SOFTWARE: '0' }), 55000);
  assert.equal(browser.bakeTimeout(20000, { KILN_CHROME_SOFTWARE: '1' }), 120000);
});
