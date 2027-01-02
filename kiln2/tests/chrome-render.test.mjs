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

if (process.env.KILN_CHROME_SOFTWARE === '1')
  test('readback preserves transparency, colour order and row padding without a compositor', async () => {
    const pixels = await browser.inChrome(
      browser.captureCode(process.env),
      `(async()=>{
const device=await (await navigator.gpu.requestAdapter()).requestDevice();
const result=[];
for(const format of ['rgba8unorm','bgra8unorm']){
 const texture=device.createTexture({size:[3,2],format,usage:GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST});
 const data=new Uint8Array(24);
 data.set(format==='rgba8unorm'?[128,0,0,128]:[0,0,128,128],4);
 data.set([0,255,0,255],20);
 device.queue.writeTexture({texture},data,{bytesPerRow:12},[3,2]);
 const image=await snapshot({backend:{device,context:{getCurrentTexture:()=>texture}}});
 result.push(Array.from(image.getContext('2d').getImageData(0,0,3,2).data));
 texture.destroy();
}
return result;
})()`,
    );
    assert.equal(pixels.length, 2);
    for (const rgba of pixels) {
      assert.deepEqual(rgba.slice(0, 8), [0, 0, 0, 0, 255, 0, 0, 128]);
      assert.deepEqual(rgba.slice(-4), [0, 255, 0, 255]);
    }
  });
