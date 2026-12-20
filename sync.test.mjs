import test from 'node:test';
import assert from 'node:assert/strict';
import {newNode,processRequests} from './sync.mjs';

function game(kind){
  const room=newNode('host',{action:'create',kind,initial:1000});
  const view=key=>JSON.parse(room.views[key].json);
  function batch(commands){
    const {stage}=view('host');
    room.requests=Object.fromEntries(Object.entries(commands).map(([uid,body])=>
      [uid,JSON.stringify({token:'x'.repeat(32),body:{stage,...body}})]));
    processRequests(room);
    assert.equal(processRequests(room),undefined);
  }
  batch({a:{action:'join',name:'A'},b:{action:'join',name:'B'},c:{action:'join',name:'C'}});
  return {room,view,batch};
}

test('庶民ハンターは本人のお題だけを配り、主催者が発表後に全員へ公開する',()=>{
  const {room,view,batch}=game('hunter');
  batch({host:{action:'deal',seconds:180}});
  const publicView=JSON.parse(room.public);
  assert.equal(publicView.word,undefined);
  assert.equal(view('host').word,undefined);
  const players=['a','b','c'].map(view);
  assert.equal(new Set(players.map(p=>p.word)).size,2);
  for(const p of [...players,publicView]){
    for(const field of ['wolves','pair','previous'])assert.equal(p[field],undefined);
    assert.deepEqual(Object.keys(p.people[0]),['name']);
  }
  batch({host:{action:'talk'}});
  batch({a:{action:'reveal'}});
  assert.ok(room.views.a.error);
  assert.equal(view('a').phase,'talk');
  batch({host:{action:'reveal'}});
  const {wolves,pair}=view('a');
  assert.equal(wolves.length,1);
  assert.equal(players[wolves[0]].word,pair[1]);
  batch({host:{action:'again'}});
  assert.equal(view('a').people.length,3);
  assert.equal(view('a').word,undefined);
  batch({host:{action:'deal',seconds:120}});
  assert.ok(!pair.includes(view('a').word));
});

test('ダービーは各自の予想と未確定の回答をほかの人に配らない',()=>{
  const {room,view,batch}=game('derby');
  batch({host:{action:'open',game:'平均',mode:'average',runners:[0,1,2]}});
  batch({a:{action:'bet',i:0,amt:100},b:{action:'bet',i:1,amt:100}});
  assert.equal(view('a').mine[0].r,0);
  assert.equal(view('c').mine,undefined);
  batch({host:{action:'close'}});
  batch({a:{action:'answer',value:10}});
  assert.equal(view('b').contest.own,undefined);
  assert.equal(JSON.parse(room.public).contest.answers,undefined);
  batch({b:{action:'answer',value:20},c:{action:'answer',value:60}});
  batch({host:{action:'win',i:1}});
  assert.equal(view('b').people[1].coins,1100);
});

test('複数人への賭けはまとめて変更・取消・返金し、的中分だけ払い戻す',()=>{
  const {room,view,batch}=game('derby');
  batch({host:{action:'open',game:'レース',runners:[0,1]}});
  const bet=(...picks)=>batch({a:{action:'bet',picks}});
  const picks=[{r:0,amt:200},{r:1,amt:100}];
  bet(...picks);
  for(const bad of [[{r:0,amt:901},picks[1]],[picks[1],picks[1]],[{r:2,amt:1}],[{r:1,amt:0.5}],[]]){
    bet(...bad);
    assert.ok(room.views.a.error);
    assert.deepEqual(view('a').mine,picks);
  }
  bet(picks[1]);
  assert.deepEqual(view('a').mine,[picks[1]]);
  batch({a:{action:'bet',i:-1}});
  assert.equal(view('b').count,0);
  bet(...picks);
  batch({b:{action:'bet',i:1,amt:300}});
  assert.equal(view('c').count,2);
  assert.equal(view('c').mine,undefined);
  assert.deepEqual(view('c').amounts,[{r:0,amt:200},{r:1,amt:400}]);
  const balances=()=>view('c').people.map(p=>p.coins);
  batch({host:{action:'close'}});
  assert.deepEqual(balances(),[700,700,1000]);
  batch({host:{action:'void'}});
  assert.deepEqual(balances(),[1000,1000,1000]);
  batch({host:{action:'close'}});
  batch({host:{action:'win',i:1}});
  assert.deepEqual(balances(),[850,1150,1000]);
  assert.deepEqual(view('c').last.rows.map(x=>x.pay),[0,150,450]);
});

test('ミニゲームは全員参加で回答を伏せ、主催者だけが次のゲームに移れる',()=>{
  const {room,view,batch}=game('mini');
  batch({host:{action:'open',game:'じゃんけん',mode:'rps'}});
  batch({a:{action:'answer',value:0}});
  assert.equal(view('b').contest.answers,undefined);
  assert.equal(view('a').contest.own,0);
  batch({b:{action:'answer',value:1},c:{action:'answer',value:1}});
  assert.deepEqual(view('c').contest.outcome.survivors,[0]);
  batch({a:{action:'lobby'}});
  assert.ok(room.views.a.error);
  batch({host:{action:'lobby'}});
  assert.equal(view('a').phase,'entry');
  assert.equal(view('a').people.length,3);
});
