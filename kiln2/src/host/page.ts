import { type Job, prepare, type Result } from '../link/compile.js';
import { source } from './realm.js';

// Only the fixed bridge is HTML. The asset crosses a private port as data,
// so a closing script tag in a comment or a string has no special meaning.
const bridge = `<!doctype html><meta http-equiv="Content-Security-Policy"
content="default-src 'none'; connect-src 'none'; worker-src blob:; script-src 'unsafe-inline' 'wasm-unsafe-eval'; base-uri 'none'">
<script>
addEventListener('message',event=>{
 if(event.source!==parent||!event.ports[0])return;
 const port=event.ports[0];
 const url=URL.createObjectURL(new Blob([event.data],{type:'text/javascript'}));
 const worker=new Worker(url);
 URL.revokeObjectURL(url);
 worker.onmessage=e=>{worker.terminate();port.postMessage(e.data)};
 worker.onerror=()=>{worker.terminate();port.postMessage(null)};
},{once:true})
</script>`;

export async function execute(job: Job, timeout = 15000): Promise<Result> {
  const { issues, script } = prepare(job);
  if (issues.length) return { issues };
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.setAttribute('sandbox', 'allow-scripts');
  const { port1, port2 } = new MessageChannel();
  const failed = (message: string) => ({
    issues: [{ file: job.entry, line: 1, code: 'host', message }],
  });
  try {
    return await new Promise<Result>((done) => {
      const timer = setTimeout(() => done(failed('The page build exceeded its deadline.')), timeout);
      port1.onmessage = ({ data }) => {
        clearTimeout(timer);
        try {
          if (typeof data !== 'string' || data.length > 128 * 1024 * 1024) throw Error();
          done(JSON.parse(data));
        } catch {
          done(failed('The worker stopped before returning a complete record.'));
        }
      };
      frame.onload = () => {
        const text = `(${source(job, script).replace(/^"use strict";/, '')}).then(v=>postMessage(v)).catch(e=>postMessage(JSON.stringify({issues:[{file:'worker',line:1,message:e.message}]})))`;
        frame.contentWindow?.postMessage(`"use strict";${text}`, '*', [port2]);
      };
      frame.srcdoc = bridge;
      document.body.append(frame);
    });
  } finally {
    port1.close();
    frame.remove();
  }
}
