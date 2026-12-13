// node --test scripts/branches.test.mjs (Node 22.18+)
import test from 'node:test';
import assert from 'node:assert/strict';
import { roomFamilies } from '../src/chat/branches.ts';

const room = (id, parent, createdAt = 0) => ({ id, parent: parent && { id: parent }, createdAt });
const groups = rooms => roomFamilies(rooms, (a, b) => b.createdAt - a.createdAt)
  .map(({ root, below }) => [root.id, ...below.map(c => c.id)]);

test('뿌리는 최근순, 분기는 생성순으로 자식까지 묶는다', () => {
  const rooms = [room('a'), room('b', 'a', 3), room('c', 'a', 1), room('d', 'c', 4), room('e', 'gone', 2)];
  assert.deepEqual(groups(rooms), [['e'], ['a', 'c', 'd', 'b']]);
  assert.deepEqual(groups(rooms.slice(1)), [['b'], ['e'], ['c', 'd']]);
});

test('순환, 자기 참조, 끊긴 부모가 섞여도 방을 빠뜨리거나 중복하지 않는다', () => {
  const rooms = [room('leaf', 'a'), room('b', 'a'), room('a', 'b'), room('self', 'self'), room('orphan', 'gone')];
  const result = groups(rooms);
  assert.deepEqual(result.flat().sort(), rooms.map(r => r.id).sort());
  assert.equal(result.length, 3);
  assert.equal(result.find(g => g.includes('leaf')).length, 3);
});

test('깊은 분기도 호출 스택과 무관하게 펼친다', () => {
  const rooms = Array.from({ length: 20000 }, (_, i) => room(String(i), i ? String(i - 1) : undefined));
  assert.deepEqual(groups(rooms), [rooms.map(c => c.id)]);
});
