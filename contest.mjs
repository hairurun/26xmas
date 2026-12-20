export const modes = ['minority','max','min','average','count','clock','rps','lucky'];

export function startContest(mode, runners) {
  return { mode, active:[...runners], turn:0, total:0, answers:{}, heat:1 };
}

export function play(c, player, value) {
  const { active, answers, mode } = c;
  if (c.outcome || !active.includes(player) || !Number.isInteger(value))
    throw Error('現在は回答できません');
  if (mode === 'count') {
    if (active[c.turn] !== player || value < 1 || value > 3 || c.total + value > 21)
      throw Error('順番と数字を確認してください');
    c.total += value;
    c.previous = { player, value };
    if (c.total === 21) {
      c.outcome = { survivors:active.filter(i => i !== player), label:'21を言った人が脱落' };
    } else c.turn = (c.turn+1) % active.length;
    return;
  }

  const [low, high] = mode === 'clock' ? [0,Number.MAX_SAFE_INTEGER] :
    mode === 'rps' ? [0,2] :
    ['average','lucky'].includes(mode) ? [0,100] : mode === 'minority' ? [0,1] : [1,10];
  if (value < low || value > high || player in answers) throw Error('回答済み、または範囲外です');
  answers[player] = value;
  if (!active.every(i => i in answers)) return;

  const values = Object.values(answers);
  const frequency = n => values.filter(v => v === n).length;
  let label, survivors;
  if (mode === 'rps') {
    const wins = hand => frequency((hand+1)%3);
    const best = Math.max(...values.map(wins));
    label = '最多勝 ・ '+best+'勝';
    survivors = active.filter(i => wins(answers[i]) === best);
  } else if (mode === 'clock' || mode === 'lucky') {
    const target = mode === 'clock' ? 10000 : Math.floor(Math.random()*101);
    const distance = n => Math.abs(n-target);
    const best = Math.min(...values.map(distance));
    label = mode === 'clock' ? '最小誤差 '+best+'ミリ秒' : '当たりは '+target+' ・ 最小差 '+best;
    survivors = active.filter(i => distance(answers[i]) === best);
  } else if (mode === 'minority') {
    const a = frequency(0), b = frequency(1);
    label = `A が ${a}人 ・ B が ${b}人`;
    survivors = active.filter(i => frequency(answers[i]) < active.length/2);
  } else if (mode === 'average') {
    // Compare integer distances before rounding the displayed target.
    const numerator = 2 * values.reduce((sum,n) => sum+n,0);
    const denominator = 3 * active.length;
    const distance = n => Math.abs(denominator*n-numerator);
    const best = Math.min(...values.map(distance));
    label = '平均の 2/3 は '+(numerator/denominator).toFixed(2);
    survivors = active.filter(i => distance(answers[i]) === best);
  } else {
    const unique = values.filter(n => frequency(n) === 1);
    const best = mode === 'max' ? Math.max(...unique) : Math.min(...unique);
    label = unique.length ? '勝ち数字は '+best : '全員の数字が重複';
    survivors = active.filter(i => answers[i] === best);
  }
  c.outcome = { label, survivors:survivors.length ? survivors : active };
}

export function replay(c) {
  const ids = c.outcome.survivors;
  // Two players can never form a minority.
  const next = startContest(c.mode === 'minority' && ids.length === 2 ? 'max' : c.mode, ids);
  next.heat = c.heat + 1;
  if (c.mode === 'count') next.turn = c.turn % ids.length;
  return next;
}

export function publicContest(c, me) {
  if (!c) return null;
  const {answers,...view} = c;
  return c.outcome ? c : {...view, submitted:Object.keys(answers).map(Number), own:answers[me]};
}
