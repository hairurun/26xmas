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
  assert.equal(view('a').mine.r,0);
  assert.equal(view('c').mine,undefined);
  batch({host:{action:'close'}});
  batch({a:{action:'answer',value:10}});
  assert.equal(view('b').contest.own,undefined);
  assert.equal(JSON.parse(room.public).contest.answers,undefined);
  batch({b:{action:'answer',value:20},c:{action:'answer',value:60}});
  batch({host:{action:'win',i:1}});
  assert.equal(view('b').people[1].coins,1100);
});
