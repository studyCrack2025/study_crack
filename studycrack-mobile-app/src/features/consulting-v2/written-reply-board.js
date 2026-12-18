const groups = ['ga','na','da'];
const choiceKey = value => typeof value === 'string' && /^PICK_[0-9a-f]{32}$/u.test(value);
export const blankBoard = () => ({ pins: {}, current: [], focus: [], excluded: [], schools: [], alternatives: false });
export const validBoardRow = r => choiceKey(r?.key) && groups.includes(r.group) && typeof r.label === 'string' && r.label.length <= 400 && typeof r.school === 'string' && r.school.length <= 100;
export function readReplyBoard(view) {
  if (!view || ![view.current,view.compared,view.selections].every(list => Array.isArray(list) && list.length <= 27 && list.every(validBoardRow))) return null;
  const b = view.controls;
  const choices = Object.fromEntries([...view.current,...view.compared,...view.selections].map(row => [row.key,row]));
  if (!b || !b.pins || ![b.current,b.focus,b.excluded].every(list => Array.isArray(list) && list.every(k => choiceKey(k) && choices[k]))
      || !Array.isArray(b.schools) || !b.schools.every(k => typeof k === 'string') || typeof b.alternatives !== 'boolean'
      || !Object.entries(b.pins).every(([g,k]) => groups.includes(g) && (k === 'empty' || choiceKey(k) && choices[k]?.group === g))) return null;
  return { board: { ...b, current: view.current.map(r => r.key) }, choices, compared: view.compared };
}
export function correctBoard(state, action, row) {
  if (action === 'reset') return { board: blankBoard(), choices: {}, compared: [] };
  const choices = row?.key ? { ...state.choices, [row.key]: row } : state.choices;
  const b = state.board, pins = { ...b.pins }, next = { ...b, pins };
  const remove = key => {
    next.focus = next.focus.filter(k => k !== key);
    next.current = next.current.filter(k => k !== key);
    if (pins[choices[key].group] === key) delete pins[choices[key].group];
  };
  if (action === 'unlock') delete pins[row.group];
  if (action === 'pin' || action === 'empty') {
    for (const key of [...next.current,...next.focus]) if (choices[key].group === row.group) remove(key);
    pins[row.group] = action === 'empty' ? 'empty' : row.key;
  }
  if (action === 'pin' || action === 'focus') {
    next.excluded = b.excluded.filter(k => k !== row.key);
    next.schools = b.schools.filter(k => k !== row.school);
    if (action === 'focus') {
      if (pins[row.group] !== row.key) delete pins[row.group];
      next.focus = [...new Set([...b.focus,row.key])];
      next.alternatives = false;
    }
  }
  if (action === 'unfocus') next.focus = b.focus.filter(k => k !== row.key);
  if (action === 'exclude') { remove(row.key); next.excluded = [...new Set([...b.excluded,row.key])]; }
  if (action === 'allow') next.excluded = b.excluded.filter(k => k !== row.key);
  if (action === 'school') {
    for (const r of Object.values(choices)) if (r.school === row.school) remove(r.key);
    next.schools = [...new Set([...b.schools,row.school])];
  }
  if (action === 'allow-school') next.schools = b.schools.filter(s => s !== row.school);
  if (action === 'alternatives') { next.alternatives = !b.alternatives; next.focus = []; }
  return { ...state, choices, board: next };
}
