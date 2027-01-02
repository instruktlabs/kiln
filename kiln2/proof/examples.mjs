import { writeFileSync } from 'node:fs';
import { build } from '../dist/host/sdk.js';
import { inChrome } from '../tools/chrome.mjs';
import { editorPage, projects } from '../tools/editor.mjs';
import { sha } from './measure.mjs';

const examples = await projects();
const html = await editorPage();
function measure(bytes) {
  const glb = Buffer.from(bytes);
  const data = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  const jsonEnd = 28 + glb.readUInt32LE(12);
  const hash = sha(
    Buffer.concat(
      data.meshes.flatMap((m) =>
        m.primitives.map((p) => {
          const a = data.accessors[p.attributes.POSITION],
            v = data.bufferViews[a.bufferView];
          const start = jsonEnd + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
          return glb.subarray(start, start + a.count * 12);
        }),
      ),
    ),
  );
  return { shapes: hash, glb: sha(glb), record: data.asset.extras.recordSHA256, bytes: glb.length };
}
async function exercise(key) {
  const byId = (id) => document.getElementById(id);
  async function wait() {
    while (byId('build').disabled || byId('diagnostics').dataset.state === 'busy')
      await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await wait();
  const start = key === 'gate' ? 0 : performance.now();
  if (key !== 'gate') {
    byId('project').value = key;
    byId('project').dispatchEvent(new Event('change'));
    await wait();
  }
  const file = byId('download');
  if (!file.href || file.download !== key + '.glb' || !byId('preview').src)
    throw Error(byId('diagnostics').textContent);
  const bytes = await window.latest.arrayBuffer();
  parent.postMessage(
    { bytes, ms: performance.now() - start, heap: performance.memory?.usedJSHeapSize },
    '*',
    [bytes],
  );
}
const output = [];
for (const [key, { files }] of Object.entries(examples)) {
  if (process.argv[3] && !process.argv.slice(3).includes(key)) continue;
  const result = { key };
  output.push(result);
  try {
    const job = { entry: key + '.js', files, draft: false };
    const node = await build(job);
    result.node = measure(node.glb);
    if (node.report.fit.faults.length) throw Error(node.report.fit.summary);
    const page = html
      .replace(
        '<body>',
        `<body><script>const original=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{if(b.type==='model/gltf-binary')window.latest=b;return original(b)}</script>`,
      )
      .replace(
        '</body>',
        () =>
          `<script>addEventListener('load',()=> (${exercise})('${key}').catch(e=>parent.postMessage({error:e.message},'*')))</script></body>`,
      );
    const value = await inChrome(
      '',
      `new Promise(done=>{
 const frame=document.createElement('iframe');frame.sandbox='allow-scripts allow-downloads';
 addEventListener('message',async e=>{if(e.source!==frame.contentWindow)return;const {error,bytes,ms,heap}=e.data;
 if(error)return done({error});
 const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
 const len=new DataView(bytes).getUint32(12,true),doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,len)));
 const parts=doc.meshes.flatMap(m=>m.primitives.map(p=>{const a=doc.accessors[p.attributes.POSITION],v=doc.bufferViews[a.bufferView];return new Uint8Array(bytes,28+len+(v.byteOffset??0)+(a.byteOffset??0),a.count*12)}));
 done({ms,heap,model:{shapes:await digest(await new Blob(parts).arrayBuffer()),glb:await digest(bytes),record:doc.asset.extras.recordSHA256,bytes:bytes.byteLength}})});
 frame.srcdoc=${JSON.stringify(page)};document.body.append(frame)})`,
      { timeout: 160000 },
    );
    if (value.error) throw Error(value.error);
    result.browser = value;
    result.same = !!result.node.record && JSON.stringify(result.node) === JSON.stringify(value.model);
  } catch (e) {
    result.error = e.message.slice(0, 500);
  }
  console.log(
    key,
    result.same,
    result.node?.bytes,
    result.browser?.ms,
    result.browser?.heap,
    result.error ?? '',
  );
  if (!result.same) process.exitCode = 1;
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(output, null, 2));
}
