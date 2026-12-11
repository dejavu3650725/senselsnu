import React, { useState } from 'react';
import { Users, HeartHandshake, LayoutGrid, Mail, ShieldCheck } from 'lucide-react';

/**
 * 첫 로그인 환영 창 — 한 번만(브라우저 기준). "1분 체험 시작"이 QuickTour를 연다.
 * 언제든 상단바의 [1분 체험] 버튼으로 다시 볼 수 있다.
 */
const KEY = 'sensel-welcome-seen';

const TeacherTutorial = ({ onStartTour, isDemo }) => {
  const [isOpen, setIsOpen] = useState(() => { try { return localStorage.getItem(KEY) !== '1'; } catch { return true; } });
  const close = () => { try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ } setIsOpen(false); };
  if (!isOpen) return null;

  const rows = [
    { icon: <Users size={18} />, t: '학생이 대화합니다', d: '긍정적인 질문만으로 오늘의 기분과 함께하고 싶은 친구를 자연스럽게 이야기합니다. 학생 첫 화면에는 분석 이야기가 없습니다.' },
    { icon: <HeartHandshake size={18} />, t: '선생님이 한눈에 봅니다', d: '소시오그램, 갈등·외로움 신호, 긴급 알림(5개 중대 범주만)이 정리됩니다. 관계망은 선생님만 봅니다.' },
    { icon: <LayoutGrid size={18} />, t: '교실이 달라집니다', d: '근거 성취기준이 붙은 자리 배치·맞춤 처방·상담 기록 초안으로 이어집니다.' },
    { icon: <Mail size={18} />, t: '가정과 학교로 잇습니다', d: '가정통신문·학급 리포트·"집에서 해봤어요" 회신, 학운위 심의·보호자 동의 서식까지 한곳에서.' },
    { icon: <ShieldCheck size={18} />, t: '하지 않는 것도 분명합니다', d: '위기 알림은 5개 중대 범주만, 진단하지 않고, 아이 말을 사실로 치지 않으며, 대화 원문은 어른이 볼 수 없습니다. 상담·특수 선생님께는 이것부터 말씀하세요.' },
  ];

  return (
    <div className="sheet-back welcome-back">
      <div className="hello welcome">
        <h2 className="hello-title">센셀에 오신 것을 환영합니다</h2>
        <p className="hello-sub">{isDemo ? '체험 학급입니다. 가상 학생 23명의 관계망·신호·기록이 들어 있어요.' : '평가가 아니라 심리적 안전망을 만드는 도구입니다.'}</p>
        <ol className="hello-list">
          {rows.map((r, i) => (
            <li key={r.t}>
              <span className="hello-num">{i + 1}</span>
              <div><b>{r.t}</b><span>{r.d}</span></div>
            </li>
          ))}
        </ol>
        <div className="welcome-actions">
          <button className="welcome-skip" onClick={close}>바로 시작</button>
          <button className="sheet-go" onClick={() => { close(); if (onStartTour) onStartTour(); }}>1분 체험으로 둘러보기</button>
        </div>
        <div className="welcome-foot">언제든 위쪽의 [1분 체험] 단추로 다시 볼 수 있어요.</div>
      </div>
    </div>
  );
};

export default TeacherTutorial;
