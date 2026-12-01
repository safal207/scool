const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const KEY = 'ai-path-codequest-v1';
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

// A fresh document each time; the same backing map models browser storage on reload.
// This is a logic harness, not a real browser test.
function load(store = new Map()) {
  const elements = new Map();
  function element() {
    return { textContent: '', value: '', style: {}, hidden: false, disabled: false,
      children: [], classList: { add() {} }, attributes: {},
      addEventListener() {}, setAttribute(k, v) { this.attributes[k] = String(v); },
      replaceChildren() { this.children = []; }, append(child) { this.children.push(child); } };
  }
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) elements.set(id, element());
  const get = id => { assert.ok(elements.has(id), 'Missing #' + id); return elements.get(id); };
  vm.runInNewContext(script, { document: { getElementById: get, createElement: element },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } });
  return { get, store, answer: n => get('choices').children[n].onclick(), next: () => get('next').onclick(),
    reload: () => load(store), check(n) {
      assert.equal(get('xp').textContent, n * 20 + ' XP');
      assert.equal(get('score').textContent, n + '/5');
      assert.equal(get('track').attributes['aria-valuenow'], String(n));
    } };
}

test('correct answer survives reload before Next', () => {
  let p = load(); p.answer(0); p.check(1); assert.equal(p.store.get(KEY), '1');
  p = p.reload(); p.check(1); assert.equal(p.get('step').textContent, 'Задание 2 из 5');
});
test('wrong answer does not save or award XP', () => {
  let p = load(); p.answer(1); p.check(0); assert.equal(p.store.has(KEY), false); p.reload().check(0);
});
test('repeated correct click and Next do not double-award', () => {
  let p = load(); p.answer(0); p.answer(0); p.check(1); p.next(); p = p.reload(); p.check(1);
  p.answer(1); p.check(2); p.reload().check(2);
});
test('final answer persists completion before Finish', () => {
  let p = load(new Map([[KEY, '4']])); p.answer(2); p.check(5);
  p = p.reload(); p.check(5); assert.equal(p.get('win').hidden, false); assert.equal(p.get('quiz').hidden, true);
});
test('restart clears saved progress', () => {
  let p = load(new Map([[KEY, '5']])); p.get('restart').onclick(); p = p.reload(); p.check(0); assert.equal(p.store.get(KEY), '0');
});
test('existing numeric progress remains compatible', () => {
  const p = load(new Map([[KEY, '3']])); p.check(3); assert.equal(p.get('step').textContent, 'Задание 4 из 5');
});
test('invalid saved values fall back to zero', () => {
  for (const v of ['invalid', '-1', '6', '1.5']) load(new Map([[KEY, v]])).check(0);
});
