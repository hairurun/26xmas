import test from 'node:test';
import assert from 'node:assert/strict';
import { startContest, play, replay, publicContest } from './contest.mjs';

function run(mode, values) {
  const game = startContest(mode, values.map((_,i)=>i));
  values.forEach((v,i)=>play(game,i,v));
  return game;
}

test('少数派の同数再戦と2人決勝', () => {
  const tied = run('minority',[0,1,0,1]);
  assert.deepEqual(tied.outcome.survivors,[0,1,2,3]);
  assert.equal(replay(tied).mode,'minority');
  const final = replay(run('minority',[1,0,1,0,1]));
  assert.equal(final.mode,'max');
  assert.deepEqual(final.active,[1,3]);
  assert.deepEqual(run('minority',[1,0,1]).outcome.survivors,[1]);
});

test('重複した最大・最小を除外し、全員重複なら再戦', () => {
  assert.deepEqual(run('max',[10,10,4,6]).outcome.survivors,[3]);
  assert.deepEqual(run('min',[1,4,1,6]).outcome.survivors,[1]);
  assert.deepEqual(replay(run('max',[3,3])).active,[0,1]);
});

test('平均の3分の2、同点と非公開回答', () => {
  const c = startContest('average',[1,3,4]);
  assert.throws(()=>play(c,2,0));
  assert.throws(()=>play(c,1,101));
  play(c,1,10);
  assert.throws(()=>play(c,1,20));
  assert.equal(publicContest(c,3).answers,undefined);
  assert.equal(publicContest(c,3).own,undefined);
  play(c,3,20);
  play(c,4,60);
  assert.deepEqual(c.outcome.survivors,[3]);
  assert.deepEqual(run('average',[10,10,25]).outcome.survivors,[0,1]);
});

test('21で脱落し次の人から再開', () => {
  const c = startContest('count',[0,1,2]);
  assert.throws(()=>play(c,1,1));
  assert.throws(()=>play(c,0,4));
  for(let i=0;i<7;i++) play(c,i%3,3);
  const next = replay(c);
  assert.deepEqual(next.active,[1,2]);
  assert.equal(next.turn,0);
  assert.equal(next.total,0);
});

test('総当たりの最多勝、体感時間の同差、抽選の最短距離',()=>{
  assert.deepEqual(run('rps',[0,1,1,2]).outcome.survivors,[0]);
  assert.deepEqual(run('clock',[9999,10001,9700]).outcome.survivors,[0,1]);
  assert.throws(()=>run('clock',[-1,0]));
  assert.throws(()=>run('rps',[3,1]));
  const result=run('lucky',[0,1]).outcome;
  assert.deepEqual(result.survivors,result.label.startsWith('当たりは 0 ')?[0]:[1]);
});
