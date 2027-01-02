// Preload only into the isolated package test process and its children.

import udp from 'node:dgram';
import dns from 'node:dns';
import { appendFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';

const file = process.env.KILN_ATTEMPTS;
if (!file) throw Error('Missing test counter');
function deny(api) {
  return () => {
    appendFileSync(file, api + '\n');
    throw Error('Offline install check blocked ' + api);
  };
}
net.Socket.prototype.connect = deny('connect');
udp.Socket.prototype.send = deny('datagram');
for (const methods of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype]) {
  for (const name of Object.getOwnPropertyNames(methods)) {
    if (/^(lookup|resolve|reverse)/.test(name)) methods[name] = deny(name);
  }
}
syncBuiltinESMExports();
