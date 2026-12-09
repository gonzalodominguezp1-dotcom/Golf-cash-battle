import test from 'node:test';
import assert from 'node:assert/strict';
import { crowdHop, nodeFlags } from '../src/game/render/courseModelRules.js';

test('nodeFlags: anim_crowd_00 es público animado', () => {
  const f = nodeFlags('anim_crowd_00');
  assert.equal(f.anim, true);
  assert.equal(f.kind, 'crowd');
  assert.equal(nodeFlags('nocast_anim_crowd_03').kind, 'crowd');
});

test('crowdHop: finito, entre 0 y amp para cualquier t', () => {
  for (const amp of [0.12, 0.3]) {
    for (let t = -50; t < 500; t += 0.037) {
      const y = crowdHop(t, 1.3, amp);
      assert.ok(Number.isFinite(y));
      assert.ok(y >= 0 && y <= amp + 1e-12, `t=${t} y=${y}`);
    }
  }
  assert.ok(Number.isFinite(crowdHop(1e9, 0)));
});

test('crowdHop: salta de verdad y cambia con la fase', () => {
  let max = 0, differs = false;
  for (let t = 0; t < 30; t += 0.05) {
    const a = crowdHop(t, 0), b = crowdHop(t, 2);
    max = Math.max(max, a);
    if (Math.abs(a - b) > 1e-6) differs = true;
  }
  assert.ok(max > 0.05);
  assert.ok(differs);
  assert.equal(crowdHop(3.3, 0.7), crowdHop(3.3, 0.7));
});
