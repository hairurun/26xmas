import { networkInterfaces } from 'node:os';
import { once } from 'node:events';

process.env.HOST = '0.0.0.0';
const {server} = await import('./server.mjs');
if (!server.listening) await once(server,'listening');
const addresses = Object.values(networkInterfaces()).flat()
  .filter(a => a.family === 'IPv4' && !a.internal)
  .map(a => a.address);
console.log('主催者は、PCと同じWi-Fiに接続したスマホで以下のURLを開いてください。');
for (const ip of addresses) console.log('http://'+ip+':'+server.address().port+'/');
if (!addresses.length) console.log('ネットワークに接続して起動し直してください。');
console.log('「複数端末で部屋を作る」を押し、招待リンクを参加者に共有してください。');
console.log('終了するまでこの画面を開いたままにしてください。停止は Ctrl+C です。');
