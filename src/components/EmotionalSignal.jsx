import React from 'react';

const EmotionalSignal = ({ studentsData = [] }) => {
  // 닉네임 또는 실명을 기준으로 중복 제거 (최신 데이터 우선)
  const uniqueMap = new Map();
  studentsData.forEach(s => {
    const key = s.realName || s.nickname || s.id;
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, s);
    } else {
      const existing = uniqueMap.get(key);
      const existingTime = existing.lastActive?.toMillis ? existing.lastActive.toMillis() : 0;
      const newTime = s.lastActive?.toMillis ? s.lastActive.toMillis() : 0;
      if (newTime > existingTime) {
        uniqueMap.set(key, s);
      }
    }
  });

  const uniqueStudents = Array.from(uniqueMap.values());

  // 전체 학생 데이터에서 기분 통계 계산
  const total = uniqueStudents.length;
  const goodCount = uniqueStudents.filter(s => s.mood === '건강').length;
  const normalCount = uniqueStudents.filter(s => s.mood === '보통').length;
  const badCount = uniqueStudents.filter(s => s.mood === '힘듦').length;

  const goodPercent = total === 0 ? 0 : Math.round((goodCount / total) * 100);
  const normalPercent = total === 0 ? 0 : Math.round((normalCount / total) * 100);
  const badPercent = total === 0 ? 0 : Math.round((badCount / total) * 100);

  // 현재 학급 상태 결정
  let currentStatus = '알 수 없음';
  let statusColor = '#94a0b3';
  
  if (total > 0) {
    if (badPercent >= 30) {
      currentStatus = '빨강 (개입 필요)';
      statusColor = '#d92d20';
    } else if (normalPercent >= 50 || badPercent > 0) {
      currentStatus = '노랑 (주의 요망)';
      statusColor = '#e0b02a';
    } else {
      currentStatus = '초록 (안정적)';
      statusColor = '#3fae6a';
    }
  }

  const label = currentStatus.startsWith('빨강') ? '개입 필요' : currentStatus.startsWith('노랑') ? '주의' : currentStatus.startsWith('초록') ? '안정' : '자료 없음';
  const rows = [
    { k: 'good', name: '건강', n: goodCount, p: goodPercent },
    { k: 'mid', name: '보통', n: normalCount, p: normalPercent },
    { k: 'low', name: '지원 필요', n: badCount, p: badPercent },
  ];

  return (
    <div className="glass-card widget signal-widget mood">
      <div className="mood-head">
        <div className="widget-title">학급 기분</div>
        <span className="mood-state" style={{ '--c': statusColor }}><i />{label}</span>
      </div>
      <div className="mood-bar" aria-hidden="true">
        {rows.map(r => r.n > 0 && <span key={r.k} className={r.k} style={{ flexGrow: r.n }} />)}
      </div>
      <div className="mood-nums">
        {rows.map(r => (
          <div key={r.k} className={r.k}>
            <b>{r.n}</b><span>{r.name}</span><em>{r.p}%</em>
          </div>
        ))}
      </div>
      <div className="mood-why">
        {total}명 참여. {currentStatus.startsWith('빨강') ? `지원 필요 학생이 30% 이상(${badCount}명)이라 빨강` : currentStatus.startsWith('노랑') ? (badCount > 0 ? `지원 필요 학생이 ${badCount}명 있어서 노랑 — 한 명이라도 있으면 초록이 되지 않아요` : `보통이 절반 이상이라 노랑`) : '지원 필요 0명, 보통 절반 미만이라 초록'}
      </div>
    </div>
  );
};

export default EmotionalSignal;
