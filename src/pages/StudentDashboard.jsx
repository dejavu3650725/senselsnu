import React, { useState, useEffect, useRef } from 'react';
import { Send, Smile, ArrowLeft, Frown, Meh } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import StudentTutorial from '../components/StudentTutorial';
import { db } from '../firebase';
import { collection, updateDoc, doc, arrayUnion, serverTimestamp, getDocs, getDoc, setDoc, query, where, writeBatch } from 'firebase/firestore';
import { keyId, keySuffix, nameKey, normalizePin, isValidRealName, INDEX_VERSION } from '../utils/classIndex';
import { apiPost, ensureStudentSession } from '../utils/apiClient';
import { seoulGradeLabel } from '../utils/seoulSel';
import { skillsForLevel, areaOfSkill, monthlySkillCounts, badgeFor, defaultMission, missionById, weekKey, dayKey } from '../utils/growth';
import TreeScene from '../components/TreeScene';
import GrowthPanel from '../components/GrowthPanel';
import { studentPromises } from '../utils/aiGuideline';
import { validateNickname, sanitizeNicknameInput, NICK_MAX } from '../utils/nickname';

const AVATAR_LIST = [
  '🐻', '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐼', '🐨', '🐯',
  '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧', '🐦', '🐤', '🦆',
  '🦅', '🦉', '🦇', '🐺', '🐗', '🐴', '🦄', '🐝', '🐛', '🦋',
  '🐌', '🐞', '🐜', '🦟', '🐢', '🐍', '🦎', '🦖', '🦕', '🐙',
  '🦑', '🦐', '🦞', '🦀', '🐡', '🐠', '🐟', '🐬', '🐳', '🐋',
  '🦈', '🐊', '🐅', '🐆', '🦓', '🦍', '🦧', '🐘', '🦛', '🦏',
  '🐪', '🐫', '🦒', '🦘', '🐃', '🐂', '🐄', '🐎', '🐖', '🐏',
  '🧑‍🚀', '🦸', '🦹', '🧙', '🧚', '🧛', '🧜', '🧝', '🧞', '🧟',
  '🌳', '🌲', '🌵', '🌴', '🍀', '🍁', '🍄', '🌷', '🌹', '🌻'
];

// 입장 인사에서 바로 던지는 긍정 관계 질문 — 관계 파악이 핵심이므로 첫 메시지부터 묻는다 (세션마다 각도 순환)
const OPENING_QUESTIONS = [
  '우리 반에서 여행 가면 같은 방 쓰고 싶은 친구는 누구야?',
  '새 자리 생기면 짝꿍 하고 싶은 친구는 누구야?',
  '오늘 고마웠던 친구 한 명만 말해 줄래?',
  '쉬는 시간에 제일 자주 같이 노는 친구는 누구야?',
  '모둠 활동 하면 같이 하고 싶은 친구는 누구야?',
  '내가 힘들 때 도와줄 것 같은 친구는 누구야?',
  '요즘 더 친해지고 싶은 친구가 있어?',
  '생일 파티에 꼭 부르고 싶은 친구는 누구야?',
];
const pickOpening = (sessionsCount, mood, freeTalkMode) => {
  if (freeTalkMode || mood === '힘듦') return '';
  return OPENING_QUESTIONS[(Math.max(1, Number(sessionsCount) || 1) - 1) % OPENING_QUESTIONS.length];
};

const StudentDashboard = () => {
  const navigate = useNavigate();
  const chatContainerRef = useRef(null);
  const studentClassCode = sessionStorage.getItem('studentClassCode');

  useEffect(() => {
    if (!studentClassCode) {
      alert("학급 코드가 없습니다. 다시 로그인해주세요.");
      navigate('/');
    }
  }, [studentClassCode, navigate]);
  
  // 흐름 제어: 'tutorial' -> 'setup' -> 'dashboard'
  const [step, setStep] = useState('tutorial');
  
  // 로그인(설정) 관련 상태
  const [realName, setRealName] = useState('');
  const [pin, setPin] = useState('');                    // 학생 PIN (학급이 PIN을 켰을 때만)
  const [pinRequired, setPinRequired] = useState(false);
  const [nickname, setNickname] = useState('');
  const [gender, setGender] = useState('');
  const [mood, setMood] = useState('보통');
  const [avatar, setAvatar] = useState('🐻');
  const [studentDocId, setStudentDocId] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [setupError, setSetupError] = useState('');

  // 채팅 관련 상태
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');

  // 상태 추가: 프로필 수정 모달 및 비속어 차단 모달
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isBanned, setIsBanned] = useState(false);

  // 교사가 설정한 P-TISER 및 SEL 학교급
  const [ptiser, setPtiser] = useState(null);
  const [selLevel, setSelLevel] = useState('');
  const [gradeYear, setGradeYear] = useState(null);
  const [isTyping, setIsTyping] = useState(false); // 챗봇 응답 대기 표시
  const [chatConfig, setChatConfig] = useState(null); // 교사 챗봇 설정(프리셋)
  // 대화 원문 보관 여부: 교사가 [챗봇 설정]에서 보호자 동의 확인 후 켠 경우에만 저장 (기본: 신호만 저장)
  const storeTranscripts = false; // 원문 저장 기능 제거(2026.9): 신호만 저장, 위기 알림 전후 발화만 예외
  const [studentMeta, setStudentMeta] = useState({ nominations: [], conflictsCount: 0, lonelyCount: 0, sessionsCount: 1 }); // 학생 맞춤 대화용 이력
  const [skillLog, setSkillLog] = useState([]);       // 성장 기록: [{skill, area, date}]
  const [missionsDone, setMissionsDone] = useState([]); // [{weekKey, missionId, doneAt}]
  const [classMission, setClassMission] = useState(null); // classes/{code}.mission (교사 지정) 없으면 기본 순환
  const [growthOpen, setGrowthOpen] = useState(false);
  const [openingQuestion, setOpeningQuestion] = useState('');   // 입장 인사에 담긴 관계 질문 (서버가 1턴 목표 판단에 사용)
  const [freeTalk, setFreeTalk] = useState(false);           // 담임이 학생 단위로 켠 '자유 대화 모드': 관계 태그·상한 없음, 위기 알림만
  const [consentDenied, setConsentDenied] = useState(false); // 보호자 미동의: 대화는 하되 신호·기록 저장 안 함(위기 알림은 유지)
  // AI 활용 약속 (서울시교육청 가이드라인 학생 핵심 가이드 5·3·6) — 기기당 1회, 학교급 바뀌면 다시
  const [promiseDone, setPromiseDone] = useState(() => { try { return localStorage.getItem('sensel-ai-promise') === (sessionStorage.getItem('studentClassCode') || 'x'); } catch { return false; } });
  const acceptPromise = () => { setPromiseDone(true); try { localStorage.setItem('sensel-ai-promise', sessionStorage.getItem('studentClassCode') || 'x'); } catch { /* ignore */ } };
  const [growthToast, setGrowthToast] = useState('');
  const gradeLabelForSkills = seoulGradeLabel(selLevel, gradeYear);
  const validSkills = skillsForLevel(gradeLabelForSkills).map(s => s.skill);
  const thisWeek = weekKey();
  const mission = (classMission && classMission.weekKey === thisWeek && missionById(classMission.missionId)) || defaultMission(thisWeek);
  const missionDone = missionsDone.some(m => m && m.weekKey === thisWeek);
  const monthCounts = monthlySkillCounts(skillLog);
  const [turnsToday, setTurnsToday] = useState(0);            // 오늘 보낸 메시지 수 (하루 상한용, 새로고침해도 유지)
  const [complaintCounts, setComplaintCounts] = useState({}); // 이번 세션 친구별 갈등 언급 횟수 (반복 호소 완화용)
  const [alertedToday, setAlertedToday] = useState(false);    // 오늘 이미 긴급 알림이 기록됐는지 (하루 1건)
  const todayKey = new Date().toISOString().slice(0, 10);
  const dailyLimit = freeTalk ? 0 : Number(chatConfig?.dailyTurnLimit ?? 30);
  const limitReached = dailyLimit > 0 && turnsToday >= dailyLimit;
  // 학급 친구 닉네임 명단 (LLM이 문맥 추론으로 공식 닉네임에 매핑할 수 있도록 전달)
  const [roster, setRoster] = useState([]);
  const [rosterMembers, setRosterMembers] = useState([]); // [{n: 닉네임, r: 이름}] — 지목 이름 맞추기용 (기록 없음)
  const [classIndexReady, setClassIndexReady] = useState(true); // 교사 대시보드가 이름 연결표를 만들었는지

  // 스크롤 자동 내리기
  const scrollToBottom = () => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTo({
        top: chatContainerRef.current.scrollHeight,
        behavior: 'smooth'
      });
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  useEffect(() => {
    // 해당 학급 선생님의 커스텀 프롬프트 불러오기
    const fetchChatbotSettings = async () => {
      if (!studentClassCode) return;
      // 새로고침/직접 진입 시에도 익명 로그인 + 학급 세션 보장 (보안 규칙 통과용)
      try { await ensureStudentSession(studentClassCode); } catch (e) { console.error('Student session error', e); }
      try {
        let teacherData = null;

        // 1) 새 구조: classes/{학급코드} → 담당 교사 문서에서 설정 로드 (다중 학급 지원)
        const classSnap = await getDoc(doc(db, 'classes', studentClassCode));
        if (classSnap.exists() && classSnap.data().mission) setClassMission(classSnap.data().mission);
        if (classSnap.exists()) setClassIndexReady(Number(classSnap.data().indexVersion || 0) >= INDEX_VERSION);
        if (classSnap.exists()) setPinRequired(classSnap.data().pinRequired === true);
        if (classSnap.exists() && classSnap.data().teacherUid) {
          const tSnap = await getDoc(doc(db, 'teachers', classSnap.data().teacherUid));
          if (tSnap.exists()) teacherData = tSnap.data();
        }

        // 2) 하위 호환: 기존 teachers 컬렉션에서 classCode로 검색
        if (!teacherData) {
          const q = query(collection(db, 'teachers'), where('classCode', '==', studentClassCode));
          const querySnapshot = await getDocs(q);
          if (!querySnapshot.empty) teacherData = querySnapshot.docs[0].data();
        }

        if (teacherData) {
          if (teacherData.ptiser) {
            setPtiser(teacherData.ptiser);
          } else if (teacherData.customPrompt) {
            setPtiser({ information: teacherData.customPrompt }); // 구버전 호환
          }
          if (teacherData.selLevel) {
            setSelLevel(teacherData.selLevel);
          }
          if (teacherData.gradeYear) setGradeYear(teacherData.gradeYear);
          if (teacherData.chatConfig) setChatConfig(teacherData.chatConfig);
        }
      } catch (error) {
        console.error("Failed to fetch chatbot settings", error);
      }

      // 학급 명단 로드 — 학생은 급우 문서를 읽을 수 없고, 명단(닉네임·이름)만 읽는다
      await loadRoster();
    };
    fetchChatbotSettings();
  }, [studentClassCode]);

  const loadRoster = async () => {
    try {
      const snap = await getDoc(doc(db, 'rosters', studentClassCode));
      const members = snap.exists() && Array.isArray(snap.data().members) ? snap.data().members : [];
      setRosterMembers(members);
      setRoster([...new Set(members.map(m => m && m.n).filter(Boolean))].slice(0, 60));
      return members;
    } catch (error) {
      console.error('Failed to fetch class roster', error);
      return [];
    }
  };

  // 실명 입력 시 기존 데이터 확인해서 닉네임 자동 완성
  const checkExistingStudent = async () => {
    if (!realName.trim() || !studentClassCode) return;
    if (!isValidRealName(realName)) return;
    if (pinRequired && normalizePin(pin).length !== 4) return; // PIN 학급: 이름+PIN이 맞을 때만 미리 채움
    try {
      // 이름 연결표의 내 칸 하나만 확인 (급우 문서는 읽지 않는다)
      const ks = await getDoc(doc(db, 'studentKeys', keyId(studentClassCode, realName, pinRequired ? normalizePin(pin) : '')));
      if (ks.exists()) {
        const k = ks.data();
        if (k.nickname) setNickname(k.nickname);
        if (k.avatar) setAvatar(k.avatar);
        if (k.gender) setGender(k.gender);
      }
    } catch (error) {
      console.error("Failed to check existing student", error);
    }
  };

  /** 이번 주 미션 "했어요" — 학생 문서에 주차 키로 기록 (주 1회) */
  const handleMissionDone = async () => {
    if (!studentDocId || missionDone) return;
    const entry = { weekKey: thisWeek, missionId: mission.id, doneAt: new Date().toISOString() };
    setMissionsDone(prev => [...prev, entry]);
    if (!consentDenied) { try { await updateDoc(doc(db, 'students', studentDocId), { missions: arrayUnion(entry) }); } catch (e) { console.error('mission save error', e); } }
    setGrowthToast('🎉 미션 완료! 선생님도 볼 수 있어.');
    setTimeout(() => setGrowthToast(''), 3500);
  };

  // Firestore 데이터 가져오기 또는 생성 (계정 연동)
  const handleSetupComplete = async () => {
    if (!realName.trim() || !nickname.trim()) {
      setSetupError("실명과 닉네임을 모두 입력해주세요!");
      return;
    }
    if (gender !== '남' && gender !== '여') {
      setSetupError("성별(남/여)을 선택해주세요!");
      return;
    }
    const nickErr = validateNickname(nickname);
    if (nickErr) { setSetupError(nickErr); return; }
    if (!isValidRealName(realName)) { setSetupError('이름은 30자 이내로, 빗금(/) 없이 적어 주세요.'); return; }
    const lockUntil = (() => { try { return Number(localStorage.getItem('sensel-pin-lock') || 0); } catch { return 0; } })();
    if (pinRequired && Date.now() < lockUntil) {
      setSetupError(`여러 번 틀려서 잠깐 쉬어요. ${Math.ceil((lockUntil - Date.now()) / 1000)}초 뒤에 다시 해 줘.`);
      return;
    }
    if (!classIndexReady) {
      setSetupError('선생님이 센셀 선생님 화면을 한 번 열어 주셔야 들어올 수 있어요. (새 보안 업데이트 준비 중)');
      return;
    }
    
    setIsLoading(true);
    setSetupError('');
    
    try {
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error("응답 시간 초과. 데이터베이스 규칙을 확인해주세요.")), 5000)
      );

      // 1. 이름 연결표에서 내 칸 확인 (같은 학급 내에서만, 급우 문서는 읽지 않는다)
      const session = await ensureStudentSession(studentClassCode);
      const sessionRef = doc(db, 'studentSessions', session.uid);
      const usePin = pinRequired ? normalizePin(pin) : '';
      const keyRef = doc(db, 'studentKeys', keyId(studentClassCode, realName, usePin));

      // 1-1. 이 기기로 같은 이름으로 들어온 적이 있으면 (세션에 연결이 남아 있으면) PIN 없이 이어 간다
      let userDoc = null;
      try {
        const ss = await getDoc(sessionRef);
        const sd = ss.exists() ? ss.data() : {};
        const nk = nameKey(realName);
        if (sd.classCode === studentClassCode && sd.studentId && (sd.nameKey === nk || String(sd.nameKey || '').startsWith(`${nk}__`))) {
          const d = await getDoc(doc(db, 'students', sd.studentId));
          if (d.exists()) userDoc = d;
        }
      } catch { userDoc = null; }

      // 1-2. 아니면 연결표에서 내 칸 확인 (PIN 학급은 이름+PIN)
      let keySnap = null;
      if (!userDoc) {
        if (pinRequired && usePin.length !== 4) { setSetupError('선생님께 받은 4자리 PIN을 넣어 줘.'); setIsLoading(false); return; }
        keySnap = await Promise.race([getDoc(keyRef), timeoutPromise]);
        if (keySnap.exists()) {
          // 세션을 이 학생 문서에 연결해야 규칙상 읽을 수 있다
          const sid = keySnap.data().studentId;
          await setDoc(sessionRef, { classCode: studentClassCode, studentId: sid, nameKey: keySuffix(realName, usePin), updatedAt: serverTimestamp() }, { merge: true });
          userDoc = await getDoc(doc(db, 'students', sid));
          if (!userDoc.exists()) throw new Error('기록을 찾을 수 없어요. 선생님께 말씀해 주세요.');
        } else if (pinRequired) {
          // PIN 학급: 스스로 새로 등록할 수 없다. 틀린 횟수 제한 (5번 → 1분)
          let fails = 0;
          try { fails = Number(sessionStorage.getItem('sensel-pin-fails') || 0) + 1; sessionStorage.setItem('sensel-pin-fails', String(fails)); } catch { /* 무시 */ }
          if (fails >= 5) { try { localStorage.setItem('sensel-pin-lock', String(Date.now() + 60000)); sessionStorage.setItem('sensel-pin-fails', '0'); } catch { /* 무시 */ } }
          setSetupError('이름이나 PIN이 맞지 않아. 다시 확인하고, 모르겠으면 선생님께 물어봐 줘.');
          setIsLoading(false);
          return;
        }
      }
      try { sessionStorage.removeItem('sensel-pin-fails'); } catch { /* 무시 */ }

      if (userDoc) {
        // 기존 유저 (복원)
        const userData = userDoc.data();
        setStudentDocId(userDoc.id);
        
        // 과거 대화 내역 불러오기
        const pastMessages = userData.messages || [];
        // 학생 맞춤 대화용 이력 (지목한 친구·갈등·외로움·누적 대화 일수)
        const days = new Set([
          ...(userData.sessionDates || []),
          ...pastMessages.filter(m => m.sender === 'user' && m.timestamp).map(m => String(m.timestamp).slice(0, 10)),
        ]);
        setStudentMeta({
          nominations: userData.nominations || [],
          conflictsCount: (userData.conflicts || []).length,
          lonelyCount: (userData.lonelySignals || []).length,
          sessionsCount: days.size + 1,
        });
        setSkillLog(Array.isArray(userData.skillLog) ? userData.skillLog : []);
        setConsentDenied(userData.consent?.status === 'denied');
        setFreeTalk(userData.freeTalk === true);
        setMissionsDone(Array.isArray(userData.missions) ? userData.missions : []);
        if (userData.dailyTurns && userData.dailyTurns.date === new Date().toISOString().slice(0, 10)) setTurnsToday(Number(userData.dailyTurns.count) || 0);
        if ((userData.alerts || []).some(a => a && a.timestamp && String(a.timestamp).slice(0, 10) === new Date().toISOString().slice(0, 10))) setAlertedToday(true);
        
        // 상태 업데이트 (닉네임, 기분 갱신, 아바타 갱신)
        await updateDoc(doc(db, 'students', userDoc.id), {
          nickname: nickname,
          mood: mood,
          avatar: avatar,
          gender: gender,
          lastActive: serverTimestamp(),
          sessionDates: arrayUnion(new Date().toISOString().slice(0, 10))
        });

        // 환영 메시지 추가
        const oq = pickOpening(days.size + 1, mood, userData.freeTalk === true);
        setOpeningQuestion(oq);
        const welcomeMsg = { 
          id: Date.now(), 
          sender: 'bot', 
          text: mood === '힘듦'
            ? `다시 만나서 반가워, ${nickname}. 오늘은 마음이 힘든 날이구나. 무슨 일이 있었는지 편하게 말해 줄래?`
            : oq
              ? `다시 만나서 반가워, ${nickname}! 오늘 기분은 '${mood}'이구나. 먼저 하나만 물어볼게 — ${oq}`
              : `다시 만나서 반가워, ${nickname}! 오늘 기분은 '${mood}'이구나. 지난번 이후로 어떻게 지냈어?`
        };
        
        setMessages([...pastMessages, welcomeMsg]);
        
      } else {
        // 신규 유저 (생성): 학생 문서 + 이름 연결표 칸 + 세션 연결을 한 번에 (이미 같은 이름이 있으면 전부 실패)
        const newDocRef = doc(collection(db, 'students'));
        const batch = writeBatch(db);
        batch.set(newDocRef, {
          realName: realName,
          nickname: nickname,
          mood: mood,
          avatar: avatar,
          gender: gender,
          classCode: studentClassCode,
          createdAt: serverTimestamp(),
          lastActive: serverTimestamp(),
          messages: [],
          nominations: [], // 동료 추인(긍정 지목) 데이터 배열
          conflicts: [], // 갈등 신호 (학생이 자발적으로 언급한 경우만)
          lonelySignals: [], // 외로움 신호 발생 시각 목록
          sessionDates: [new Date().toISOString().slice(0, 10)] // 대화한 날짜 (원문 미보관 시에도 누적 대화 일수 계산용)
        });
        batch.set(keyRef, { classCode: studentClassCode, studentId: newDocRef.id, nickname, avatar, gender });
        batch.set(sessionRef, { classCode: studentClassCode, studentId: newDocRef.id, nameKey: keySuffix(realName, ''), updatedAt: serverTimestamp() }, { merge: true });
        await batch.commit();
        
        setStudentDocId(newDocRef.id);
        const oq0 = pickOpening(1, mood, false);
        setOpeningQuestion(oq0);
        setMessages([{ 
          id: Date.now(), 
          sender: 'bot', 
          text: mood === '힘듦'
            ? `안녕, ${nickname}. 나는 네 이야기를 들어주는 나무야. 오늘은 마음이 힘든 날이구나. 무슨 일이 있었는지 편하게 말해 줄래?`
            : `안녕, ${nickname}! 나는 네 이야기를 들어주는 나무야. 오늘 기분이 '${mood}'이구나. 먼저 하나만 물어볼게 — ${oq0}` 
        }]);
      }

      // 명단에 내 닉네임 추가 (챗봇이 친구들의 말에서 나를 알아보도록; 교사 화면이 열리면 정리됨)
      const me = { n: nickname, r: realName.trim() };
      if (!rosterMembers.some(m => m && m.n === me.n && m.r === me.r)) {
        try {
          await setDoc(doc(db, 'rosters', studentClassCode), { classCode: studentClassCode, members: arrayUnion(me), updatedAt: serverTimestamp() }, { merge: true });
        } catch (e) { console.warn('roster add skipped', e); }
      }

      // 화면 전환
      setStep('dashboard');

    } catch (e) {
      console.error("Setup Error: ", e);
      setSetupError(`연결 에러: ${e.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = async (presetText) => {
    const raw = typeof presetText === 'string' ? presetText : input;
    if (raw.trim() === '' || isTyping || limitReached) return;
    
    // 비속어 및 선정적 단어 광범위 필터링
    const badWords = [
      '시발', '씨발', '병신', '개새끼', '존나', '미친', '좆', '새끼', '뒤져', '욕나오네',
      '꺼져', '퍼큐', '뻐뀨', '뻐큐', '퍽큐', '엿먹어', '씨댕', '지랄', '염병', '호로', 
      '썅', '창녀', '걸레', '니애미', '니기미', '느금마', '애미', '애비', '아가리', '닥쳐', 
      '또라이', '씨팔', '개소리', '개빡', '좃', '좇', 'ㅈㄹ', 'ㅅㅂ', 'ㅄ', 'ㄱㅅㄲ', 'ㅈㄴ', 'ㅁㅊ', 'ㄲㅈ', 'ㅗ',
      '섹스', '야동', '자위', '보지', '자지', '성관계', '야설', '야짤'
    ];
    const hasBadWord = badWords.some(word => raw.includes(word));
    
    if (hasBadWord) {
      setIsBanned(true);
      setInput('');
      return;
    }

    const userMsg = raw.trim();
    const newMessages = [...messages, { id: Date.now(), sender: 'user', text: userMsg }];
    setMessages(newMessages);
    setInput('');
    setIsTyping(true);

    // Firebase 유저 메시지 저장 — 원문 보관이 켜진 학급만 저장 (기본은 신호만 저장)
    if (studentDocId) {
      const upd = { lastActive: serverTimestamp(), dailyTurns: { date: todayKey, count: turnsToday + 1 } };
      if (storeTranscripts) upd.messages = arrayUnion({ sender: 'user', text: userMsg, timestamp: new Date().toISOString() });
      await updateDoc(doc(db, 'students', studentDocId), upd);
    }
    setTurnsToday(t => t + 1);

    try {
      // Gemini API 요구사항: 첫 메시지는 반드시 'user'여야 하며, 'user'와 'model'이 번갈아가며 나타나야 함.
      const formattedHistory = [];
      let currentRole = null;
      let currentText = [];

      newMessages.forEach(m => {
        const role = m.sender === 'user' ? 'user' : 'model';
        if (role !== currentRole) {
          if (currentRole !== null) {
            formattedHistory.push({ role: currentRole, parts: [{ text: currentText.join('\n') }] });
          }
          currentRole = role;
          currentText = [m.text];
        } else {
          currentText.push(m.text);
        }
      });
      if (currentRole !== null) {
        formattedHistory.push({ role: currentRole, parts: [{ text: currentText.join('\n') }] });
      }

      if (formattedHistory.length > 0 && formattedHistory[0].role === 'model') {
        formattedHistory.unshift({ role: 'user', parts: [{ text: '안녕! 챗봇 시작할게.' }] });
      }

      const history = formattedHistory;

      // 오늘 세션의 학생 메시지 수(현재 포함) — 서버가 대화 단계를 정하는 데 사용
      const today = new Date().toISOString().slice(0, 10);
      const turnCount = newMessages.filter(m => m.sender === 'user' && (!m.timestamp || String(m.timestamp).slice(0, 10) === today)).length;
      const studentContext = {
        nickname,
        mood,
        turnCount,
        sessionsCount: studentMeta.sessionsCount,
        nominations: studentMeta.nominations,
        conflictsCount: studentMeta.conflictsCount,
        lonelyCount: studentMeta.lonelyCount,
        turnLimit: dailyLimit,
        turnCount: dailyLimit > 0 ? turnsToday + 1 : turnCount, // 상한이 있으면 '오늘 누적' 기준
        openingQuestion,
        repeatedPeers: Object.entries(complaintCounts).filter(([, n]) => n >= 2).map(([nick]) => nick),
        freeTalk,
      };
      const response = await apiPost('/api/gemini-counseling', { contents: history, ptiser, selLevel, gradeYear, roster, chatConfig, studentContext });

      if (!response.ok) throw new Error('API Error');

      const data = await response.json();
      const rawBotText = (typeof data?.text === 'string' && data.text.trim()) || (data?.candidates?.[0]?.content?.parts || []).filter(p => typeof p?.text === 'string' && !p.thought).map(p => p.text).join('').trim() || '앗, 뭐라고 말해야 할지 모르겠어.';
      
      // [NOMINATION] / [CONFLICT] / [LONELY] / [ALERT] 태그 파싱
      // - NOMINATION: 긍정적 지목 (추인법)
      // - CONFLICT: 학생이 자발적으로 언급한 갈등 신호
      // - LONELY: 외로움/고립감 신호
      // - ALERT: 위기 신호 (학교폭력·자해 암시 등) → 교사 대시보드 긴급 알림
      const nominationMatch = rawBotText.match(/\[NOMINATION:\s*(.*?)\]/);
      const conflictMatches = [...rawBotText.matchAll(/\[CONFLICT:\s*(.*?)\]/g)];
      const isLonelySignal = /\[LONELY\]/.test(rawBotText);
      const alertMatch = rawBotText.match(/\[ALERT:?\s*(.*?)\]/);
      const skillMatch = rawBotText.match(/\[SKILL:\s*(.*?)\]/);
      const practicedSkill = skillMatch && validSkills.includes(skillMatch[1].trim()) ? skillMatch[1].trim() : null;
      const cleanBotText = rawBotText
        .replace(/\[SKILL:\s*.*?\]/g, '')
        .replace(/\[NOMINATION:\s*.*?\]/g, '')
        .replace(/\[CONFLICT:\s*.*?\]/g, '')
        .replace(/\[LONELY\]/g, '')
        .replace(/\[ALERT:?\s*.*?\]/g, '')
        .trim();

      let nominatedNickname = null;
      let conflictNicknames = [];

      if (nominationMatch || conflictMatches.length > 0) {
        // 학급 명단(닉네임·이름만)으로 퍼지 매칭 — 급우 기록은 읽지 않는다
        const members = (await loadRoster()) || rosterMembers;
        const allStudents = members.filter(Boolean).map(m => ({ nickname: m.n, realName: m.r }));

        // 한글 음절 → 초성 변환 ("정민" → "ㅈㅁ")
        const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
        const toChosung = (str) => [...String(str)].map(ch => {
          const code = ch.charCodeAt(0) - 0xac00;
          return (code >= 0 && code < 11172) ? CHO[Math.floor(code / 588)] : ch;
        }).join('');

        // 고도화 퍼지 매칭: 완전 일치 → 조사 제거·부분 일치 → 초성 일치 ("ㅈㅁ이" → 정민)
        const fuzzyMatch = (rawName) => {
          if (!rawName) return null;
          let matched = allStudents.find(s => s.nickname === rawName || s.realName === rawName);
          if (!matched) {
            const searchName = rawName.replace(/[은는이가랑하고의]$/g, '').trim();
            matched = allStudents.find(s =>
              (s.nickname && s.nickname.includes(searchName)) ||
              (s.realName && s.realName.includes(searchName)) ||
              (s.nickname && searchName.includes(s.nickname)) ||
              (s.realName && searchName.includes(s.realName))
            );
          }
          if (!matched) {
            // 초성 매칭: "ㅈㅁ이", "ㅈㅁ" 처럼 초성으로 부른 경우 학급 명단과 교차 검증
            const chosungQuery = rawName.replace(/[^ㄱ-ㅎ]/g, '');
            if (chosungQuery.length >= 2) {
              matched = allStudents.find(s =>
                toChosung(s.realName || '').includes(chosungQuery) ||
                toChosung(s.nickname || '').includes(chosungQuery)
              );
            }
          }
          return matched ? matched.nickname : rawName; // 매칭 실패 시 원본 그대로 저장
        };

        if (nominationMatch) {
          nominatedNickname = fuzzyMatch(nominationMatch[1].trim());
        }
        conflictNicknames = [...new Set(
          conflictMatches.map(m => fuzzyMatch(m[1].trim())).filter(Boolean)
        )];
      }

      setMessages(prev => [...prev, { id: Date.now(), sender: 'bot', text: cleanBotText }]);

      // Firebase 봇 메시지 및 관계 데이터 저장
      if (studentDocId) {
        const updates = {};
        if (storeTranscripts) {
          updates.messages = arrayUnion({ sender: 'bot', text: cleanBotText, timestamp: new Date().toISOString() });
        }
        if (nominatedNickname) {
          updates.nominations = arrayUnion(nominatedNickname);
          updates.nominationLog = arrayUnion({ target: nominatedNickname, timestamp: new Date().toISOString() }); // 날짜별 '오늘 새 지목' 표시용
        }
        if (conflictNicknames.length > 0 && chatConfig?.collectConflicts !== false) {
          // 갈등 언급은 '학생의 주관적 보고'로 기록. 같은 친구 반복 언급은 conflicts(상대 목록)에는 한 번만,
          // conflictMentions(횟수 로그)에는 매번 남겨 교사가 '반복 호소' 패턴을 볼 수 있게 한다.
          const fresh = conflictNicknames.filter(n => (complaintCounts[n] || 0) < 2);
          if (fresh.length > 0) updates.conflicts = arrayUnion(...fresh);
          updates.conflictMentions = arrayUnion(...conflictNicknames.map(n => ({ target: n, timestamp: new Date().toISOString() })));
        }
        if (isLonelySignal) {
          updates.lonelySignals = arrayUnion(new Date().toISOString()); // 외로움 신호 저장
        }
        if (practicedSkill && !freeTalk && !skillLog.some(e => e && e.skill === practicedSkill && e.date === dayKey())) {
          // 성장 기록: 같은 기술은 하루 1회만 기록 (배지 부풀리기 방지)
          const entry = { skill: practicedSkill, area: areaOfSkill(gradeLabelForSkills, practicedSkill), date: dayKey() };
          updates.skillLog = arrayUnion(entry);
          setSkillLog(prev => [...prev, entry]);
          setGrowthToast(`🌱 「${practicedSkill}」 연습 기록!`);
          setTimeout(() => setGrowthToast(''), 3500);
        }
        if (alertMatch && !alertedToday) { // 하루 1건: 같은 날 반복 알림은 첫 알림의 '대화 전후'와 반복 호소 로그로 확인
          // 위기 신호(긴급 알림) 저장 → 교사 대시보드에 실시간 Red Alert 표시
          // 원문 보관이 꺼져 있어도 위기 신호 전후 대화(학생 발화 최근 3개 + 챗봇 응답)는 아동 보호 목적으로 남긴다
          const recentUser = newMessages.filter(m => m.sender === 'user').slice(-3).map(m => m.text);
          updates.alerts = arrayUnion({
            reason: (alertMatch[1] || '위기 신호 감지').trim(),
            timestamp: new Date().toISOString(),
            excerpt: [...recentUser.map(t => `학생: ${t}`), `챗봇: ${cleanBotText}`].join('\n').slice(0, 1200)
          });
        }
        if (consentDenied || freeTalk) { // 미동의 또는 자유 대화 모드: 아동 보호 목적의 위기 알림만 남긴다
          Object.keys(updates).forEach(k => { if (k !== 'alerts') delete updates[k]; });
        }
        if (Object.keys(updates).length > 0) await updateDoc(doc(db, 'students', studentDocId), updates);
      }
      if (conflictNicknames.length > 0) setComplaintCounts(prev => { const n = { ...prev }; conflictNicknames.forEach(k => { n[k] = (n[k] || 0) + 1; }); return n; });
      if (alertMatch) setAlertedToday(true);
      // 다음 턴 맥락 갱신
      setStudentMeta(prev => ({
        ...prev,
        nominations: nominatedNickname && !prev.nominations.includes(nominatedNickname) ? [...prev.nominations, nominatedNickname] : prev.nominations,
        conflictsCount: prev.conflictsCount + conflictNicknames.length,
        lonelyCount: prev.lonelyCount + (isLonelySignal ? 1 : 0),
      }));
    } catch (error) {
      console.error(error);
      setMessages(prev => [...prev, { id: Date.now(), sender: 'bot', text: '앗, 내가 잠깐 생각 정리 중이야. 🍃' }]);
    } finally {
      setIsTyping(false);
    }
  };

  // 아바타 변경 함수
  const handleChangeAvatar = async (newAvatar) => {
    setAvatar(newAvatar);
    if (studentDocId) {
      await updateDoc(doc(db, 'students', studentDocId), {
        avatar: newAvatar
      });
    }
    setIsEditingProfile(false);
  };

  // 1. 튜토리얼 화면
  if (step === 'tutorial') {
    return <StudentTutorial onComplete={() => setStep('setup')} />;
  }

  // 2. 초기 설정 팝업 (모달)
  if (step === 'setup') {
    return (
      <div className="sheet-back">
        <div className="sheet">
          <h2 className="sheet-title">내 캐릭터 만들기</h2>
          <p className="sheet-sub">진짜 이름과, 여기서 쓸 닉네임을 적어 줘.</p>

          <div className="sheet-cols"><div>
          <div className="me-stage" aria-hidden="true">
            <span key={avatar} className="me-avatar">{avatar}</span>
            <span className="me-name">{nickname || '닉네임'}</span>
            <span className={`me-mood m-${mood === '건강' ? 'good' : mood === '힘듦' ? 'low' : 'mid'}`} />
          </div>
          <div style={{ marginBottom: '16px', textAlign: 'left' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold', color: 'var(--text-main)' }}>내 이름 (실명)</label>
            <input 
              type="text" 
              value={realName} 
              onChange={e => setRealName(e.target.value)}
              onBlur={checkExistingStudent}
              placeholder="예: 홍길동"
              style={{ width: '100%', padding: '12px', borderRadius: '12px', border: '1px solid #d3dae5', fontSize: '1rem', outline: 'none' }}
            />
          </div>
          {pinRequired && (
            <div style={{ marginBottom: '16px', textAlign: 'left' }}>
              <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold', color: 'var(--text-main)' }}>내 PIN (숫자 4자리)</label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                value={pin}
                onChange={e => setPin(normalizePin(e.target.value))}
                onBlur={checkExistingStudent}
                placeholder="선생님께 받은 카드의 숫자"
                style={{ width: '100%', padding: '12px', borderRadius: '12px', border: '1px solid #d3dae5', fontSize: '1.2rem', letterSpacing: '6px', outline: 'none' }}
              />
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '6px' }}>이 크롬북으로 들어온 적이 있으면 비워 둬도 돼. PIN은 친구에게 알려 주지 마.</div>
            </div>
          )}

          <div style={{ marginBottom: '20px', textAlign: 'left' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold', color: 'var(--text-main)' }}>사용할 닉네임</label>
            <input 
              type="text" 
              value={nickname} 
              onChange={e => { setNickname(sanitizeNicknameInput(e.target.value)); setSetupError(''); }}
              placeholder="예: 고민많은 타이거"
              maxLength={NICK_MAX}
              style={{ width: '100%', padding: '12px', borderRadius: '12px', border: '1px solid #d3dae5', fontSize: '1rem', outline: 'none' }}
            />
            <p style={{ margin: '8px 0 0 0', fontSize: '0.8rem', color: '#94a0b3' }}>{NICK_MAX}글자까지, 한글·영어·숫자만. 욕이나 놀리는 말, 선생님 흉내는 안 돼. ({[...nickname].length}/{NICK_MAX})</p>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: '#94a0b3' }}>전에 쓰던 이름을 적으면 그때 이야기가 그대로 이어져.</p>
          </div>

          <div style={{ marginBottom: '20px', textAlign: 'left' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold', color: 'var(--text-main)' }}>나는</label>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={() => setGender('남')}
                style={{
                  flex: 1, padding: '12px', borderRadius: '12px', cursor: 'pointer', fontWeight: 'bold', fontSize: '1rem',
                  border: gender === '남' ? '2px solid #2b6cb0' : '1px solid #e6eaf1',
                  background: gender === '남' ? '#f0f5fd' : 'white', color: '#2b6cb0'
                }}
              >
                남자
              </button>
              <button
                onClick={() => setGender('여')}
                style={{
                  flex: 1, padding: '12px', borderRadius: '12px', cursor: 'pointer', fontWeight: 'bold', fontSize: '1rem',
                  border: gender === '여' ? '2px solid #b83280' : '1px solid #e6eaf1',
                  background: gender === '여' ? '#fdf2f6' : 'white', color: '#b83280'
                }}
              >
                여자
              </button>
            </div>
          </div>

          </div><div>
          <div style={{ marginBottom: '20px', textAlign: 'left' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold', color: 'var(--text-main)' }}>나의 캐릭터</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '8px', maxHeight: '236px', overflowY: 'auto', padding: '4px' }} className="me-grid">
              {AVATAR_LIST.map(emoji => (
                <button 
                  key={emoji}
                  className={`me-pick${avatar === emoji ? ' on' : ''}`}
                  onClick={() => setAvatar(emoji)}
                  style={{ 
                    padding: '8px 0', fontSize: '1.5rem', background: avatar === emoji ? '#f0f3f8' : 'white', 
                    border: avatar === emoji ? '2px solid var(--primary-color)' : '1px solid #e6eaf1',
                    borderRadius: '8px', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', justifyContent: 'center', alignItems: 'center'
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: '4px', textAlign: 'left' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold', color: 'var(--text-main)' }}>오늘 기분은 어때?</label>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => setMood('건강')} style={{ flex: 1, padding: '12px', borderRadius: '12px', border: mood === '건강' ? '2px solid #3fae6a' : '1px solid #e6eaf1', background: mood === '건강' ? '#f1f8f4' : 'white', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                <Smile color="#3fae6a" /> <span>좋음</span>
              </button>
              <button onClick={() => setMood('보통')} style={{ flex: 1, padding: '12px', borderRadius: '12px', border: mood === '보통' ? '2px solid #e0b02a' : '1px solid #e6eaf1', background: mood === '보통' ? '#fbf7ea' : 'white', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                <Meh color="#e0b02a" /> <span>보통</span>
              </button>
              <button onClick={() => setMood('힘듦')} style={{ flex: 1, padding: '12px', borderRadius: '12px', border: mood === '힘듦' ? '2px solid #d92d20' : '1px solid #e6eaf1', background: mood === '힘듦' ? '#fdf3f2' : 'white', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                <Frown color="#d92d20" /> <span>힘듦</span>
              </button>
            </div>
          </div>

          </div></div>

          {setupError && (
            <div style={{ color: '#d92d20', fontSize: '0.9rem', marginBottom: '16px', fontWeight: 'bold' }}>
              {setupError}
            </div>
          )}

          <button 
            onClick={handleSetupComplete} 
            disabled={isLoading}
            className="sheet-go"
          >
            {isLoading ? '연결 중…' : '시작하기'}
          </button>
        </div>
      </div>
    );
  }

  // 3. 메인 대화 화면
  const botName = chatConfig?.botName || '나무';
  const userTurns = messages.filter(m => m.sender === 'user').length;
  const lastIsBot = messages.length === 0 || messages[messages.length - 1].sender === 'bot';
  const quickReplies = !isTyping && lastIsBot && input.trim() === ''
    ? (userTurns === 0
      ? (openingQuestion ? ['음… 생각해 볼게', '없는 것 같아', '좀 힘든 일이 있었어'] : ['오늘 재밌는 일이 있었어!', '그냥 그랬어', '좀 힘든 일이 있었어'])
      : userTurns < 6
        ? ['친구 얘기 하고 싶어', '비밀 얘기가 있어', '오늘은 여기까지 할래']
        : ['친구 얘기 더 할래', '다른 얘기 할래', '오늘은 여기까지 할래'])
    : [];

  return (
    <div className="app-container" style={{ background: 'linear-gradient(180deg, #eef4ff 0%, #f5f7fb 100%)' }}>
      <div className="topbar" style={{ background: 'rgba(255,255,255,0.92)', color: 'var(--text-main)', borderBottom: '1px solid var(--border)', backdropFilter: 'blur(8px)' }}>
        <div className="topbar-title" style={{ gap: '12px' }}>
          <button onClick={() => navigate('/')} title="처음으로" style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', padding: '4px' }}><ArrowLeft size={20} /></button>
          <div className="topbar-brand-mark" style={{ background: 'var(--primary-light)', color: 'var(--primary-color)' }}><Smile size={18} /></div>
          <span translate="no" className="notranslate" style={{ color: 'var(--text-strong)' }}>센셀</span>
        </div>
        <div className="topbar-actions">
          <button
            onClick={() => setIsEditingProfile(true)}
            title="내 캐릭터 바꾸기"
            style={{ background: 'white', border: '1px solid var(--border)', padding: '6px 12px 6px 8px', borderRadius: '999px', cursor: 'pointer', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px', boxShadow: 'var(--shadow-xs)' }}
          >
            <span style={{ fontSize: '1.25rem', lineHeight: 1 }}>{avatar}</span>
            <span style={{ maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nickname}</span>
          </button>
        </div>
      </div>

      {/* AI 활용 약속 — 첫 대화 전 1회 */}
      {!promiseDone && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(17,24,39,0.55)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1200 }}>
          <div style={{ background: 'white', padding: '26px', borderRadius: '18px', width: '92%', maxWidth: '460px', boxShadow: 'var(--shadow-lg)' }}>
            <div style={{ fontSize: '2.2rem', textAlign: 'center' }}>🤝</div>
            <h3 style={{ margin: '6px 0 4px', textAlign: 'center', fontSize: '1.25rem' }}>{botName}와 이야기하기 전 세 가지 약속</h3>
            <p style={{ margin: '0 0 14px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>서울시교육청 AI·에듀테크 가이드라인의 학생 약속이야.</p>
            <ol style={{ margin: 0, paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {studentPromises(selLevel).map(p => (
                <li key={p.n} style={{ lineHeight: 1.5 }}>
                  <b>{p.title}</b>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>{p.text.split('. ').slice(0, 2).join('. ')}{p.text.includes('. ') ? '.' : ''}</div>
                </li>
              ))}
            </ol>
            <div style={{ marginTop: '14px', background: '#f1f8f4', border: '1px solid #d7ebde', borderRadius: '12px', padding: '10px 12px', fontSize: '0.82rem', color: '#1f6b43', lineHeight: 1.55 }}>
              🌳 <b>우리 반 나무</b>는 미션 "했어요"와 네가 해 본 좋은 연습으로만 자라. 속상한 이야기, 힘든 이야기는 나무에도, 친구들에게도 나가지 않아. 그러니 편하게 말해도 돼.
            </div>
            <button className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: '14px' }} onClick={acceptPromise}>약속할게요</button>
          </div>
        </div>
      )}

      {/* 캐릭터 변경 모달 */}
      {isEditingProfile && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(17,24,39,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1100 }} onClick={() => setIsEditingProfile(false)}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'white', padding: '28px', borderRadius: '18px', width: '92%', maxWidth: '400px', textAlign: 'center', boxShadow: 'var(--shadow-lg)' }}>
            <h3 style={{ marginTop: 0, marginBottom: '14px' }}>내 캐릭터 바꾸기</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '8px', maxHeight: '300px', overflowY: 'auto', padding: '4px', marginBottom: '20px' }}>
              {AVATAR_LIST.map(emoji => (
                <button
                  key={emoji}
                  onClick={() => handleChangeAvatar(emoji)}
                  style={{ padding: '8px 0', fontSize: '1.5rem', background: avatar === emoji ? 'var(--primary-light)' : 'white', border: avatar === emoji ? '2px solid var(--primary-color)' : '1px solid var(--border)', borderRadius: '10px', cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center' }}
                >
                  {emoji}
                </button>
              ))}
            </div>
            <button className="btn btn-secondary" style={{ width: '100%' }} onClick={() => setIsEditingProfile(false)}>닫기</button>
          </div>
        </div>
      )}

      {/* 비속어 경고 모달 */}
      {isBanned && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(17,24,39,0.75)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 2000 }}>
          <div className="glass-card" style={{ background: 'white', padding: '36px', borderRadius: '18px', width: '92%', maxWidth: '400px', textAlign: 'center' }}>
            <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🌳</div>
            <h2 style={{ marginTop: 0, fontSize: '1.4rem' }}>잠깐, 그 말은 나무가 들으면 슬퍼</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '1rem', lineHeight: 1.6, margin: '10px 0 24px' }}>
              화가 나거나 답답할 땐 그 마음을 다른 말로 얘기해 줄래?<br />예: "너무 짜증나", "억울해"
            </p>
            <button className="btn btn-primary btn-lg" style={{ width: '100%' }} onClick={() => setIsBanned(false)}>다른 말로 얘기할게</button>
          </div>
        </div>
      )}

      <div className="main-layout" style={{ background: 'transparent', padding: '16px', display: 'flex', justifyContent: 'center', alignItems: 'center', overflow: 'auto' }}>
        <div className="chat-shell">
          <TreeScene
            state={isTyping ? 'think' : input.trim() ? 'listen' : 'idle'}
            growth={monthCounts.length}
            stars={messages.filter(m => m.sender === 'user').length}
            avatar={avatar}
            nickname={nickname}
            hopKey={messages.filter(m => m.sender === 'bot').length}
            sendKey={messages.filter(m => m.sender === 'user').length}
          />
          <div className="chat-col">
          <div className="chat-head">
            <div className="chat-bot-avatar">🌳</div>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{botName}</h2>
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.85rem' }}>네 이야기를 끝까지 들어줄게. 여기서 한 말은 선생님이 너를 돕는 데만 써.</p>
            </div>
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#2f9e5b', display: 'inline-block' }} /> 오늘 기분: {mood}
              <button onClick={() => setGrowthOpen(true)} title="나의 성장 기록" style={{ background: 'var(--primary-light)', border: '1px solid transparent', color: 'var(--primary-color)', borderRadius: '999px', padding: '4px 10px', cursor: 'pointer', fontWeight: 700, fontSize: '0.78rem' }}>
                🌱 성장 {monthCounts.length}
              </button>
            </div>
          </div>
          <GrowthPanel
            compact
            gradeLabel={gradeLabelForSkills}
            skillLog={skillLog}
            mission={mission}
            missionDone={missionDone}
            onMissionDone={handleMissionDone}
            open={growthOpen}
            onClose={() => setGrowthOpen(false)}
            toast={growthToast}
          />

          <div ref={chatContainerRef} className="chat-log">
            {messages.map((msg, idx) => (
              <div key={msg.id || idx} className={`chat-row ${msg.sender === 'user' ? 'user' : 'bot'}`}>
                {msg.sender === 'bot' ? <div className="chat-mini-avatar">🌳</div> : <div className="chat-mini-avatar" style={{ background: 'var(--primary-light)' }}>{avatar}</div>}
                <div className="chat-bubble">{msg.text}</div>
              </div>
            ))}
            {isTyping && (
              <div className="chat-row bot">
                <div className="chat-mini-avatar">🌳</div>
                <div className="chat-bubble chat-typing" aria-label="나무가 생각하는 중"><span /><span /><span /></div>
              </div>
            )}
          </div>

          {limitReached && (
            <div style={{ padding: '10px 22px 12px', background: '#f5f7fb', fontSize: '0.88rem', color: 'var(--text-muted)', textAlign: 'center' }}>
              🌳 오늘 나무와 이야기할 수 있는 시간은 여기까지야. 내일 또 만나자! 급한 일이 있으면 선생님께 직접 이야기해 줘.
            </div>
          )}
          {quickReplies.length > 0 && !limitReached && (
            <div className="chat-quick">
              {quickReplies.map(q => <button key={q} onClick={() => handleSend(q)}>{q}</button>)}
            </div>
          )}

          <div className="chat-input-area">
            <input
              type="text"
              className="chat-input"
              value={input}
              autoFocus
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleSend(); }}
              placeholder={limitReached ? '오늘 대화는 여기까지! 내일 또 이야기하자' : `${botName}에게 편하게 얘기해 봐…`}
              disabled={limitReached}
              maxLength={500}
              aria-label="메시지 입력"
            />
            <button className="chat-send" onClick={() => handleSend()} disabled={isTyping || input.trim() === '' || limitReached} aria-label="보내기">
              <Send size={22} />
            </button>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudentDashboard;
