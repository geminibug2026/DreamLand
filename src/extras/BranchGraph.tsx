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
  const make = (c: Chat, depth: number, parentId: string | null): TreeNode => {
    visited.add(c.id);
    const node: TreeNode = { chat: c, parentId, forkAt: c.parent?.at || 0, children: [], depth, x: 0, y: 0 };
    nodes.push(node);
    const kids = (childMap.get(c.id) || [])
      .filter(k => !visited.has(k.id))
      .sort((a, b) => (a.parent?.at || 0) - (b.parent?.at || 0) || (a.createdAt || 0) - (b.createdAt || 0));
    for (const k of kids) {
      const kn = make(k, depth + 1, c.id);
      node.children.push(kn);
      edges.push({ from: node, to: kn });
    }
    return node;
  };
  const root = make(top, 0, null);
  let leafIdx = 0;
  const place = (n: TreeNode): number => {
    n.y = n.depth * DY;
    if (!n.children.length) {
      n.x = leafIdx++ * DX;
      return n.x;
    }
    const xs = n.children.map(place);
    n.x = (xs[0] + xs[xs.length - 1]) / 2;
    return n.x;
  };
  place(root);

  const minX = Math.min(...nodes.map(n => n.x)) - HW;
  const maxX = Math.max(...nodes.map(n => n.x)) + HW;
  const minY = Math.min(...nodes.map(n => n.y)) - HH;
  const maxY = Math.max(...nodes.map(n => n.y)) + HH;
  // 모든 좌표를 양수 실픽셀 캔버스 기준으로 정규화
  for (const n of nodes) {
    n.x = n.x - minX + PAD_X;
    n.y = n.y - minY + PAD_Y;
  }
  return { root, nodes, edges, w: maxX - minX + PAD_X * 2, h: maxY - minY + PAD_Y * 2 };
}

function GraphView({ active, close }: { active: Chat; close: () => void }) {
  const { nodes, edges, w, h } = useMemo(() => buildFamilyTree(active), [active]);
  const initPan = useMemo(() => {
    if (w <= CARD_W + PAD_X * 2 + 40) return { x: 0, y: 0 };
    const a = nodes.find(n => n.chat.id === active.id) || nodes[0];
    return { x: Math.round(w / 2 - a.x), y: Math.round(h / 2 - a.y) };
  }, [nodes, w, h, active.id]);
  const [selId, setSelId] = useState(active.id);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState(initPan);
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
          <button type="button" aria-label="-" onClick={() => setScale(s => Math.max(0.6, +(s - 0.15).toFixed(2)))}>−</button>
          <span>{Math.round(scale * 100)}%</span>
          <button type="button" aria-label="+" onClick={() => setScale(s => Math.min(1.6, +(s + 0.15).toFixed(2)))}>+</button>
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
