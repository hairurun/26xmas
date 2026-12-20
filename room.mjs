import { modes, startContest, play, replay, publicContest } from './contest.mjs';
const words=[['シャンパン','シャンメリー'],['ブッシュ・ド・ノエル','コンビニのロールケーキ'],['キャビア','いくら'],['ローストチキン','からあげ'],['暖炉','こたつ'],['舞踏会','盆踊り'],['シャンデリア','ミラーボール'],['ティーカップ','マグカップ'],['別荘','実家'],['リムジン','路線バス'],['香水','柔軟剤'],['ティアラ','カチューシャ'],['執事','お母さん'],['アフタヌーンティー','ドリンクバー'],['トリュフ','しいたけ'],['ペルシャ猫','三毛猫'],['グランドピアノ','鍵盤ハーモニカ'],['オペラ鑑賞','カラオケ'],['宝石箱','お菓子の缶'],['フィナンシェ','カステラ'],['クリスマスディナー','鍋パーティー'],['サンタクロース','宅配便のお兄さん'],['燭台','懐中電灯'],['クルーズ船','フェリー']];
const check = (ok, message) => { if (!ok) throw new Error(message); };

// Earlier rooms saved one object per bettor.
function selections(bet) {
  return Array.isArray(bet) ? bet : [bet];
}

export function update(room, key, req) {
  const { people, runners, phase, bets } = room;
  const { action, i, amt } = req;
  const me = people.findIndex(p => p.key === key);
  check(req.stage === room.stage, '進行状況が変わりました。画面をご確認ください');
  if (action === 'join') {
    const name = String(req.name ?? '').trim();
    check(phase === 'entry' && me === -1 && people.length < (room.kind==='hunter'?12:60), '現在は参加できません');
    check(name && name.length <= 20 && !people.some(p => p.name === name), '別の名前を20文字以内で入力してください');
    people.push({ key, name, coins: room.initial, debt: 0 });
    return;
  }
  if (room.kind === 'hunter') return hunter(room,key,req);
  const mini = room.kind === 'mini';
  if (mini) {
    check(['open','answer','replay','lobby'].includes(action),'この部屋では使えません');
    if (action === 'lobby') {
      check(key === room.host && phase === 'race','主催者専用です');
      Object.assign(room,{phase:'entry',contest:null,runners:[],mode:null,game:'',stage:room.stage+1,round:room.round+1});
      return;
    }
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
      const picks = req.picks === undefined ? [{r:i,amt}] : req.picks;
      check(Array.isArray(picks) && picks.length && picks.length <= runners.length, '賭け先を選んでください');
      const seen = new Set();
      let sum = 0;
      const next = picks.map(pick => {
        check(pick && runners.includes(pick.r) && !seen.has(pick.r), '賭け先が無効または重複しています');
        check(Number.isSafeInteger(pick.amt) && pick.amt > 0, '枚数は1以上の整数で入力してください');
        seen.add(pick.r);
        sum += pick.amt;
        return {r:pick.r,amt:pick.amt};
      });
      check(sum <= p.coins, '合計が持ちコインを超えています');
      bets[me] = next;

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
  const rows = Object.entries(bets).flatMap(([id,b]) => selections(b).map(({r,amt}) => ({i:Number(id),r,amt})));
  if (phase === 'entry' && action === 'open') {
    const ids = mini ? people.map((_,i)=>i) : [...new Set(req.runners)];
    check(ids.length >= 2 && ids.every(n => Number.isInteger(n) && people[n]), '出走者を2人以上選んでください');
    check(typeof req.game === 'string' && req.game.trim() && req.game.length <= 200, '競技を入力してください');
    check(!mini || modes.includes(req.mode),'ゲームを選んでください');
    room.mode = modes.includes(req.mode) ? req.mode : null;
    check(room.mode !== 'minority' || ids.length >= 3, '少数派ゲームは3人以上で遊べます');
    room.game = req.game.trim();
    room.runners = ids;
    room.phase = mini ? 'race' : 'bet';
    if (mini) room.contest = startContest(room.mode, ids);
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
    room.phase = mini ? 'race' : 'bet';
    if (mini) room.contest = startContest(room.mode, ids);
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


export function createRoom(key, req) {
  check(req?.action === 'create' && [500,1000,3000].includes(req.initial), '初期枚数を確認してください');
  return { host:key, kind:['hunter','mini'].includes(req.kind)?req.kind:'derby', initial:req.initial,
    stage:0, round:1, people:[], runners:[], bets:{}, phase:'entry' };
}

function hunter(room,key,req) {
  const n=room.people.length;
  check(room.host===key,'主催者専用です');
  if (room.phase==='entry' && req.action==='deal') {
    check(n>=3 && n<=12,'参加者を3〜12人にしてください');
    check([120,180,300].includes(req.seconds),'時間を選択してください');
    const choices=words.filter(pair=>pair[0]!==room.previous);
    const pair=choices[Math.floor(Math.random()*choices.length)];
    room.previous=pair[0];
    room.pair=Math.random()<0.5 ? [...pair].reverse() : pair;
    const ids=room.people.map((_,i)=>i);
    room.wolves=[];
    while(room.wolves.length<(n>=7?2:1)){
      room.wolves.push(ids.splice(Math.floor(Math.random()*ids.length),1)[0]);
    }
    room.seconds=req.seconds;
    room.phase='dealt';
  } else if (room.phase==='dealt' && req.action==='talk') {
    room.until=Date.now()+room.seconds*1000;
    room.phase='talk';
  } else if (room.phase==='talk' && req.action==='reveal') {
    room.phase='result';
  } else if (room.phase==='result' && req.action==='again') {
    room.round++;
    room.phase='entry';
    delete room.wolves;
    delete room.pair;
    delete room.until;
  } else throw Error('現在は操作できません');
  room.stage++;
}

export function view(room,key) {
  if(room.kind==='hunter'){
    const {kind,stage,round,phase,seconds,until,people,wolves,pair}=room;
    const me=people.findIndex(p=>p.key===key);
    const state={kind,stage,round,phase,seconds,until,me,host:room.host===key,
      people:people.map(p=>({name:p.name}))};
    if(phase==='result') return {...state,wolves,pair};
    if(pair && me>=0) state.word=pair[wolves.includes(me)?1:0];
    return state;
  }
  // Never send device credentials or individual predictions before the result.
  const { host, people, bets, contest, ...state } = room;
  const me = people.findIndex(p => p.key === key);
  const totals = new Map(room.runners.map(r=>[r,0]));
  for (const bet of Object.values(bets)) {
    for (const {r,amt} of selections(bet)) totals.set(r,totals.get(r)+amt);
  }
  return { ...state, contest:publicContest(contest, me), host:host === key, me, mine:bets[me] ? selections(bets[me]) : undefined,
    people:people.map(({name,coins,debt},i) => ({name,coins,debt,submitted:!!bets[i]})),
    count:Object.keys(bets).length, amounts:Array.from(totals,([r,amt])=>({r,amt})) };
}
