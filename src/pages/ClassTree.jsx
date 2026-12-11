import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { db } from '../firebase';
import { doc, getDoc } from 'firebase/firestore';
import { ensureStudentSession } from '../utils/apiClient';
import { missionById, defaultMission, weekKey } from '../utils/growth';
import TreeScene from '../components/TreeScene';

/**
 * 우리 반 나무 — 교실 TV용 (/tree/:classCode)
 * classBoards/{classCode}의 학급 단위 집계만 읽는다. 학생 이름·관계·신호는 어디에도 없다.
 * 나무는 미션 완료 + 기술 연습 누적으로 자란다. 60초마다 새로고침.
 */
export const TREE_INTRO = {
  grows: [
    { icon: '🎯', t: '이번 주 친절 미션 "했어요"', d: '한 명이 누를 때마다 나무가 2칸 자라요.' },
    { icon: '🌱', t: '나무와 이야기하며 해 본 좋은 연습', d: '감정에 이름 붙이기, 친구 입장 말하기, 사과하기, 도움 청하기 — 1칸씩.' },
  ],
  never: ['속상한 이야기, 힘든 기분', '누구와 다퉜는지, 누구를 좋아하는지', '누가 얼마나 했는지 (이름은 어디에도 없어요)'],
  promises: ['나무는 우리 반 모두의 것 — 한 사람이 아니라 함께 키워요.', '나무를 키우려고 거짓말은 하지 않아요. 진짜로 해 본 것만 세요.', '힘든 이야기는 나무에 나가지 않아요. 나무(챗봇)에게는 편하게 말해도 돼요.'],
};

const STAGES = [
  { min: 0, icon: '🌱', name: '새싹', next: 10 },
  { min: 10, icon: '🌿', name: '어린 나무', next: 30 },
  { min: 30, icon: '🌳', name: '푸른 나무', next: 80 },
  { min: 80, icon: '🌳🍎', name: '열매 나무', next: 150 },
  { min: 150, icon: '🌳🌸🍎', name: '숲', next: null },
];
const stageOf = (n) => [...STAGES].reverse().find(s => n >= s.min) || STAGES[0];

const ClassTree = () => {
  const { classCode } = useParams();
  const [params, setParams] = useSearchParams();
  const [intro, setIntro] = useState(params.get('intro') === '1');
  const closeIntro = () => { setIntro(false); if (params.get('intro')) { params.delete('intro'); setParams(params, { replace: true }); } };
  const [board, setBoard] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        await ensureStudentSession(null);
        const [b, c] = await Promise.all([getDoc(doc(db, 'classBoards', classCode)), getDoc(doc(db, 'classes', classCode)).catch(() => null)]);
        if (!alive) return;
        const data = b.exists() ? b.data() : null;
        const liveName = c && c.exists() ? c.data().className : null; // 학급 이름은 학급 문서를 우선 (교사가 바꾸면 즉시 반영)
        setBoard(data ? { ...data, className: liveName || data.className } : (liveName ? { className: liveName, empty: true } : null));
      } catch (e) { console.error(e); } finally { if (alive) setLoaded(true); }
    };
    load();
    const t = setInterval(() => { load(); setNow(new Date()); }, 60000);
    return () => { alive = false; clearInterval(t); };
  }, [classCode]);

  const growth = (board?.missionDone || 0) * 2 + (board?.skillEvents || 0);
  const st = stageOf(growth);
  const pct = st.next ? Math.min(100, Math.round(((growth - st.min) / (st.next - st.min)) * 100)) : 100;
  const wk = weekKey();
  const mission = (board?.missionId && board?.weekKey === wk && missionById(board.missionId)) || defaultMission(wk);
  const m = board?.morning;

  const stageIndex = STAGES.indexOf(st);

  return (
    <div className="ct">
      <header className="ct-head">
        <div className="ct-title">{board?.className || '우리 반'} 나무</div>
        <div className="ct-head-right">
          <span>{now.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })}</span>
          <button onClick={() => setIntro(true)}>나무 소개</button>
        </div>
      </header>

      {!loaded ? null : (!board || board.empty) ? (
        <div className="ct-empty">아직 나무가 심어지지 않았어요.<br />선생님이 대시보드를 한 번 열면 우리 반 나무가 자라기 시작해요.</div>
      ) : (
        <div className="ct-body">
          <div className="ct-scene"><TreeScene solo stage={stageIndex} stars={board.missionDoneThisWeek || 0} /></div>

          <div className="ct-side">
            <div className="ct-stage">
              <div className="ct-stage-name">{st.name}</div>
              <ol className="ct-steps">
                {STAGES.map((x, i) => <li key={x.name} className={i < stageIndex ? 'done' : i === stageIndex ? 'now' : ''}>{x.name}</li>)}
              </ol>
              <div className="ct-bar"><span style={{ width: `${pct}%` }} /></div>
              <div className="ct-next">{st.next ? <>다음 단계까지 <b>{st.next - growth}</b>칸</> : '우리 반이 숲이 되었어요!'}</div>
              <div className="ct-nums">
                <div><b>{board.missionDone}</b><span>미션 완료</span></div>
                <div><b>{board.skillEvents}</b><span>좋은 연습</span></div>
                <div><b>{board.activeCount}<i>/{board.studentCount}</i></b><span>함께한 친구</span></div>
              </div>
              {board.topSkills?.length > 0 && (
                <div className="ct-skills">{board.topSkills.map(s => <span key={s.skill}>{s.skill}</span>)}</div>
              )}
            </div>

            <div className="ct-card">
              <div className="ct-card-tag">오늘 아침 이야기{m?.area && <i> · {m.area}</i>}</div>
              <div className="ct-card-big">“{m?.topic || '오늘 기분은 어떤가요?'}”</div>
              {m?.questions?.[0] && <p>{m.questions[0]}</p>}
              {m?.questions?.[1] && <p className="dim">{m.questions[1]}</p>}
            </div>

            <div className="ct-card gold">
              <div className="ct-card-tag">이번 주 친절 미션<i> · {board.missionDoneThisWeek}/{board.studentCount}명 했어요 · 한 명이 하면 별이 하나 떠요</i></div>
              <div className="ct-card-big">{mission.text}</div>
              <p>{mission.why}</p>
            </div>
          </div>
        </div>
      )}
      <div className="ct-foot">이 화면에는 학생 이름이나 개인 정보가 나오지 않습니다 · 1분마다 새로고침</div>

      {intro && (
        <div className="tree-intro" onClick={closeIntro}>
          <div className="tree-intro-card" onClick={e => e.stopPropagation()}>
            <div className="tree-intro-head">
              <div>
                <div className="tree-intro-kicker">SEN SEL · 우리 반 나무</div>
                <h1>우리 반 나무는 이렇게 자라요</h1>
                <p>선생님과 함께 읽어요 · 약 3분</p>
              </div>
              <div className="tree-intro-stages">{STAGES.map(st => <span key={st.name}><b>{st.icon}</b>{st.name}</span>)}</div>
            </div>
            <div className="tree-intro-grid">
              <section className="ti-box grow">
                <h2>🌿 나무를 자라게 하는 것</h2>
                {TREE_INTRO.grows.map(g => <div key={g.t} className="ti-row"><span className="ti-ic">{g.icon}</span><div><b>{g.t}</b><span>{g.d}</span></div></div>)}
                <div className="ti-note">새싹 → 어린 나무 → 푸른 나무 → 열매 나무 → 숲. 우리 반이 함께 채우는 칸이에요.</div>
              </section>
              <section className="ti-box never">
                <h2>🚫 나무에 절대 안 가는 것</h2>
                {TREE_INTRO.never.map(n => <div key={n} className="ti-row"><span className="ti-ic">✕</span><div><b>{n}</b></div></div>)}
                <div className="ti-note">나무(챗봇)에게 한 힘든 이야기는 여기 나오지 않아요. 그러니 편하게 말해도 괜찮아요.</div>
              </section>
              <section className="ti-box promise">
                <h2>🤝 우리 반 약속</h2>
                {TREE_INTRO.promises.map((p, i) => <div key={i} className="ti-row"><span className="ti-ic">{i + 1}</span><div><b>{p}</b></div></div>)}
              </section>
            </div>
            <div className="tree-intro-actions">
              <button className="ti-btn ghost" onClick={() => window.print()}>🖨️ 교실 게시용 인쇄</button>
              <button className="ti-btn" onClick={closeIntro}>나무 보러 가기 →</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClassTree;
