import test from 'node:test';
import assert from 'node:assert/strict';

test('参加者の権限、締切、返金、払戻しと最終順位', async t => {
  process.env.PORT = '0';
  process.env.HOST = '127.0.0.1';
  process.env.DERBY_DB = ':memory:';
  const { server } = await import('./server.mjs');
  t.after(() => server.close());
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  let id = 'new', stage = 0;
  async function call(key, action, fields = {}, expected = 200) {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/${id}`, {
      method: action ? 'POST' : 'GET',
      headers: { 'X-Device': key.repeat(64) },
      body: action ? JSON.stringify({stage, action, ...fields}) : undefined
    });
    const data = await res.json();
    assert.equal(res.status, expected, data.error);
    assert.ok(!JSON.stringify(data).includes('a'.repeat(64)));
    if (data.stage != null) stage = data.stage;
    return data;
  }
  id = (await call('a','create',{initial:500})).id;
  await call('b','join',{name:'梅'});
  await call('c','join',{name:'桃'});
  await call('a','open',{game:'競走', runners:[0,1]});
  await call('b','bet',{i:1,amt:501},400);
  await call('b','bet',{i:1,amt:100});
  await call('b','bet',{i:0,amt:200});
  assert.equal((await call('c')).mine, undefined);
  await call('c','bet',{i:1,amt:100});
  await call('c','close',{},400);
  await call('a','close');
  await call('b','bet',{i:0,amt:1},400);
  await call('b','win',{i:0},400);
  assert.equal((await call('a','void')).people[0].coins,500);
  await call('b','bet',{i:1,amt:50,stage:1},400);
  await call('a','close');
  await call('a','win',{i:0});
  await call('a','win',{i:0},400);
  await call('b','finish',{},400);
  await call('a','finish');
  const result = await call('b');
  assert.equal(result.phase,'final');
  assert.deepEqual(result.people.map(p=>p.coins),[600,400]);
});
