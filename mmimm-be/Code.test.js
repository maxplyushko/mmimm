const assert = require('node:assert');
global.PropertiesService = { getScriptProperties: () => ({ getProperty: () => '' }) };
global.Utilities = { getUuid: () => Math.random().toString(36).slice(2) };
const { validateExpense, listExpenses, route, HttpError } = require('./Code.js');

assert.deepStrictEqual(validateExpense({ amount: '12.5', category: 'x', date: '2026-01-02' }).amount, '12.5');
for (const bad of [{ amount: '0', category: 'x' }, { amount: '1.234', category: 'x' }, { amount: '1', category: '' }, { amount: '1', category: 'x', date: 'nope' }])
  assert.throws(() => validateExpense(bad), HttpError);

const u1 = { id: 'u1', name: 'A', group_id: 'g' }, u2 = { id: 'u2', name: 'B', group_id: 'g' };
const doc = { users: [u1, u2], groups: [], categories: null, expenses: [
  { id: 'a', user_id: 'u1', group_id: 'g', date: '2026-01-01', created_at: '1', private: false },
  { id: 'b', user_id: 'u1', group_id: 'g', date: '2026-01-02', created_at: '1', private: true },
  { id: 'c', user_id: 'u2', group_id: 'g', date: '2026-01-03', created_at: '1', private: false },
] };
assert.deepStrictEqual(listExpenses(doc, u2, { scope: 'group' }).map((e) => e.id), ['c', 'a']);
assert.deepStrictEqual(listExpenses(doc, u1, { scope: 'group' }).map((e) => e.id), ['c', 'b', 'a']);
assert.deepStrictEqual(listExpenses(doc, u1, {}).map((e) => e.id), ['b', 'a']);
assert.throws(() => route(doc, u2, 'DELETE', '/expenses/a'), HttpError);
route(doc, u1, 'DELETE', '/expenses/a');
assert.strictEqual(doc.expenses.length, 2);
console.log('ok');
