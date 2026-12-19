import {createRoom,update,view} from './room.mjs';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';

const db = new DatabaseSync(process.env.DERBY_DB || 'derby.sqlite');
db.exec('CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, data TEXT)');
const get = db.prepare('SELECT data FROM rooms WHERE id=?');
const put = db.prepare('INSERT OR REPLACE INTO rooms VALUES (?,?)');
const check = (ok, message) => { if (!ok) throw new Error(message); };

function api(id, key, req) {
  check(/^[a-f0-9]{64}$/.test(key), '端末情報がありません');
  if (id === 'new') {
    id = randomBytes(10).toString('hex');
    put.run(id, JSON.stringify(createRoom(key,req)));
    return { id };
  }
  const data = get.get(id);
  check(data, '部屋が見つかりません');
  const room = JSON.parse(data.data);
  if (req) {
    update(room, key, req);
    put.run(id, JSON.stringify(room));
  }
  return view(room,key);
}

export const server = createServer(async (req,res) => {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  try {
    const path = decodeURIComponent(req.url.split('?')[0]);
    if (path === '/' || path === '/26クリスマス会合.html') {
      res.setHeader('Content-Type','text/html; charset=utf-8');
      return res.end(await readFile(new URL('./26クリスマス会合.html',import.meta.url)));
    }
    if (!/^\/api\/(new|[a-f0-9]{20})$/.test(path)) return res.writeHead(404).end();
    res.setHeader('Content-Type','application/json');
    let body;
    if (req.method === 'POST') {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        check(raw.length <= 4096, '入力が長すぎます');
      }
      body = JSON.parse(raw);
    } else check(req.method === 'GET','無効な操作です');
    res.end(JSON.stringify(api(path.slice(5),req.headers['x-device'],body)));
  } catch (err) {
    res.statusCode = 400;
    res.end(JSON.stringify({error:err.code || err instanceof SyntaxError ? '処理できませんでした' : err.message}));
  }
}).listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1');
