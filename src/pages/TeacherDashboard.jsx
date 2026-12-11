import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Sociogram from '../components/Sociogram';
import EmotionalSignal from '../components/EmotionalSignal';
import InterventionTable from '../components/InterventionTable';
import Topbar from '../components/Topbar';
import TeacherTutorial from '../components/TeacherTutorial';
import QuickTour from '../components/QuickTour';
import TodayActivity from '../components/TodayActivity';
import WeeklyBrief from '../components/WeeklyBrief';
import ChatbotSettingsModal from '../components/ChatbotSettingsModal';
import TeacherSettingsModal from '../components/TeacherSettingsModal';
import ClassAnalysis from '../components/ClassAnalysis';
import CustomPrescription from '../components/CustomPrescription';
import Report from '../components/Report';
import StudentManagement from '../components/StudentManagement';
import SeatingChart from '../components/SeatingChart';
import RelationshipWatch from '../components/RelationshipWatch';
import FamilyLink from '../components/FamilyLink';
import GuidelineCheck from '../components/GuidelineCheck';
import TodayFeed from '../components/TodayFeed';
import AnnualPlan from '../components/AnnualPlan';
import CounselLog from '../components/CounselLog';
import { db, auth } from '../firebase';
import { collection, onSnapshot, query, orderBy, where, doc, getDoc, updateDoc, setDoc, arrayUnion } from 'firebase/firestore';
import { syncClassIndex, TEACHER_NOTE_FIELDS } from '../utils/classIndex';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { Check, Users, Settings, FileSignature, Copy, X, ChevronDown, ChevronUp } from 'lucide-react';

const TeacherDashboard = () => {
  const navigate = useNavigate();
  const [activeMenu, setActiveMenu] = useState('대시보드');
  const [tourOpen, setTourOpen] = useState(false);
  const [isChatbotModalOpen, setIsChatbotModalOpen] = useState(false);
  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState(false);
  const [rawStudents, setRawStudents] = useState([]);   // students 문서 원본 (학생 본인 기록)
  const [teacherNotes, setTeacherNotes] = useState({});  // teacherNotes (교사 전용: 처방·알림 조치) — 학생은 못 읽음
  const [classLoaded, setClassLoaded] = useState(false);
  // 화면 컴포넌트는 지금처럼 한 객체로 쓴다 (s.aiPrescriptionData, s.alertActions 등)
  const studentsData = useMemo(() => rawStudents.map(s => {
    const n = teacherNotes[s.id];
    if (!n) return s;
    const { classCode: _c, ...rest } = n; // eslint-disable-line no-unused-vars
    return { ...s, ...rest };
  }), [rawStudents, teacherNotes]);
  const [teacherProfile, setTeacherProfile] = useState({ teacherName: '', className: '' });
  const [activeClass, setActiveClass] = useState(null); // 현재 입장한 학급 정보 (다중 학급)
  const [currentUser, setCurrentUser] = useState(null);
  const [focusStudentId, setFocusStudentId] = useState(null); // 대시보드 → 맞춤 처방으로 이동 시 강조할 학생
  const currentClassCode = sessionStorage.getItem('currentClassCode');
  const [quickstartHidden, setQuickstartHidden] = useState(() => { try { return localStorage.getItem(`qs-hidden-${sessionStorage.getItem('currentClassCode')}`) === '1'; } catch { return false; } });
  const [codeCopied, setCodeCopied] = useState(false);

  const openConsent = () => window.open(`/consent/${currentClassCode}`, '_blank', 'noopener');
  const handleLogout = async () => { try { await signOut(auth); } catch { /* ignore */ } sessionStorage.removeItem('currentClassCode'); navigate('/'); };
  const copyCode = async () => { try { await navigator.clipboard.writeText(currentClassCode || ''); setCodeCopied(true); setTimeout(() => setCodeCopied(false), 1500); } catch { /* ignore */ } };
  const hideQuickstart = () => { setQuickstartHidden(true); try { localStorage.setItem(`qs-hidden-${currentClassCode}`, '1'); } catch { /* ignore */ } };
  const showQuickstart = () => { setQuickstartHidden(false); try { localStorage.removeItem(`qs-hidden-${currentClassCode}`); } catch { /* ignore */ } };

  // 현재 학급 정보 불러오기 (classes 컬렉션, 없으면 teacherProfile로 폴백)
  useEffect(() => {
    if (!currentClassCode) return;
    getDoc(doc(db, 'classes', currentClassCode))
      .then(snap => { if (snap.exists()) setActiveClass(snap.data()); })
      .catch(err => console.error('Failed to load class info:', err))
      .finally(() => setClassLoaded(true));
  }, [currentClassCode]);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (user) {
        setCurrentUser(user);
      } else {
        navigate('/');
      }
    });
    return () => unsubscribeAuth();
  }, [navigate]);

  useEffect(() => {
    if (!currentClassCode) return;
    
    // 파이어베이스에서 학생 데이터 실시간으로 불러오기 (classCode로 필터링)
    const q = query(collection(db, 'students'), where('classCode', '==', currentClassCode), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (querySnapshot) => {
      const students = [];
      querySnapshot.forEach((doc) => {
        students.push({ id: doc.id, ...doc.data() });
      });
      setRawStudents(students);
      // 원문 저장 기능 제거(2026.9): 예전에 남은 대화 원문은 담임이 열람할 수 없도록 조용히 비운다 (신호·알림·처방은 유지)
      const stale = students.filter(s => Array.isArray(s.messages) && s.messages.length > 0);
      if (stale.length && !window.__senselPurging) {
        window.__senselPurging = true;
        Promise.all(stale.map(s => updateDoc(doc(db, 'students', s.id), { messages: [], transcriptsPurgedAt: new Date().toISOString() }).catch(() => {}))).finally(() => { window.__senselPurging = false; });
      }
    }, (error) => {
      console.error("Error fetching students: ", error);
    });

    // 교사 전용 기록 (처방·알림 확인·조치 메모)
    const unsubNotes = onSnapshot(query(collection(db, 'teacherNotes'), where('classCode', '==', currentClassCode)), (snap) => {
      const m = {}; snap.forEach(d => { m[d.id] = d.data(); }); setTeacherNotes(m);
    }, (error) => console.error('Error fetching teacher notes: ', error));

    return () => { unsubscribe(); unsubNotes(); };
  }, [currentClassCode]);

  // 학생 이름 연결표·챗봇 명단 맞추기 + 학생 문서에 남은 교사 전용 필드 이전 (학생 명단이 바뀔 때마다, 2초 모아서)
  // 대화 한 턴마다(lastActive) 돌지 않도록, 연결표에 영향을 주는 값이 바뀔 때만 동기화한다
  const syncingRef = useRef(false);
  const lastSyncSigRef = useRef('');
  const [indexError, setIndexError] = useState('');
  const [syncNudge, setSyncNudge] = useState(0);
  const latestSigRef = useRef('');
  const indexErrorRef = useRef(false);
  const pinRequired = activeClass?.pinRequired === true;
  const indexSig = useMemo(() => JSON.stringify([pinRequired, ...rawStudents.map(s => [
    s.id, s.realName || '', s.nickname || '', s.avatar || '', s.gender || '',
    TEACHER_NOTE_FIELDS.filter(f => s[f] !== undefined).join(','),
    teacherNotes[s.id]?.pin || '',
  ]).sort()]), [rawStudents, teacherNotes, pinRequired]);

  // 학생 PIN 켜기/끄기 (켜면 대시보드 동기화가 PIN 발급·연결표 교체를 한다. 끄면 이름만으로 다시 들어올 수 있다)
  const handleTogglePin = async (next) => {
    await setDoc(doc(db, 'classes', currentClassCode), { pinRequired: next }, { merge: true });
    setActiveClass(prev => ({ ...(prev || {}), pinRequired: next }));
  };
  useEffect(() => {
    if (!currentClassCode || !classLoaded || !currentUser) return;
    const sig = `${currentClassCode}|${indexSig}`;
    latestSigRef.current = sig;
    if (sig === lastSyncSigRef.current) return;
    const t = setTimeout(async () => {
      if (syncingRef.current) { setSyncNudge(n => n + 1); return; } // 진행 중이면 끝난 뒤 다시
      syncingRef.current = true;
      try {
        await syncClassIndex(currentClassCode, rawStudents, teacherNotes, activeClass || {});
        lastSyncSigRef.current = sig;
        setIndexError(''); indexErrorRef.current = false;
        if (activeClass && !activeClass.indexVersion) setActiveClass(prev => ({ ...(prev || {}), indexVersion: 1 }));
      } catch (e) {
        console.error('학급 연결표 동기화 실패 (보안 규칙 게시 여부 확인):', e);
        indexErrorRef.current = true;
        setIndexError(e?.code === 'permission-denied'
          ? 'Firebase 콘솔에 새 보안 규칙이 게시되지 않았습니다. 규칙을 게시한 뒤 이 화면을 새로고침해야 학생이 들어올 수 있어요.'
          : `학생 입장 준비 중 오류가 났습니다 (${e?.code || e?.message || '알 수 없음'}). 새로고침해 보세요.`);
      }
      finally {
        syncingRef.current = false;
        if (latestSigRef.current !== lastSyncSigRef.current && !indexErrorRef.current) setSyncNudge(n => n + 1);
      }
    }, 2000);
    return () => clearTimeout(t);
  }, [currentClassCode, classLoaded, currentUser, indexSig, syncNudge]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!currentUser) return;
    
    // 파이어베이스에서 교사 프로필 설정 불러오기
    const loadTeacherProfile = async () => {
      try {
        const docRef = doc(db, 'teachers', currentUser.uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setTeacherProfile(docSnap.data());
        }
      } catch (error) {
        console.error("Failed to load teacher profile:", error);
      }
    };
    loadTeacherProfile();
  }, [currentUser]);

  // ===== 긴급 알림(Red Alert) 프로토콜 =====
  // 학생 문서의 alerts 중 교사가 아직 확인하지 않은(alertsAckedAt 이후) 위기 신호 집계
  const urgentAlerts = [];
  studentsData.forEach(s => {
    const ackedAt = s.alertsAckedAt || '';
    (s.alerts || []).forEach(a => {
      if (a && a.timestamp && (!ackedAt || a.timestamp > ackedAt)) {
        urgentAlerts.push({ studentId: s.id, name: s.realName, avatar: s.avatar, reason: a.reason || '위기 신호 감지', timestamp: a.timestamp, excerpt: a.excerpt || '' });
      }
    });
  });
  urgentAlerts.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

  // 새 긴급 알림 도착 시 브라우저 푸시 알림 (권한이 허용된 경우)
  const prevAlertCountRef = useRef(0);
  useEffect(() => {
    if (
      urgentAlerts.length > prevAlertCountRef.current &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      const latest = urgentAlerts[0];
      try {
        new Notification('🚨 SEN-SEL 긴급 알림', { body: `${latest.name} 학생: ${latest.reason}` });
      } catch (e) { /* 일부 브라우저 미지원 */ }
    }
    prevAlertCountRef.current = urgentAlerts.length;
  }, [urgentAlerts.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // 긴급 알림 확인 처리
  const [ackNotes, setAckNotes] = useState({});
  const [alertOpen, setAlertOpen] = useState(false); // 대시보드가 아닌 메뉴에서는 긴급 알림을 한 줄로 접어 둔다
  const handleAckAlert = async (studentId, alertTimestamp) => {
    const note = (ackNotes[studentId] || '').trim();
    try {
      const upd = { alertsAckedAt: new Date().toISOString() };
      // 조치 기록: '알고도 방치'가 아니라 '알고 조치'했다는 근거가 남는다 (메모가 비어 있어도 확인 시각은 기록)
      upd.alertActions = arrayUnion({ alertTimestamp: alertTimestamp || null, ackedAt: upd.alertsAckedAt, note: note || '(메모 없음) 확인함' });
      await setDoc(doc(db, 'teacherNotes', studentId), { classCode: currentClassCode, ...upd }, { merge: true });
      setAckNotes(prev => ({ ...prev, [studentId]: '' }));
    } catch (error) {
      console.error('Failed to acknowledge alert:', error);
    }
  };

  const formatAlertTime = (iso) => {
    try {
      return new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch { return ''; }
  };

  return (
    <div className="app-container">
      <TeacherTutorial onStartTour={() => setTourOpen(true)} isDemo={activeClass?.isDemo === true} />
      <QuickTour open={tourOpen} onClose={() => setTourOpen(false)} setActiveMenu={setActiveMenu} onFinish={() => navigate('/teacher-setup')} />
      <Topbar
        teacherProfile={teacherProfile}
        classCode={currentClassCode}
        className={activeClass?.className || teacherProfile.className}
        onSwitchClass={() => navigate('/teacher-setup')}
        onLogout={handleLogout}
        onOpenConsent={openConsent}
        onStartTour={() => setTourOpen(true)}
      />
      <div className="main-layout">
        <Sidebar 
          activeMenu={activeMenu} 
          setActiveMenu={(menu) => {
            if (menu === '챗봇 설정') setIsChatbotModalOpen(true);
            else if (menu === '기본 설정') setIsTeacherModalOpen(true);
            else setActiveMenu(menu);
          }} 
          teacherProfile={teacherProfile}
          badges={{ '맞춤 처방': urgentAlerts.length }}
        />
        
        <div className="dashboard-content">
          {indexError && (
            <div role="alert" style={{ marginBottom: '16px', background: '#fffaf0', border: '1px solid #dd6b20', borderRadius: '12px', padding: '12px 16px', color: '#9c4221', fontSize: '0.9rem', lineHeight: 1.5 }}>
              ⚠️ {indexError}
            </div>
          )}
          {/* 🚨 긴급 알림(Red Alert) 배너 - 어떤 메뉴에서든 최상단 표시 */}
          {urgentAlerts.length > 0 && (
            <div className={`alert-box${activeMenu !== '대시보드' && !alertOpen ? ' is-compact' : ''}`}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                <div className="alert-head">
                  <span className="alert-dot" aria-hidden="true" />긴급 알림 {urgentAlerts.length}건<span className="alert-say">위기 신호가 감지되었습니다. 바로 확인해 주세요.</span>
                  <span className="alert-who">{urgentAlerts.map(a => a.name).join(', ')}</span>
                </div>
                {activeMenu !== '대시보드' && (
                  <button className="alert-toggle" onClick={() => setAlertOpen(v => !v)}>{alertOpen ? '접기' : '확인하기'}</button>
                )}
                {typeof Notification !== 'undefined' && Notification.permission === 'default' && (
                  <button
                    onClick={() => Notification.requestPermission()}
                    style={{ padding: '6px 12px', borderRadius: '10px', border: '1px solid #e53e3e', background: 'white', color: '#c53030', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer' }}
                  >
                    브라우저 알림 켜기
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {urgentAlerts.map((a, idx) => (
                  <div key={`${a.studentId}-${idx}`} className="alert-row">
                    <span style={{ fontSize: '1.4rem' }}>{a.avatar || '👤'}</span>
                    <b style={{ color: '#2d3748' }}>{a.name}</b>
                    <span style={{ color: '#c53030', fontWeight: 600 }}>{a.reason}</span>
                    <span style={{ color: '#a0aec0', fontSize: '0.85rem' }}>{formatAlertTime(a.timestamp)}</span>
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        value={ackNotes[a.studentId] || ''}
                        onChange={e => setAckNotes(prev => ({ ...prev, [a.studentId]: e.target.value }))}
                        placeholder="조치 메모 (예: 면담, 보호자 통화)"
                        style={{ padding: '8px 10px', borderRadius: '10px', border: '1px solid #feb2b2', fontSize: '0.82rem', minWidth: '220px' }}
                      />
                      <button
                        onClick={() => handleAckAlert(a.studentId, a.timestamp)}
                        style={{ padding: '8px 16px', borderRadius: '10px', border: 'none', background: '#e53e3e', color: 'white', fontWeight: 'bold', fontSize: '0.85rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
                      >
                        확인·조치 기록
                      </button>
                    </div>
                    {a.excerpt && (
                      <details style={{ flexBasis: '100%', fontSize: '0.82rem', color: '#4a5568' }}>
                        <summary style={{ cursor: 'pointer', color: '#9c4221', fontWeight: 600 }}>대화 전후 보기</summary>
                        <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: '6px 0 0 0', background: '#fffaf0', padding: '8px 10px', borderRadius: '8px', lineHeight: 1.5 }}>{a.excerpt}</pre>
                      </details>
                    )}
                  </div>
                ))}
              </div>
              <p className="alert-note">
                알림은 학생이 챗봇에게 한 말을 바탕으로 한 것으로, 사실 확인이 필요합니다. [확인·조치 기록]을 누르면 확인 시각과 메모가 학생 기록에 남아 이후 '알고 조치했다'는 근거가 됩니다. 중대 사안은 학교 절차(학교폭력 사안 처리, Wee클래스)를 따르세요.
              </p>
            </div>
          )}

          <div className={`header-row${activeMenu !== '대시보드' ? ' is-sub' : ''}`} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
            <h1 className="dashboard-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              {(activeClass?.className || teacherProfile.className || '우리 반')}
              <span style={{ fontWeight: 500, color: 'var(--text-muted)', fontSize: '1rem' }}>관계망 · 정서 건강</span>
              {activeClass?.isDemo && <span className="chip" style={{ color: '#6b46c1', background: '#faf5ff', borderColor: '#d6bcfa' }}>체험 학급</span>}
            </h1>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              {new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })} · 학생 {studentsData.length}명
              {codeCopied && <span style={{ marginLeft: '8px', color: 'var(--success)', fontWeight: 700 }}>학급 코드 복사됨</span>}
            </div>
          </div>

          {activeMenu === '대시보드' && (
            <div className="dashboard-grid">
              <Sociogram studentsData={studentsData} teacherProfile={teacherProfile} />
              <div className="dashboard-side">
                <EmotionalSignal studentsData={studentsData} />
                <InterventionTable
                  studentsData={studentsData}
                  onOpenPrescription={(studentId) => { setFocusStudentId(studentId); setActiveMenu('맞춤 처방'); }}
                />
              </div>
            </div>
          )}
          {/* 시작 체크리스트 — 학급 준비가 덜 된 동안만 표시 */}
          {activeMenu === '대시보드' && (() => {
            const steps = [
              { key: 'students', done: studentsData.length >= 3, title: '학생 명단 등록', desc: studentsData.length ? `${studentsData.length}명 등록됨` : '실명·닉네임·성별을 한 번에 붙여넣기', action: () => setActiveMenu('학생 관리'), icon: <Users size={15} /> },
              { key: 'chat', done: !!teacherProfile?.chatConfig, title: '챗봇 설정 저장', desc: '말투·관심 주제만 고르면 끝 (1분)', action: () => setIsChatbotModalOpen(true), icon: <Settings size={15} /> },
              { key: 'school', done: teacherProfile?.chatConfig?.committeeApproved === true && (teacherProfile?.chatConfig?.consentCollected === true || teacherProfile?.chatConfig?.consentConfirmed === true), title: '학교 절차 (서류함)', desc: '학운위 심의·보호자 동의 — 공문·동의서는 서류함에서 내려받기', action: () => setActiveMenu('서류함'), icon: <FileSignature size={15} /> },
              { key: 'code', done: studentsData.some(s => (s.messages || []).length > 0 || (s.sessionDates || []).length > 0), title: '학생 첫 대화', desc: `학급 코드 ${currentClassCode}를 칠판에 적어 주세요`, action: copyCode, icon: <Copy size={15} /> },
            ];
            const doneCount = steps.filter(st => st.done).length;
            if (doneCount === steps.length) return null;
            if (quickstartHidden) {
              return (
                <button className="qs-pill" onClick={showQuickstart} title="시작하기 체크리스트 펼치기">시작하기 {doneCount}/{steps.length} <ChevronDown size={14} /></button>
              );
            }
            return (
              <div className="quickstart slim">
                <div className="qs-title">시작하기 <b>{doneCount}/{steps.length}</b></div>
                <div className="qs-chips">
                  {steps.map((st, i) => (
                    <button key={st.key} className={`qs-chip ${st.done ? 'done' : ''}`} onClick={st.action} title={st.desc}>
                      <span className="qs-num">{st.done ? <Check size={12} /> : i + 1}</span>
                      {st.title}
                    </button>
                  ))}
                </div>
                <button onClick={hideQuickstart} title="접기" className="qs-close"><ChevronUp size={16} /></button>
              </div>
            );
          })()}

          {activeMenu === '대시보드' && (
            <>
              <TodayActivity studentsData={studentsData} onOpenStudent={(id) => { setFocusStudentId(id); setActiveMenu('맞춤 처방'); }} />
              <TodayFeed studentsData={studentsData} teacherProfile={teacherProfile} classCode={currentClassCode} classInfo={activeClass} onOpenStudent={(id) => { setFocusStudentId(id); setActiveMenu('맞춤 처방'); }} />
              <WeeklyBrief studentsData={studentsData} classInfo={activeClass} teacherProfile={teacherProfile} setActiveMenu={setActiveMenu} />
            </>
          )}

          {activeMenu === '학급 분석' && <ClassAnalysis studentsData={studentsData} />}
          {activeMenu === '맞춤 처방' && <CustomPrescription studentsData={studentsData} teacherProfile={teacherProfile} focusStudentId={focusStudentId} />}
          {activeMenu === '학생 관리' && <StudentManagement studentsData={studentsData} classCode={currentClassCode} pinRequired={pinRequired} onTogglePin={handleTogglePin} className={activeClass?.className || teacherProfile.className} />}
          {activeMenu === '자리 배치' && <SeatingChart studentsData={studentsData} classCode={currentClassCode} classLabel={activeClass?.className || teacherProfile.className} teacherProfile={teacherProfile} />}
          {activeMenu === '관계 신호' && <RelationshipWatch studentsData={studentsData} teacherProfile={teacherProfile} />}
          {activeMenu === '연간 계획' && <AnnualPlan studentsData={studentsData} teacherProfile={teacherProfile} classCode={currentClassCode} classLabel={activeClass?.className || teacherProfile.className} />}
          {activeMenu === '서류함' && <GuidelineCheck teacherProfile={{ ...teacherProfile, className: activeClass?.className || teacherProfile.className }} onSaved={(d) => setTeacherProfile(prev => ({ ...prev, ...d }))} classCode={currentClassCode} studentsData={studentsData} />}
          {activeMenu === '기록' && <CounselLog studentsData={studentsData} teacherProfile={teacherProfile} classLabel={activeClass?.className || teacherProfile.className} />}
          {activeMenu === '가정 연계' && <FamilyLink studentsData={studentsData} teacherProfile={teacherProfile} classCode={currentClassCode} classLabel={activeClass?.className || teacherProfile.className} classInfo={activeClass} />}
          {activeMenu === '리포트' && <Report studentsData={studentsData} teacherProfile={teacherProfile} />}
        </div>
      </div>
      
      {/* 챗봇 프롬프트 설정 모달 */}
      {isChatbotModalOpen && (
        <ChatbotSettingsModal onClose={() => setIsChatbotModalOpen(false)} onSaved={(d) => setTeacherProfile(prev => ({ ...prev, ...d }))} />
      )}
      
      {/* 교사 프로필(기본 설정) 모달 */}
      {isTeacherModalOpen && (
        <TeacherSettingsModal 
          onClose={() => setIsTeacherModalOpen(false)} 
          onSave={(data) => setTeacherProfile(data)} 
        />
      )}
    </div>
  );
};

export default TeacherDashboard;
