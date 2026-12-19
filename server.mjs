import { modes, startContest, play, replay, publicContest } from './contest.mjs';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';

const db = new DatabaseSync(process.env.DERBY_DB || 'derby.sqlite');
db.exec('CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, data TEXT)');
const get = db.prepare('SELECT data FROM rooms WHERE id=?');
const put = db.prepare('INSERT OR REPLACE INTO rooms VALUES (?,?)');
const check = (ok, message) => { if (!ok) throw new Error(message); };

function update(room, key, req) {
  const { people, runners, phase, bets } = room;
  const { action, i, amt } = req;
  const me = people.findIndex(p => p.key === key);
  check(req.stage === room.stage, '進行状況が変わりました。画面をご確認ください');
  if (action === 'join') {
    const name = String(req.name ?? '').trim();
    check(phase === 'entry' && me === -1 && people.length < 60, '現在は参加できません');
    check(name && name.length <= 20 && !people.some(p => p.name === name), '別の名前を20文字以内で入力してください');
    people.push({ key, name, coins: room.initial, debt: 0 });
    return;
  }
  if (action === 'bet' || action === 'loan') {
    check(me >= 0 && phase === 'bet', '受付時間外です');
    const p = people[me];
    if (action === 'loan') {
      check(p.coins === 0, 'コインが残っています');
      p.coins += 100;
      p.debt += 100;
    } else if (i === -1) delete bets[me];
    else {
      check(runners.includes(i) && Number.isSafeInteger(amt) && amt > 0 && amt <= p.coins,
        '出走者と持ちコイン以内の正の整数を指定してください');
      bets[me] = { r: i, amt };
    }
    return;
  }
  const contest = room.contest;
  if (phase === 'race' && contest && action === 'answer') {
    play(contest, me, req.value);
    if (contest.outcome || contest.mode === 'count') room.stage++;
    return;
  }
  check(room.host === key, '主催者専用です');
  const rows = Object.entries(bets).map(([id,b]) => ({ i: Number(id), ...b }));
  if (phase === 'entry' && action === 'open') {
    const ids = [...new Set(req.runners)];
    check(ids.length >= 2 && ids.every(n => Number.isInteger(n) && people[n]), '出走者を2人以上選んでください');
    check(typeof req.game === 'string' && req.game.trim() && req.game.length <= 200, '競技を入力してください');
    room.mode = modes.includes(req.mode) ? req.mode : null;
    check(room.mode !== 'minority' || ids.length >= 3, '少数派ゲームは3人以上で遊べます');
    room.game = req.game.trim();
    room.runners = ids;
    room.phase = 'bet';
  } else if (phase === 'bet' && action === 'close') {
    check(rows.length, 'まだ誰も賭けていません');
    for (const x of rows) people[x.i].coins -= x.amt;
    if (room.mode) room.contest = startContest(room.mode, runners);
    room.phase = 'race';
  } else if (phase === 'race' && action === 'replay' && contest?.outcome?.survivors.length > 1) {
    room.contest = replay(contest);
  } else if (phase === 'race' && action === 'void') {
    delete room.contest;
    for (const x of rows) people[x.i].coins += x.amt;
    room.phase = 'bet';
  } else if (phase === 'race' && action === 'win') {
    if (contest) check(contest.outcome?.survivors.length === 1 && contest.outcome.survivors[0] === i, '判定結果を確認してください');
    check(runners.includes(i), '出走者を選んでください');
    const total = rows.reduce((s,x) => s+x.amt, 0);
    const pool = rows.reduce((s,x) => s+(x.r === i ? x.amt : 0), 0);
    for (const x of rows) {
      x.pay = x.r === i ? Math.floor(total*x.amt/pool) : 0;
      people[x.i].coins += x.pay;
    }
    room.last = { w: i, rows };
    room.phase = 'result';
  } else if (phase === 'result' && action === 'next') {
    delete room.contest;
    delete room.mode;
    room.round++;
    Object.assign(room, { phase: 'entry', bets: {}, runners: [], last: null, game: '' });
  } else if (phase === 'result' && action === 'finish') room.phase = 'final';
  else throw new Error('現在は操作できません');
  room.stage++;
}

function api(id, key, req) {
  check(/^[a-f0-9]{64}$/.test(key), '端末情報がありません');
  if (id === 'new') {
    check(req?.action === 'create' && [500,1000,3000].includes(req.initial), '初期枚数を確認してください');
    id = randomBytes(10).toString('hex');
    put.run(id, JSON.stringify({ host:key, initial:req.initial, stage:0, round:1,
      people:[], runners:[], bets:{}, phase:'entry' }));
    return { id };
  }
  const data = get.get(id);
  check(data, '部屋が見つかりません');
  const room = JSON.parse(data.data);
  if (req) {
    update(room, key, req);
    put.run(id, JSON.stringify(room));
  }
  // Never send device credentials or individual predictions before the result.
  const { host, people, bets, contest, ...state } = room;
  const me = people.findIndex(p => p.key === key);
  return { ...state, contest:publicContest(contest, me), host:host === key, me, mine:bets[me],
    people:people.map(({name,coins,debt},i) => ({name,coins,debt,submitted:!!bets[i]})),
    count:Object.keys(bets).length, amounts:room.runners.map(r => ({r, amt:Object.values(bets).reduce((n,b) => n+(b.r===r?b.amt:0),0)})) };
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
