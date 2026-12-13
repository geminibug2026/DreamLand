import type { Chat } from '../lib/types';

type Compare = (a: Chat, b: Chat) => number;

/** 검색으로 부모가 빠지면 자식을 첫 줄에 둔다. 순환하는 가져오기 자료도 방마다 한 번만 표시한다. */
export function roomFamilies(rooms: Chat[], compare: Compare) {
  const byId = new Map(rooms.map(c => [c.id, c]));
  const roots: Chat[] = [], children = new Map<string, Chat[]>();
  for (const c of rooms) {
    const parent = c.parent?.id;
    if (!parent || !byId.has(parent)) roots.push(c);
    else {
      const siblings = children.get(parent);
      if (siblings) siblings.push(c);
      else children.set(parent, [c]);
    }
  }
  const seen = new Set<string>();
  const families: { root: Chat; below: Chat[] }[] = [];
  function visit(root: Chat) {
    const stack = [root], below: Chat[] = [];
    while (stack.length) {
      const c = stack.pop()!;
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      if (c !== root) below.push(c);
      const kids = children.get(c.id);
      if (!kids) continue;
      kids.sort((a, b) => a.createdAt - b.createdAt);
      for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
    }
    families.push({ root, below });
  }
  for (const root of roots.sort(compare)) visit(root);
  if (seen.size < byId.size) {
    for (let c of rooms) {
      if (seen.has(c.id)) continue;
      // 순환 고리 위에서 시작해야 고리에 매달린 다른 방도 함께 나온다.
      const path = new Set<string>();
      while (!path.has(c.id)) {
        path.add(c.id);
        c = byId.get(c.parent!.id)!;
      }
      visit(c);
    }
  }
  return families;
}
