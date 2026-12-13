// 대화 분기도 — 드림랜드 사각 에디토리얼 계통도 (1:1 실픽셀 선명한 가독성 · 직교 연결선 · 팬/줌)
import { useMemo, useRef, useState } from 'react';
import { Btn, Icon } from '../kit';
import { openModal, toast } from '../ui';
import { S } from '../lib/core';
import { go } from '../lib/router';
import { branch, roomName } from '../chat/actions';
import { cur } from '../chat/store';
import type { Chat } from '../lib/types';
import { t, fmtDate } from '../i18n';

interface TreeNode {
  chat: Chat;
  parentId: string | null;
  forkAt: number;
  children: TreeNode[];
  depth: number;
  x: number;
  y: number;
}

const CARD_W = 244;
const CARD_H = 68;
const HW = CARD_W / 2;
const HH = CARD_H / 2;
const DX = 276;
const DY = 118;
const PAD_X = 48;
const PAD_Y = 36;

function buildFamilyTree(active: Chat): {
  root: TreeNode;
  nodes: TreeNode[];
  edges: { from: TreeNode; to: TreeNode }[];
  w: number;
  h: number;
} {
  const byId = new Map(S.chats.map(c => [c.id, c]));
  let top = active;
  const seen = new Set<string>([top.id]);
  while (top.parent?.id && byId.has(top.parent.id) && !seen.has(top.parent.id)) {
    top = byId.get(top.parent.id)!;
    seen.add(top.id);
  }
  const childMap = new Map<string, Chat[]>();
  for (const c of S.chats) {
    const pid = c.parent?.id;
    if (!pid || !byId.has(pid)) continue;
    const arr = childMap.get(pid) || [];
    arr.push(c);
    childMap.set(pid, arr);
  }
  const nodes: TreeNode[] = [];
  const edges: { from: TreeNode; to: TreeNode }[] = [];
  const visited = new Set<string>();
  // 깊은 분기도 호출 스택에 쌓지 않는다. 잎은 왼쪽부터, 부모는 자식 배치가 끝난 뒤에 놓는다.
  const stack: { chat: Chat; parent?: TreeNode }[] = [{ chat: top }];
  let leaves = 0, maxDepth = 0;
  while (stack.length) {
    const { chat, parent } = stack.pop()!;
    if (visited.has(chat.id)) continue;
    visited.add(chat.id);
    const depth = parent ? parent.depth + 1 : 0;
    maxDepth = Math.max(maxDepth, depth);
    const node: TreeNode = {
      chat, parentId: parent?.chat.id ?? null, forkAt: chat.parent?.at || 0,
      children: [], depth, x: 0, y: PAD_Y + HH + depth * DY,
    };
    nodes.push(node);
    if (parent) {
      parent.children.push(node);
      edges.push({ from: parent, to: node });
    }
    const kids = (childMap.get(chat.id) || [])
      .filter(k => !visited.has(k.id))
      .sort((a, b) => (a.parent?.at || 0) - (b.parent?.at || 0) || (a.createdAt || 0) - (b.createdAt || 0));
    if (!kids.length) node.x = PAD_X + HW + leaves++ * DX;
    for (let i = kids.length - 1; i >= 0; i--) stack.push({ chat: kids[i], parent: node });
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    const kids = nodes[i].children;
    if (kids.length) nodes[i].x = (kids[0].x + kids[kids.length - 1].x) / 2;
  }
  return { root: nodes[0], nodes, edges, w: (leaves - 1) * DX + CARD_W + PAD_X * 2, h: maxDepth * DY + CARD_H + PAD_Y * 2 };
}

function GraphView({ active, close }: { active: Chat; close: () => void }) {
  const { nodes, edges, w, h } = useMemo(() => buildFamilyTree(active), [active]);
  const initPan = useMemo(() => {
    const a = nodes.find(n => n.chat.id === active.id) || nodes[0];
    return { x: Math.round(w / 2 - a.x), y: Math.round(h / 2 - a.y) };
  }, [nodes, w, h, active.id]);
  const [selId, setSelId] = useState(active.id);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState(initPan);
  const zoom = (step: number) => {
    const next = Math.min(1.6, Math.max(0.6, +(scale + step).toFixed(2)));
    setPan(p => ({ x: p.x * next / scale, y: p.y * next / scale }));
    setScale(next);
  };
  const canvasRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number; nx: number; ny: number } | null>(null);
  const sel = nodes.find(n => n.chat.id === selId) || nodes[0];

  const activeChain = useMemo(() => {
    const byId = new Map(nodes.map(n => [n.chat.id, n]));
    const set = new Set<string>();
    let curN = byId.get(selId);
    while (curN) { set.add(curN.chat.id); curN = curN.parentId ? byId.get(curN.parentId) : undefined; }
    return set;
  }, [nodes, selId]);

  const diagram = useMemo(() => <>
    <svg className="bg-lines" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {edges.map(({ from, to }) => {
        const y1 = from.y + HH, y2 = to.y - HH, my = (y1 + y2) / 2;
        const d = Math.abs(from.x - to.x) < 1
          ? `M ${from.x} ${y1} L ${to.x} ${y2}`
          : `M ${from.x} ${y1} L ${from.x} ${my} L ${to.x} ${my} L ${to.x} ${y2}`;
        const onPath = activeChain.has(to.chat.id);
        return <g key={`${from.chat.id}-${to.chat.id}`} className={`bg-edge${onPath ? ' on' : ''}`}>
          <path d={d} />
          <rect className="bg-junc" x={from.x - 2.5} y={y1 - 2.5} width={5} height={5} />
          <rect className="bg-junc" x={to.x - 2.5} y={y2 - 2.5} width={5} height={5} />
        </g>;
      })}
    </svg>

    {edges.map(({ from, to }) => {
      if (to.forkAt <= 0) return null;
      const y1 = from.y + HH, y2 = to.y - HH, my = (y1 + y2) / 2;
      const tx = to.x, ty = Math.abs(from.x - to.x) < 1 ? my : (my + y2) / 2;
      const onPath = activeChain.has(to.chat.id);
      return <span key={`tag-${from.chat.id}-${to.chat.id}`} className={`bg-forktag${onPath ? ' on' : ''}`} style={{ left: tx, top: ty }}>
        #{to.forkAt}
      </span>;
    })}

    {nodes.map(n => {
      const isCur = n.chat.id === active.id, isSel = n.chat.id === selId, isRoot = !n.parentId;
      const title = roomName(n.chat);
      const subRaw = (n.chat.preview || '').replace(/\s+/g, ' ').trim();
      const sub = subRaw || (isRoot ? t('branchGraph.root') : t('branchGraph.forkAt', { n: n.forkAt }));
      return <button
        key={n.chat.id}
        type="button"
        className={`bg-node${isCur ? ' cur' : ''}${isSel ? ' sel' : ''}`}
        style={{ left: n.x - HW, top: n.y - HH, width: CARD_W, height: CARD_H }}
        onClick={() => setSelId(n.chat.id)}
        onDoubleClick={() => { if (!isCur) { close(); go('chat', n.chat.id); } }}
      >
        <span className="bg-node-top">
          <b className="bg-node-title">{title}</b>
          {isCur ? <em className="bg-curtag">{t('branchGraph.here')}</em> : null}
          <small className="bg-node-cnt">{n.chat.count || 0}{t('branchGraph.msgsUnit')}</small>
        </span>
        <span className="bg-node-sub">{sub}</span>
      </button>;
    })}
  </>, [nodes, edges, w, h, activeChain, active.id, selId, close]);

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('.bg-node')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, nx: pan.x, ny: pan.y };
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    d.nx = d.px + (e.clientX - d.x);
    d.ny = d.py + (e.clientY - d.y);
    if (canvasRef.current) {
      canvasRef.current.style.transform = `translate(calc(-50% + ${d.nx}px), calc(-50% + ${d.ny}px)) scale(${scale})`;
    }
  };
  const onUp = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (d.nx !== d.px || d.ny !== d.py) setPan({ x: d.nx, y: d.ny });
  };

  const forkHere = () => {
    if (cur.chat?.id !== active.id || !cur.msgs.length) return toast(t('branchGraph.openFirst'));
    close();
    void branch(cur.msgs.length - 1);
  };

  return <div className="bg-wrap">
    <div className="bg-box">
      <div className="bg-bar">
        <span className="bg-count"><Icon name="branch" size={14} />{t('branchGraph.count', { n: nodes.length })}</span>
        <div className="bg-zoom" role="group">
          <button type="button" aria-label="-" onClick={() => zoom(-0.15)}>−</button>
          <span>{Math.round(scale * 100)}%</span>
          <button type="button" aria-label="+" onClick={() => zoom(0.15)}>+</button>
          <button type="button" className="bg-reset" onClick={() => { setScale(1); setPan(initPan); }}>{t('branchGraph.reset')}</button>
        </div>
      </div>

      <div className="bg-stage" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div
          ref={canvasRef}
          className="bg-canvas"
          style={{
            width: w,
            height: h,
            transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px)) scale(${scale})`,
          }}
        >
          {diagram}
        </div>
      </div>
    </div>

    {sel ? <div className="bg-info">
      <div className="bg-info-head">
        <div className="bg-info-id">
          <div className="bg-info-title">
            <b>{roomName(sel.chat)}</b>
            {sel.chat.id === active.id ? <em className="bg-curtag">{t('branchGraph.here')}</em> : null}
          </div>
          <small>
            {t('branchGraph.meta', { count: sel.chat.count || 0, date: fmtDate(sel.chat.updatedAt || sel.chat.createdAt || 0, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) })}
            {sel.forkAt > 0 ? ` · ${t('branchGraph.forkAt', { n: sel.forkAt })}` : ` · ${t('branchGraph.root')}`}
          </small>
        </div>
        <div className="bg-info-acts">
          {sel.chat.id !== active.id
            ? <Btn label={t('branchGraph.jump')} ic="right" cls="primary" onClick={() => { close(); go('chat', sel.chat.id); }} />
            : <Btn label={t('branchGraph.forkNow')} ic="branch" onClick={forkHere} />}
        </div>
      </div>
      {sel.chat.preview ? <p className="bg-prev">{sel.chat.preview}</p> : null}
    </div> : null}
  </div>;
}

export function openBranchGraph(chat: Chat) {
  let closeFn: (() => void) | null = null;
  const h = openModal({ title: t('branchGraph.title'), wide: true, body: <GraphView active={chat} close={() => closeFn?.()} /> });
  closeFn = h.close;
}
