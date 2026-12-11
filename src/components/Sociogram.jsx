import React, { useState, useMemo } from 'react';
import { X } from 'lucide-react';

/**
 * 학생 관계망 소시오그램: 우리 반 별자리
 * - 과녁 배치(target sociogram): 지목을 많이 받은 별일수록 가운데 궤도에, 적게 받은 별일수록 바깥 궤도에 놓는다.
 *   같은 궤도 안에서는 서로 이어진 학생끼리 가까이 오도록 각도를 정한다.
 * - 지목의 방향은 움직임으로 읽힌다: 작은 빛이 지목한 별에서 지목받은 별로 흐른다.
 *   금색 선 = 서로 지목(빛이 양쪽으로), 옅은 선 = 한쪽 지목.
 * - 별에 마우스를 올리면 그 학생의 관계만 남고, 누르면 고정되어 상세 패널이 열린다.
 * - 자료 계산(지목 매칭, 서로/한쪽 구분)은 그대로이고 그리는 방식만 바꿨다.
 */

// 성별에 따른 이름 색상 (어두운 배경 위 밝은 톤)
const genderLabelColor = (gender) => {
  if (gender === '남') return '#9cc8ff';
  if (gender === '여') return '#ffb3d6';
  return 'rgba(255, 255, 255, 0.9)';
};

// 기분에 따른 별 색상
const moodColor = (mood) => {
  if (mood === '보통') return '#ffd166';
  if (mood === '힘듦') return '#ff8a8a';
  return '#8fbcff';
};

const VIEW_W = 1000;
const VIEW_H = 600;
const CX = VIEW_W / 2;
const CY = VIEW_H / 2 - 6;
const R_MAX = 236;   // 가장 바깥 궤도(세로 반지름)
const AX = 1.62;     // 가로로 넓힌 비율 (화면이 가로로 길다)
const MIN_GAP = 74;  // 별과 이름표가 겹치지 않을 최소 거리

// 뒤에 깔리는 먼 별 (자리 고정)
const DUST = Array.from({ length: 46 }, (_, i) => {
  const r = (n) => { const x = Math.sin((i + 1) * n) * 43758.5453; return x - Math.floor(x); };
  return [r(12.9898) * VIEW_W, r(78.233) * VIEW_H, 0.5 + r(39.425) * 0.9, r(5.17)];
});

const Sociogram = ({ studentsData = [], teacherProfile }) => {
  const [selectedId, setSelectedId] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const [show, setShow] = useState('all'); // all | mutual | conflict

  const { nodes, links, conflicts } = useMemo(() => {
    // 닉네임 기준 중복 제거 (동일 닉네임은 최신 데이터로 통합)
    const uniqueStudentsMap = new Map();
    studentsData.forEach(student => {
      const name = student.nickname || '알 수 없음';
      if (!uniqueStudentsMap.has(name)) {
        uniqueStudentsMap.set(name, student);
      } else {
        const existing = uniqueStudentsMap.get(name);
        const existingTime = existing.lastActive?.toMillis ? existing.lastActive.toMillis() : 0;
        const newTime = student.lastActive?.toMillis ? student.lastActive.toMillis() : 0;
        if (newTime > existingTime) uniqueStudentsMap.set(name, student);
      }
    });

    const nodeList = Array.from(uniqueStudentsMap.values()).map(student => ({
      id: student.nickname || student.id,
      name: student.nickname || '알 수 없음',
      realName: student.realName || student.nickname || '알 수 없음',
      gender: student.gender || '',
      mood: student.mood || '알 수 없음',
      received: 0,
      nominations: student.nominations || [],
      conflicts: student.conflicts || [],
      lonelyCount: (student.lonelySignals || []).length
    }));

    // 퍼지 매칭
    const findTarget = (targetNickname) => {
      let target = nodeList.find(n => n.name === targetNickname || n.realName === targetNickname);
      if (!target) {
        const searchName = targetNickname.replace(/[은는이가랑하고의]$/g, '').trim();
        target = nodeList.find(n =>
          (n.name && n.name.includes(searchName)) ||
          (n.realName && n.realName.includes(searchName)) ||
          (n.name && searchName.includes(n.name)) ||
          (n.realName && searchName.includes(n.realName))
        );
      }
      return target;
    };

    // 방향 링크 수집
    const keySet = new Set();
    nodeList.forEach(src => {
      (src.nominations || []).forEach(nick => {
        const target = findTarget(nick);
        if (target && target.id !== src.id) {
          const key = `${src.id}>${target.id}`;
          if (keySet.has(key)) return;
          keySet.add(key);
          target.received += 1;
        }
      });
    });

    // 상호/일방 링크 정리 (상호는 1개의 금색 선으로 통합)
    const linkList = [];
    const mutualDone = new Set();
    keySet.forEach(key => {
      const [s, t] = key.split('>');
      const isMutual = keySet.has(`${t}>${s}`);
      if (isMutual) {
        const pairKey = [s, t].sort().join('|');
        if (mutualDone.has(pairKey)) return;
        mutualDone.add(pairKey);
        linkList.push({ source: s, target: t, mutual: true });
      } else {
        linkList.push({ source: s, target: t, mutual: false });
      }
    });

    // 원 둘레 배치 순서: 연결된 학생끼리 이웃하도록 탐욕적 정렬 (긴 선 최소화)
    const adj = new Map();
    const addAdj = (a, b) => {
      if (!adj.has(a)) adj.set(a, new Set());
      adj.get(a).add(b);
    };
    linkList.forEach(l => { addAdj(l.source, l.target); addAdj(l.target, l.source); });

    const remaining = new Set(nodeList.map(n => n.id));
    const order = [];
    while (remaining.size > 0) {
      let pick = null;
      if (order.length > 0) {
        const last = order[order.length - 1];
        const nbrs = [...(adj.get(last) || [])].filter(id => remaining.has(id));
        if (nbrs.length > 0) {
          nbrs.sort((a, b) => (adj.get(b)?.size || 0) - (adj.get(a)?.size || 0));
          pick = nbrs[0];
        }
      }
      if (!pick) {
        pick = [...remaining].sort((a, b) => (adj.get(b)?.size || 0) - (adj.get(a)?.size || 0))[0];
      }
      order.push(pick);
      remaining.delete(pick);
    }

    // 과녁 배치: 받은 지목이 많을수록 가운데. 각도는 위에서 정한 이웃 순서를 따른다.
    const nodeById = new Map(nodeList.map(n => [n.id, n]));
    const maxRec = Math.max(1, ...nodeList.map(n => n.received));
    const n = order.length;
    order.forEach((id, i) => {
      const node = nodeById.get(id);
      node.angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      node.ring = R_MAX * (1 - 0.9 * (node.received / maxRec));
      node.linked = (adj.get(id)?.size || 0) > 0;
      node.u = Math.cos(node.angle) * node.ring;
      node.v = Math.sin(node.angle) * node.ring;
    });
    // 겹침 풀기: 서로 밀어내고, 자기 궤도로 되돌리기를 되풀이한다 (항상 같은 결과)
    const gap = MIN_GAP / AX;
    for (let it = 0; it < 220; it++) {
      for (let i = 0; i < nodeList.length; i++) {
        for (let j = i + 1; j < nodeList.length; j++) {
          const a = nodeList[i], b = nodeList[j];
          let du = b.u - a.u, dv = (b.v - a.v) * 1.25;
          let d = Math.sqrt(du * du + dv * dv);
          if (d < 0.01) { du = Math.cos(i * 2.4); dv = Math.sin(i * 2.4); d = 1; }
          if (d < gap) { const push = (gap - d) / 2; const ux = du / d, uy = dv / d; a.u -= ux * push; a.v -= (uy * push) / 1.25; b.u += ux * push; b.v += (uy * push) / 1.25; }
        }
      }
      nodeList.forEach(nd => {
        const r = Math.sqrt(nd.u * nd.u + nd.v * nd.v) || 1;
        const k = 1 + ((nd.ring - r) / r) * 0.35;
        nd.u *= k; nd.v *= k;
        const r2 = Math.sqrt(nd.u * nd.u + nd.v * nd.v);
        if (r2 > R_MAX) { nd.u *= R_MAX / r2; nd.v *= R_MAX / r2; }
      });
    }
    nodeList.forEach(nd => { nd.x = CX + nd.u * AX; nd.y = CY + nd.v; nd.far = Math.min(1, Math.sqrt(nd.u * nd.u + nd.v * nd.v) / R_MAX); });
    nodeList.maxRec = maxRec;

    // 갈등 신호: 학생이 말한 내용 그대로 (서로 언급했으면 굵게)
    const cSet = new Set();
    nodeList.forEach(src => (src.conflicts || []).forEach(nick => { const t = findTarget(nick); if (t && t.id !== src.id) cSet.add(`${src.id}>${t.id}`); }));
    const conflictList = []; const cDone = new Set();
    cSet.forEach(key => { const [a, b] = key.split('>'); const both = cSet.has(`${b}>${a}`); const pk = [a, b].sort().join('|'); if (both) { if (cDone.has(pk)) return; cDone.add(pk); } conflictList.push({ source: a, target: b, mutual: both }); });

    return { nodes: nodeList, links: linkList, conflicts: conflictList };
  }, [studentsData]);

  const nodeById = useMemo(() => new Map(nodes.map(n => [n.id, n])), [nodes]);

  // 선택된 학생 관계 요약 (상세 패널)
  const selectedInfo = useMemo(() => {
    if (!selectedId) return null;
    const node = nodeById.get(selectedId);
    if (!node) return null;
    const outgoing = [];
    const incoming = [];
    const mutual = [];
    links.forEach(l => {
      if (l.mutual) {
        if (l.source === selectedId) mutual.push(nodeById.get(l.target));
        else if (l.target === selectedId) mutual.push(nodeById.get(l.source));
      } else {
        if (l.source === selectedId) outgoing.push(nodeById.get(l.target));
        if (l.target === selectedId) incoming.push(nodeById.get(l.source));
      }
    });
    const conflictNames = (node.conflicts || [])
      .map(nick => nodes.find(n => n.name === nick || n.realName === nick))
      .filter(Boolean)
      .map(n => n.realName);
    return { node, outgoing: outgoing.filter(Boolean), incoming: incoming.filter(Boolean), mutual: mutual.filter(Boolean), conflictNames };
  }, [selectedId, links, nodes, nodeById]);

  const focusId = selectedId || hoverId;
  const touches = (l, id) => l.source === id || l.target === id;
  const isNodeActive = (id) => {
    if (!focusId) return true;
    if (id === focusId) return true;
    return links.some(l => (l.source === focusId && l.target === id) || (l.target === focusId && l.source === id));
  };

  // 별 크기: 받은 지목 수 비례 (상한)
  const starSize = (node) => 4.2 + Math.min(7.5, node.received * 1.25);

  // 선의 양 끝을 별 크기만큼 안쪽으로 당김
  const linkEnds = (l) => {
    const s = nodeById.get(l.source);
    const t = nodeById.get(l.target);
    if (!s || !t) return null;
    const dx = t.x - s.x;
    const dy = t.y - s.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const sOff = starSize(s) + 5;
    const tOff = starSize(t) + 7;
    return { x1: s.x + ux * sOff, y1: s.y + uy * sOff, x2: t.x - ux * tOff, y2: t.y - uy * tOff, s, t, dist };
  };

  const mutualCount = links.filter(l => l.mutual).length;
  const oneWayCount = links.length - mutualCount;
  const aloneCount = nodes.filter(n => !n.linked).length;
  const maxRec = nodes.maxRec || 1;
  const rings = Array.from({ length: maxRec + 1 }, (_, k) => k).filter(k => maxRec <= 6 || k % 2 === 0 || k === maxRec);
  const shown = show === 'conflict' ? [] : links.filter(l => show === 'all' || l.mutual);
  const inConflict = new Set(conflicts.flatMap(c => [c.source, c.target]));

  const chip = (n) => (
    <button key={n.id} className="sg-chip" style={{ color: genderLabelColor(n.gender) }} onClick={() => setSelectedId(n.id)}>{n.realName}</button>
  );
  const group = (cls, title, list) => (
    <div className={`sg-group ${cls}`}>
      <div className="sg-group-title"><i />{title}<b>{list.length}</b></div>
      <div className="sg-chips">{list.length > 0 ? list.map(chip) : <span className="sg-none">없음</span>}</div>
    </div>
  );

  return (
    <div data-tour="sociogram" className={`glass-card widget sociogram-widget sg${focusId ? ' has-focus' : ''}`}>
      <div className="sg-head">
        <div className="sg-title">
          우리 반 별자리
          <span>관계망 소시오그램</span>
        </div>
        <div className="sg-stats">
          <span><b>{nodes.length}</b>별</span>
          <span className="gold"><b>{mutualCount}</b>서로 지목</span>
          <span><b>{oneWayCount}</b>한쪽 지목</span>
          <span className={aloneCount ? 'alone' : ''}><b>{aloneCount}</b>혼자인 별</span>
        </div>
        <div className="sg-seg" role="group" aria-label="보이는 선">
          <button className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>전체</button>
          <button className={show === 'mutual' ? 'on' : ''} onClick={() => setShow('mutual')}>서로 지목만</button>
          <button className={show === 'conflict' ? 'on red' : ''} onClick={() => setShow('conflict')}>갈등 신호{conflicts.length > 0 && <b>{conflicts.length}</b>}</button>
        </div>
      </div>

      <div className="sg-legend">
        <span>가운데일수록 지목을 많이 받은 별</span>
        <span><i className="dot good" />좋음 <i className="dot mid" />보통 <i className="dot low" />힘듦</span>
        <span><i className="ln gold" />서로 지목</span>
        <span><i className="ln" />한쪽 지목, 빛이 흐르는 쪽이 지목받은 친구</span>
        <span><i className="dot ring" />아직 이어지지 않은 별</span>
        {show === 'conflict' && <span><i className="ln red" />학생이 말한 갈등 신호 (사실 확인 전), 굵은 선은 서로 언급</span>}
      </div>

      {selectedInfo && (
        <div className={`sg-panel${selectedInfo.node.x > CX ? ' left' : ''}`}>
          <div className="sg-panel-head">
            <div>
              <div className="sg-panel-name" style={{ color: genderLabelColor(selectedInfo.node.gender) }}>{selectedInfo.node.realName}</div>
              <div className="sg-panel-sub">
                기분 {selectedInfo.node.mood} · 받은 지목 {selectedInfo.node.received}
                {selectedInfo.node.lonelyCount > 0 && <> · 외로움 {selectedInfo.node.lonelyCount}회</>}
              </div>
            </div>
            <button onClick={() => setSelectedId(null)} className="sg-x" aria-label="닫기"><X size={18} /></button>
          </div>
          {group('mutual', '서로 지목', selectedInfo.mutual)}
          {group('out', '내가 지목', selectedInfo.outgoing)}
          {group('in', '나를 지목', selectedInfo.incoming)}
          {selectedInfo.conflictNames.length > 0 && (
            <div className="sg-note red">갈등 신호: {selectedInfo.conflictNames.join(', ')}</div>
          )}
          {selectedInfo.mutual.length === 0 && selectedInfo.outgoing.length === 0 && selectedInfo.incoming.length === 0 && (
            <div className="sg-note">아직 누구와도 이어지지 않은 별입니다. 고립 위험을 살펴 주세요.</div>
          )}
        </div>
      )}

      {nodes.length === 0 ? (
        <div className="sg-empty">아직 별이 없습니다. 학생이 대화를 시작하면 별이 하나씩 뜹니다.</div>
      ) : (
        <div className="sg-stage">
          <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="xMidYMid meet" onClick={() => setSelectedId(null)}>
            <defs>
              <radialGradient id="sgGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#3b6fe0" stopOpacity="0.34" />
                <stop offset="60%" stopColor="#3b6fe0" stopOpacity="0.07" />
                <stop offset="100%" stopColor="#3b6fe0" stopOpacity="0" />
              </radialGradient>
              <filter id="sgBlur" x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="5" /></filter>
              <marker id="sgArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M 1 1.5 L 9 5 L 1 8.5" fill="none" stroke="context-stroke" strokeWidth="1.6" strokeLinecap="round" /></marker>
            </defs>

            <ellipse cx={CX} cy={CY} rx={R_MAX * AX * 1.1} ry={R_MAX * 1.1} fill="url(#sgGlow)" />
            <g className="sg-dust">
              {DUST.map(([x, y, r, o], i) => <circle key={i} cx={x} cy={y} r={r} style={{ '--o': 0.18 + o * 0.5, '--d': `${(o * 6).toFixed(2)}s` }} />)}
            </g>

            {/* 궤도: 받은 지목 수 */}
            <g className="sg-rings">
              {rings.map((k, i) => {
                const r = R_MAX * (1 - 0.9 * (k / maxRec));
                return <ellipse key={k} cx={CX} cy={CY} rx={r * AX} ry={r} pathLength="1" style={{ '--i': i }} />;
              })}
              <text x={CX + R_MAX * AX + 8} y={CY + 4} className="sg-ring-label">지목 0</text>
            </g>

            {/* 관계선 */}
            <g className="sg-links">
              {shown.map((l, idx) => {
                const ends = linkEnds(l);
                if (!ends) return null;
                const on = !focusId || touches(l, focusId);
                const kind = l.mutual ? 'mutual' : focusId && l.source === focusId ? 'out' : focusId && l.target === focusId ? 'in' : 'one';
                const dur = Math.max(1.6, ends.dist / 70);
                return (
                  <g key={`${l.source}>${l.target}`} className={`sg-link ${kind}${on ? '' : ' off'}`} style={{ '--i': idx, '--dur': `${dur.toFixed(2)}s`, '--dl': `${((idx * 0.37) % 3).toFixed(2)}s` }}>
                    <title>{l.mutual ? `${ends.s.realName} ↔ ${ends.t.realName} (서로 지목)` : `${ends.s.realName} → ${ends.t.realName} 지목`}</title>
                    <line className="base" pathLength="1" x1={ends.x1} y1={ends.y1} x2={ends.x2} y2={ends.y2} markerEnd={l.mutual ? undefined : 'url(#sgArrow)'} />
                    <line className="flow" pathLength="1" x1={ends.x1} y1={ends.y1} x2={ends.x2} y2={ends.y2} />
                    {l.mutual && <line className="flow back" pathLength="1" x1={ends.x2} y1={ends.y2} x2={ends.x1} y2={ends.y1} />}
                  </g>
                );
              })}
            </g>

            {show === 'conflict' && (
              <g className="sg-conflicts">
                {conflicts.map((c, idx) => {
                  const ends = linkEnds(c);
                  if (!ends) return null;
                  const on = !focusId || touches(c, focusId);
                  return (
                    <g key={`${c.source}x${c.target}`} className={`sg-conf${c.mutual ? ' both' : ''}${on ? '' : ' off'}`} style={{ '--i': idx }}>
                      <title>{c.mutual ? `${ends.s.realName} ↔ ${ends.t.realName} (서로 갈등 언급)` : `${ends.s.realName} → ${ends.t.realName} (갈등 언급)`}</title>
                      <line pathLength="1" x1={ends.x1} y1={ends.y1} x2={ends.x2} y2={ends.y2} markerEnd={c.mutual ? undefined : 'url(#sgArrow)'} />
                    </g>
                  );
                })}
              </g>
            )}

            {/* 별과 이름 */}
            <g className="sg-stars">
              {nodes.map((node, i) => {
                const size = starSize(node);
                const c = moodColor(node.mood);
                const active = show === 'conflict' ? (focusId ? node.id === focusId || conflicts.some(c => touches(c, focusId) && touches(c, node.id)) : inConflict.has(node.id)) : isNodeActive(node.id);
                return (
                  <g
                    key={node.id}
                    className={`sg-star${active ? '' : ' off'}${node.id === selectedId ? ' picked' : ''}${node.linked ? '' : ' alone'}`}
                    style={{ '--c': c, '--in': `${(0.2 + node.far * 0.9).toFixed(2)}s`, '--tw': `${(2.6 + (i % 5) * 0.7).toFixed(1)}s`, '--td': `${((i * 0.53) % 3).toFixed(2)}s` }}
                    onMouseEnter={() => setHoverId(node.id)}
                    onMouseLeave={() => setHoverId(null)}
                    onClick={(e) => { e.stopPropagation(); setSelectedId(prev => (prev === node.id ? null : node.id)); }}
                  >
                    <title>{`${node.realName} · 기분 ${node.mood} · 받은 지목 ${node.received}`}</title>
                    <circle className="hit" cx={node.x} cy={node.y} r={size + 14} />
                    <circle className="pulse" cx={node.x} cy={node.y} r={size + 6} />
                    <circle className="halo" cx={node.x} cy={node.y} r={size * 2.1} filter="url(#sgBlur)" />
                    <circle className="core" cx={node.x} cy={node.y} r={size} />
                    <circle className="spark" cx={node.x - size * 0.28} cy={node.y - size * 0.28} r={Math.max(1, size * 0.28)} />
                    <text x={node.x} y={node.y + size + 18} textAnchor="middle" fill={genderLabelColor(node.gender)}>{node.realName}</text>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
      )}
    </div>
  );
};

export default Sociogram;
