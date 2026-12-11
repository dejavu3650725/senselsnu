import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, BookOpen, Users, LogIn, KeyRound, X } from 'lucide-react';
import { auth, googleProvider, db } from '../firebase';
import { signInWithPopup } from 'firebase/auth';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { ensureStudentSession } from '../utils/apiClient';

// 별자리 나무: 별(아이) 스물세 개가 선으로 이어져 한 그루 나무가 된다.
// 선생님에게는 별자리(관계)로, 아이에게는 나무(이야기 친구)로 보이는 SEN SEL의 표시.
import { DEMO_CLASS_CODE, LEGACY_DEMO_CODES } from '../data/demoStudents';
const STARS = [
  [200, 452, 3.2], [200, 398, 3.6], [199, 342, 4.2],
  [156, 306, 3.4], [116, 276, 3], [82, 238, 2.6],
  [246, 304, 3.6], [288, 270, 3.2], [322, 230, 2.6],
  [200, 282, 5], [164, 232, 3.8], [238, 228, 4.2],
  [128, 190, 3], [200, 186, 5.4], [272, 182, 3.2],
  [98, 148, 2.4], [160, 136, 3.4], [240, 132, 3.8], [304, 140, 2.4],
  [134, 92, 2.6], [200, 92, 4.4], [264, 86, 2.8], [200, 44, 3.2],
];
const LINKS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [6, 7], [7, 8], [2, 9],
  [9, 10], [9, 11], [10, 12], [10, 13], [11, 13], [11, 14], [12, 15], [12, 16],
  [13, 16], [13, 17], [14, 17], [14, 18], [16, 19], [16, 20], [17, 20], [17, 21], [20, 22],
];
const DUST = [[34, 60, 1], [70, 330, 0.9], [352, 70, 1.1], [372, 330, 0.8], [318, 410, 1], [52, 430, 0.8], [20, 200, 0.7], [384, 190, 0.9], [300, 30, 0.7], [96, 30, 0.8], [260, 440, 0.7], [140, 380, 0.6]];
const GOLD = new Set([9, 13, 20, 2, 11]);

// lit: 학급 코드를 한 글자 적을 때마다 아래에서부터 별이 하나씩 금빛으로 켜진다.
const StarTree = ({ lit = 0 }) => (
  <svg className="star-tree" viewBox="0 0 400 480" preserveAspectRatio="xMidYMid meet">
    {DUST.map(([x, y, r], i) => <circle key={`d${i}`} className="dust" cx={x} cy={y} r={r} style={{ '--i': i }} />)}
    {LINKS.map(([a, b], i) => (
      <line key={`l${i}`} className="link" pathLength="1" x1={STARS[a][0]} y1={STARS[a][1]} x2={STARS[b][0]} y2={STARS[b][1]} style={{ '--i': i }} />
    ))}
    {LINKS.map(([a, b], i) => (
      <line key={`g${i}`} className="flow" pathLength="1" x1={STARS[a][0]} y1={STARS[a][1]} x2={STARS[b][0]} y2={STARS[b][1]} style={{ '--i': i }} />
    ))}
    {STARS.map(([x, y, r], i) => (
      <g key={`s${i}`} className={`star${GOLD.has(i) ? ' gold' : ''}${i < lit ? ' lit' : ''}`} style={{ '--i': i }}>
        <circle className="halo" cx={x} cy={y} r={r * 3.2} />
        <circle className="core" cx={x} cy={y} r={r} />
      </g>
    ))}
  </svg>
);

/**
 * 첫 화면 (/) — 선생님·학생이 같은 화면에서 바로 갈라진다.
 * 학생도 보는 화면이므로 관계망·분석·처방 같은 말은 쓰지 않는다. 브랜드(SEN SEL)는 크게.
 */
const RoleSelection = () => {
  const navigate = useNavigate();
  const [classCodeInput, setClassCodeInput] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [codeModal, setCodeModal] = useState(false);
  const [teacherCode, setTeacherCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const TEACHER_CODE = 'SENSELSNU';
  const [error, setError] = useState('');
  // 어느 입구를 보고 있는지: 선생님 쪽이면 별자리가, 학생 쪽이면 나무가 도드라진다.
  const [look, setLook] = useState('');

  // 선생님 확인: 구글 로그인 전에 교사용 코드를 한 번 받는다 (이 브라우저에 기억)
  const startTeacher = () => {
    let saved = '';
    try { saved = localStorage.getItem('sensel-teacher-code') || ''; } catch { /* ignore */ }
    if (saved) handleTeacherLogin(); else { setTeacherCode(''); setCodeError(''); setCodeModal(true); }
  };
  const confirmCode = () => {
    const code = teacherCode.trim().toUpperCase();
    if (!code) { setCodeError('교사용 코드를 입력해 주세요.'); return; }
    if (code !== TEACHER_CODE) { setCodeError('코드가 맞지 않아요. 연수·안내에서 받은 교사용 코드를 확인해 주세요.'); return; }
    try { localStorage.setItem('sensel-teacher-code', code); } catch { /* ignore */ }
    setCodeModal(false);
    handleTeacherLogin();
  };

  const handleTeacherLogin = async () => {
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      navigate('/teacher-setup');
    } catch (e) {
      console.error('Google Sign In Error', e);
      alert('로그인 중 오류가 발생했습니다.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleStudentJoin = async () => {
    const code = classCodeInput.trim();
    if (!code) { setError('선생님이 알려준 학급 코드를 적어 줘.'); return; }
    setIsVerifying(true); setError('');
    try {
      await ensureStudentSession(null);
      // 예전에 안내된 체험 학급 코드(2026ai)는 지금의 체험 학급으로 이어 준다.
      let joinCode = LEGACY_DEMO_CODES.includes(code.toLowerCase()) ? DEMO_CLASS_CODE : code;
      let classSnap = await getDoc(doc(db, 'classes', joinCode));
      if (!classSnap.exists() && joinCode === code && code.toUpperCase() !== code) { joinCode = code.toUpperCase(); classSnap = await getDoc(doc(db, 'classes', joinCode)); }
      let isValid = classSnap.exists();
      if (!isValid) {
        try {
          const q = query(collection(db, 'teachers'), where('classCode', '==', code));
          isValid = !(await getDocs(q)).empty;
        } catch { /* 권한 없음 → 무효 처리 */ }
      }
      if (isValid) {
        await ensureStudentSession(joinCode);
        sessionStorage.setItem('studentClassCode', joinCode);
        navigate('/student');
      } else {
        setError('그 코드는 없는 것 같아. 선생님께 다시 물어봐 줘.');
      }
    } catch (e) {
      console.error('Class code verification error', e);
      const code = e?.code || e?.message || '';
      const hint = /network|unavailable|offline|timeout/i.test(code)
        ? '인터넷이나 학교 네트워크가 막고 있는 것 같아. 선생님께 이 화면을 보여 줘.'
        : /storage|indexeddb|cookie/i.test(code)
          ? '이 브라우저 설정이 막고 있는 것 같아. 선생님께 이 화면을 보여 줘.'
          : '잠시 후 다시 해 볼래? 계속 안 되면 선생님께 이 화면을 보여 줘.';
      setError(`확인하는 중에 문제가 생겼어. ${hint}${code ? ` (오류: ${String(code).slice(0, 80)})` : ''}`);
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className={`landing night${look ? ` is-${look}` : ''}`}>
      <div className="night-sky" aria-hidden="true"><StarTree lit={classCodeInput.trim().length * 2} /></div>

      <header className="night-head">
        <span className="night-mark"><Shield size={20} /></span>
        <span className="night-word" translate="no">SEN SEL</span>
      </header>

      <div className="night-hero">
        <h1 className="night-brand" translate="no"><span>SEN</span> <span>SEL</span></h1>
        <p className="night-line">별 하나하나가 이어져,<br />우리 반이 됩니다.</p>
        <p className="night-sub">선생님은 구글 계정으로, 학생은 학급 코드로 들어와요.</p>
      </div>

      <div className="night-doors">
        <div className="door" onMouseEnter={() => setLook('teacher')} onMouseLeave={() => setLook('')} onFocus={() => setLook('teacher')} onBlur={() => setLook('')}>
          <div className="door-top">
            <span className="door-icon teacher"><BookOpen size={22} /></span>
            <h2>선생님</h2>
          </div>
          <p>학교 구글 계정으로 들어와 학급을 만들면, 학생에게 나눠 줄 학급 코드가 나옵니다.</p>
          <div className="door-tags"><span>가상 학급으로 먼저 체험</span><span>1분이면 둘러봅니다</span></div>
          <button className="role-btn teacher" onClick={startTeacher} disabled={isSigningIn}><LogIn size={18} /> {isSigningIn ? '로그인 중…' : '구글 계정으로 로그인'}</button>
        </div>

        <div className="door" onMouseEnter={() => setLook('student')} onMouseLeave={() => setLook('')} onFocus={() => setLook('student')} onBlur={() => setLook('')}>
          <div className="door-top">
            <span className="door-icon student"><Users size={22} /></span>
            <h2>학생</h2>
          </div>
          <p>선생님이 알려 준 학급 코드만 적으면 돼. 가입 없이 바로 나무와 이야기할 수 있어.</p>
          <input
            className="code-input"
            type="text"
            value={classCodeInput}
            onChange={e => { setClassCodeInput(e.target.value); setError(''); }}
            placeholder="학급 코드"
            aria-label="학급 코드"
            maxLength={12}
            onKeyDown={e => e.key === 'Enter' && handleStudentJoin()}
          />
          {error && <div className="code-error">{error}</div>}
          <button className="role-btn student" onClick={handleStudentJoin} disabled={isVerifying}>{isVerifying ? '확인 중…' : '나무에게 가기'}</button>
        </div>
      </div>

      {codeModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }} onClick={() => setCodeModal(false)}>
          <div className="glass-card" style={{ width: '100%', maxWidth: '420px', background: '#fff', borderRadius: '22px', padding: '26px', boxShadow: '0 24px 60px rgba(0,0,0,0.3)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
              <div style={{ width: 44, height: 44, borderRadius: '14px', background: 'var(--primary-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><KeyRound size={22} color="var(--primary-color)" /></div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: '1.15rem', color: 'var(--text-strong)' }}>선생님 확인</div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>교사용 코드를 한 번만 입력하면 다음부터는 바로 로그인돼요.</div>
              </div>
              <button onClick={() => setCodeModal(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-faint)', display: 'flex' }}><X size={18} /></button>
            </div>
            <input className="code-input" autoFocus value={teacherCode} onChange={e => { setTeacherCode(e.target.value.toUpperCase()); setCodeError(''); }} placeholder="교사용 코드" onKeyDown={e => e.key === 'Enter' && confirmCode()} />
            {codeError && <div className="code-error" style={{ marginTop: '8px' }}>{codeError}</div>}
            <button className="role-btn teacher" style={{ marginTop: '14px' }} onClick={confirmCode}><LogIn size={18} /> 확인하고 구글 로그인</button>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-faint)', textAlign: 'center', marginTop: '10px' }}>학생은 이 코드가 필요 없어요. 왼쪽 [학생] 칸에 학급 코드를 적으면 돼요.</div>
          </div>
        </div>
      )}

      <div className="night-notes">
        <div><b>어떤 이야기든 괜찮아</b>정답은 없어. 나무는 끝까지 듣고, 궁금한 건 하나씩만 물어봐.</div>
        <div><b>나무는 사람이 아니야</b>AI 친구야. 네가 한 말을 그대로 저장하지 않고, 이름이나 전화번호는 묻지 않아.</div>
        <div><b>힘든 일이 있으면</b>혼자 견디지 않아도 돼. 많이 힘든 일은 선생님이나 어른이 함께 도울 수 있어.</div>
      </div>
    </div>
  );
};

export default RoleSelection;
