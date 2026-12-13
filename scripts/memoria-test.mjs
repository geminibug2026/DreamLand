// 실행 방법은 scripts/memoria-test.html 참조. 외부 API와 사용자 저장소를 쓰지 않는다.
import { initLang, t } from '../src/i18n';
import { S } from '../src/lib/core';
import { Memory as M, empty, NARRATOR } from '../src/lib/memory';
import { chapterBonds, chapterQuote, recordLanguageMismatch } from '../src/memoria/chapter';
import { parseRecord } from '../src/memoria/scene';
import { cooldownEnd } from '../src/memoria/engine/part3';

export async function run() {
  await initLang();

  const results = [];
  function check(value, name) {
    if (!value) throw new Error(name);
    results.push(name);
  }
  const cfg = { ...M.cfg(), storyClock: false, language: 'ko', multiQueryRecent: 2 };
  const make = (id, role, text, extra = {}) => ({ id, role, swipes: [{ text }], sw: 0, ...extra });
  const history = [
    make('a', 'user', '오래된 질문'),
    make('b', 'assistant', '역에서 기다렸다.'),
    make('c', 'user', '어디야?'),
    make('d', 'assistant', '갈아치울 답'),
  ];
  const engine = {
    ...M,
    cfg: () => cfg,
    perspective: () => NARRATOR,
    logActivity() {},
    buildReferenceBlock: async () => '',
    save: async () => {},
    waitForChatIdle: async () => {},
    housekeeping: async () => {},
    embedMemories: async () => {},
    conn: () => null,
  };
  const mem = empty('tests');
  const read = (msgs, type) => engine.recallInputs(mem, null, { msgs, type });
  const sw = read(history, 'swipe');
  check(sw.query === '어디야?' && !sw.continuing && sw.scene === '역에서 기다렸다.' && !sw.aux.length, '풀사칭 직접 대사');
  check(read(history).continuing && read(history).query === '갈아치울 답', '풀사칭 이어쓰기');
  check(cooldownEnd({ msgs: history, type: 'continue' }) === 3, '이어쓰기 회상 이력');
  const short = [
    history[0],
    history[1],
    make('skip', 'user', '막간', { memSide: true }),
    make('hidden', 'user', '비공개', { hidden: true }),
    ...history.slice(2),
  ];
  const input = engine.recallInputs.call({ ...engine, perspective: () => '' }, mem, null, { msgs: short, type: 'regen' });
  check(input.aux.join() === '오래된 질문' && !/막간|비공개|갈아치울/.test(input.recentText), '보조 질의');
  check(!recordLanguageMismatch('PLOT: “Did you bring back that thing I told you about?”', 'ko'), '인용 제외');
  check(parseRecord('**시간：** 오늘\n劇情：一人\n伏線：日；月').open.length === 2, '다국어 요약');
  check(parseRecord('문장. '.repeat(18)).beats.length === 18, '옛 요약 전체');
  check(
    chapterBonds(
      [
        {
          from: 'A',
          to: 'B',
          log: [
            { turn: 0, stage: 'X' },
            { turn: 2, stage: 'Y', calls: '친구' },
            { turn: 3, stage: 'Z', backstory: true },
          ],
        },
      ],
      1,
      3,
    )[0].was === 'X',
    '관계 방향',
  );
  check(
    !chapterQuote([{ turn: 0, by: 'A', quote: '숨겨진 대사', visibility: 'private' }], { from: 0, to: 2, text: '' }, () => 1),
    '비공개 제외',
  );
  const chat = { id: 'tests', charIds: [], mode: 'rp', name: '테스트' };
  S.chats.push(chat);
  const m = empty('sum');
  m.turns.push({ msgId: 'b', digest: '역에서 편지를 전했다.', weight: 0.4 });
  m.pledges.push(
    { id: 'x', kind: 'loose_end', status: 'active', turn: 0, summary: '편지를 전한다' },
    { id: 'y', kind: 'loose_end', status: 'active', turn: 0, summary: '미래의 약속', latest: { turn: 2, text: 'later' } },
  );
  let calls = [];
  const write = async (answers, threads = false) => {
    calls = [];
    return engine.chunkRecord.call(
      {
        ...engine,
        call: async (c, s, q) => {
          calls.push(q);
          return answers.shift();
        },
      },
      chat,
      m,
      0,
      0,
      undefined,
      true,
      { threads },
    );
  };
  const wrong = 'PLOT: Once upon a time the station master sent a letter to a mysterious stranger in 1999.\nCLOSED: o1';
  const good = 'PLOT: 역에서 편지를 전했다.\nCLOSED: none';
  const summary = await write([wrong, good], true);
  check(
    calls.length === 2 &&
      calls[0].includes('편지를 전한다') &&
      !calls[0].includes('미래의 약속') &&
      summary.text.includes('역에서') &&
      !summary.unverified.length &&
      m.pledges[0].status === 'active',
    '언어·숫자 동시 재검수 및 채택한 응답의 서약',
  );
  await write([good]);
  check(calls.length === 1, '정상 요약 1회');
  const refused = await write([wrong, 'WHEN: 밤\nPLOT:']);
  check(refused.text.includes('1999') && refused.unverified.includes(t('memoria.engine.audit.language')), '재검수 실패 시 원본 보존');
  const first = engine.chapterVec({ id: 'abc', text: '사과나무' }),
    other = engine.chapterVec({ id: 'abc', text: '포도나무' });
  check(first !== other, '같은 길이 수정 캐시');
  const messages = [
    make('u', 'user', '출발하자.'),
    make('a', 'assistant', '선우가 기차표를 샀다.'),
    make('v', 'user', '어디야?'),
    make('b', 'assistant', '지우와 연우는 바다를 바라보았다.'),
  ];
  const record = async (mode, legacy = false) => {
    const data = empty('tests');
    let count = 0,
      prompt = '';
    chat.mode = mode;
    const E = {
      ...engine,
      load: async () => data,
      callJson: async (c, s, q) => {
        count++;
        prompt = s;
        return {
          ...(mode === 'talk' || legacy
            ? { digest: '두 사건을 기록한다.' }
            : {
                digests: [
                  { n: 2, digest: '두 사람은 해변에 도착했다.' },
                  { n: 1, digest: '선우가 기차표를 샀다.' },
                ],
              }),
          memories: [
            { n: 1, kind: 'event', summary: '출발 전에 표를 구매했다.', visibility: 'public' },
            { n: 2, kind: 'event', summary: '해변에서 둘은 파도를 구경했다.', visibility: 'public' },
          ],
          status: [{ entity: 'scene', slot: 'present', value: '지우, 연우' }],
        };
      },
    };
    await E.commitOne(chat, messages, messages.at(-1), {});
    check(
      count === 1 && (mode === 'talk' ? !prompt.includes('For this batch') : prompt.includes('For this batch')),
      '기록 요청 1회 ' + mode,
    );
    return data;
  };
  const rp = await record('rp');
  check(
    rp.turns.map((t) => t.msgId).join() === 'a,b' && rp.turns[0].digest.includes('기차표') && rp.turns[1].parts.length === 1,
    'RP 답변별 기록',
  );
  const event = rp.memories.find((m) => m.summary.includes('구매했다')),
    last = rp.memories.find((m) => m.summary.includes('파도를'));
  check(event.msgId === 'a' && !event.witnesses && last.msgId === 'b' && last.witnesses?.join() === '지우,연우', '목격자 분리');
  const talk = await record('talk');
  check(talk.turns.length === 1 && talk.turns[0].span === 2, '대화 모드 묶음 유지');
  const old = await record('rp', true);
  check(old.turns.length === 1 && old.turns[0].span === 2, '기존 형식 호환');
  engine.reconcile(rp, messages.slice(0, 2));
  check(rp.turns.length === 1 && rp.memories.every((m) => m.msgId === 'a'), '되감기');
  // ST-memoria 2.31.78과 같은 1,200턴 회상 시나리오. 인물 카드 없이 자주 나오는 두 이름을 쓴다.
  const s = empty('long'),
    lines = [];
  s.cuesRev = 4;
  const places = [
    '여관',
    '정거장',
    '바닷가',
    '역무실',
    '서재',
    '정원',
    '시장',
    '카페',
    '대합실',
    '복도',
    '옛 성',
    '아파트',
    '음반 가게',
    '광장',
    '화원',
  ];
  const events = [
    '차를 마셨다',
    '유리창을 고쳤다',
    '사진을 찍었다',
    '오래된 라디오를 켰다',
    '엽서를 골랐다',
    '꽃을 샀다',
    '달을 보았다',
    '저녁을 함께 먹었다',
    '창가에서 비를 피했다',
    '기차를 기다렸다',
    '가게에서 책을 샀다',
    '나란히 걸었다',
    '편지를 읽었다',
  ];
  const questions = [
    [17, '서윤이 유리 온실에서 해원에게 동백꽃 엽서를 건넸다.', '그때 유리 온실에서 건넨 동백꽃 엽서 기억나?'],
    [
      55,
      'Haewon stored the amber music box under the spiral staircase.',
      'Remember when we hid the amber music box under the spiral staircase?',
    ],
    [114, '蓮は時計塔の裏で翡翠の鍵を拾った。', '時計塔の裏で拾った翡翠の鍵を覚えてる？'],
    [136, '他把一把银色钥匙藏在旧剧院的钢琴里。', '還記得舊劇院鋼琴裡的銀色鑰匙嗎？'],
    [
      139,
      'Haewon put a white lily between the pages of an atlas.',
      '그때 세계지도책에 끼워 둔 흰 백합 기억나?',
      ['세계지도책', '백합', '흰 백합'],
    ],
    [
      204,
      '해원이 폐역의 물품 보관함에 푸른 스카프를 감췄다.',
      'Do you remember when we hid the blue scarf in the station locker?',
      ['blue scarf', 'station locker', 'locker'],
    ],
  ];
  for (let i = 1; i <= 1200; i++) {
    const target = questions.find(([id]) => id === i);
    const summary = target?.[1] || `서윤과 해원이 ${places[i % places.length]}에서 ${events[i % events.length]}.`;

    const msgId = String(i);
    s.turns.push({ msgId, digest: summary });
    s.memories.push({
      id: msgId,
      msgId,
      turn: i - 1,
      kind: 'event',
      summary,
      importance: 0.5,
      visibility: 'public',
      entities: ['서윤', '해원'],
      hints: target?.[3] || [],
    });
    lines.push(make(msgId, 'assistant', summary, { hidden: i <= 1150, memHidden: i <= 1150 }));
  }
  const normal = { ...engine, perspective: () => '' };
  const recall = (type = 'normal', E = normal) => E.buildPacketSections(chat, s, null, { msgs: lines, type }).publicRecall;
  for (const [id, , q] of questions) {
    lines.push(make('Q', 'user', q));
    const got = recall();
    check(got[0]?.id === String(id), q + ' → ' + got[0]?.id);
    lines.pop();
  }
  lines.push(make('scene', 'assistant', '라디오를 껐다.'), make('ack', 'user', '응.'));
  check(!recall().length, '맞장구에 무관한 배경 없음');
  lines.push(make('discard', 'assistant', '그때는 유리 온실에서 건넨 동백꽃 엽서와 세계지도책에 끼워 둔 흰 백합 이야기를 했다.'));
  check(!recall('swipe').length, '스와이프한 답의 회상 없음');
  lines.push(make('q2', 'user', questions[0][2]));
  check(recall('normal', engine)[0]?.id === '17', '풀사칭에서 과거 직접 질문');
  for (const [cue, intent] of [
    ['그때 기억나?', 'history'],
    ['覚えてる？', 'history'],
    ['還記得嗎？', 'history'],
    ['說了什麼？', 'detail'],
    ['What did he say?', 'detail'],
    ['She refused to leave.', ''],
  ]) {
    for (const mode of [engine, normal]) {
      for (const role of ['user', 'assistant']) {
        const result = mode.recallEx(chat, s, null, { msgs: [make('x', role, cue)] });
        check(result.intent === (role === 'user' ? intent : ''), [cue, mode.perspective(), role, result.intent].join(' '));
      }
    }
  }
  // 기본 묶음 간격에서 같은 요청 횟수와 모드별 기록 단위를 확인한다.
  for (const [mode, size] of [
    ['rp', 4],
    ['talk', 10],
  ]) {
    const data = empty('tests');
    const batch = Array.from({ length: size }, (_, i) => make('r' + i, 'assistant', '기차가 역을 지난다. ' + i));
    chat.mode = mode;
    let requests = 0;
    const E = {
      ...engine,
      load: async () => data,
      callJson: async () => {
        requests++;
        return {
          digest: '열차 여행',
          digests: batch.map((m, i) => ({ n: i + 1, digest: '기차가 도착한 역 ' + i, weight: 0.4 })),
          memories: [],
        };
      },
    };
    check(E.batchSize(chat) === size && E.batchEnds(data, batch, 0, size - 1, size).join() === String(size - 1), mode + ' 기본 기록 간격');
    await E.commitOne(chat, batch, batch.at(-1), {});
    check(requests === 1 && data.turns.length === (mode === 'talk' ? 1 : size), mode + ' 기본 묶음별 기록 단위');
    if (mode === 'rp') {
      batch[1].swipes[0].text = '기차가 멈췄다.';
      E.reconcile(data, batch);
      check(
        data.turns.map((x) => x.msgId).join() === 'r0,r2,r3' && data.memories.every((m) => data.turns[m.turn].msgId === m.msgId),
        '중간 RP 편집 후 출처 보존',
      );
    }
  }
  const { createRoot } = await import('react-dom/client');
  const { createElement } = await import('react');
  const { flushSync } = await import('react-dom');
  const { Story } = await import('../src/memoria/ui/Story');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const example = empty('tests');
  example.turns.push({ msgId: 'b', digest: '한 장면' });
  example.chunks.push({ id: 'chapter', from: 0, to: 0, text: 'PLOT: 원래 내용', av: new Float32Array([1]), avm: 'old' });
  const saved = M.save,
    generate = M.chunkRecord;
  let writes = 0;
  try {
    M.save = async () => {
      writes++;
    };
    M.chunkRecord = async () => ({ text: 'PLOT: 고친 내용', unverified: ['★t1'] });
    const st = { mem: example, msgs: history, chat, draw: () => {} };
    flushSync(() => root.render(createElement(Story, { st })));
    host.querySelector('[data-slot="acts"] button').click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    const fixed = example.chunks[0];
    check(
      writes === 1 && fixed.text.includes('고친') && !fixed.av && !fixed.avm && fixed.unverified[0] === '★t1',
      '다시 만든 요약 저장과 임베딩 초기화',
    );
  } finally {
    M.save = saved;
    M.chunkRecord = generate;
    root.unmount();
    host.remove();
  }
  const archive = empty('tests');
  archive.speakerRev = 1;
  archive.cast = [{ name: '해원' }, { name: '윤서' }];
  const scene = make('scene', 'assistant', '해원이 말했다. “여기서 기다릴게.”\n\n윤서는 고개를 끄덕였다.\n해원이 말했다. “곧 돌아올게.” 윤서의 눈이 커졌다.');
  archive.turns = [{ msgId: scene.id, beats: [{ by: '윤서', q: '곧 돌아올게.' }] }];
  archive.memories = [false, true].map(manual => ({ turn: 0, by: '윤서', quote: '여기서 기다릴게.', manual }));
  check(!engine.repairNarratedSpeakers(archive, []) && archive.speakerRev === 1, '원문이 열릴 때까지 대기');
  check(engine.repairNarratedSpeakers(archive, [scene]) === 2, '기억과 장면 대사 모두 정정');
  check(archive.turns[0].beats[0].by === '해원' && archive.memories[0].by === '해원', '다음 문단과 소유격 제외');
  check(archive.memories[1].by === '윤서' && !engine.repairNarratedSpeakers(archive, [scene]), '수동 편집 보존과 중복 실행 방지');
  archive.speakerRev = 1;
  archive.memories[0].by = '윤서';
  normal.repairNarratedSpeakers(archive, [scene]);
  check(archive.memories[0].by === '해원', '일반 대화 화자 정정');
  return results;
}
