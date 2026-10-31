/**
 * 학생 문서 분리 구조 (2026-10-31)
 *
 * 문제: 예전 규칙은 같은 학급 학생 세션이 students 문서 전체(급우의 지목·갈등·위기 알림·AI 처방)를 읽을 수 있었다.
 *
 * 새 구조
 *  - students/{id}            학생 본인 기록(기분·지목·갈등·알림 등). 학생은 '자기 문서 하나'만 읽고 쓴다.
 *  - teacherNotes/{id}        교사만: AI 처방, 알림 확인·조치 기록. 학생 세션은 어떤 경로로도 못 읽는다.
 *  - studentKeys/{학급__이름}  이름 → 학생 문서 ID 연결표. 학생은 '자기 이름 한 칸'만 get 할 수 있다(목록 불가).
 *  - rosters/{학급}            챗봇 이름 맞추기용 명단(닉네임·이름만). 기록은 없다.
 *  - studentSessions/{uid}    익명 세션 ↔ 학급 ↔ 학생 문서 ID. 규칙은 이 연결로 '본인'을 판단한다.
 *
 * 학생 PIN (선택, classes.pinRequired)
 *  - 꺼져 있으면 연결표 칸 = {학급}__{이름} (예전과 같음)
 *  - 켜면 칸 = {학급}__{이름}__{PIN}. 학생은 칸 ID를 정확히 알아야 get 할 수 있고 목록은 못 보므로, 이름만 알아서는 들어갈 수 없다.
 *    PIN은 teacherNotes.pin(교사 전용)에만 저장된다. 켜진 학급은 학생이 스스로 새 문서를 만들 수 없다(규칙).
 *  - 이미 이 기기로 들어온 적 있는 학생은 세션에 연결이 남아 있어 PIN 없이 이어진다.
 *
 * 교사 대시보드가 열릴 때 syncClassIndex 가 연결표·명단을 맞추고, 학생 문서에 남은 옛 교사 전용 필드를 teacherNotes 로 옮긴다.
 */
import { db } from '../firebase';
import { collection, doc, getDocs, getDoc, query, where, writeBatch, deleteField, serverTimestamp } from 'firebase/firestore';

export const INDEX_VERSION = 1;

/** 교사만 보는 필드 — 학생 문서에 있으면 teacherNotes 로 옮긴다 */
export const TEACHER_NOTE_FIELDS = ['aiPrescription', 'aiPrescriptionData', 'aiPrescriptionAt', 'alertActions', 'alertsAckedAt'];

/** 보안 규칙의 realName.replace(' ', '') 와 같은 규칙 (공백만 제거) */
export const nameKey = (realName) => String(realName || '').replace(/ /g, '');
export const keySuffix = (realName, pin) => (pin ? `${nameKey(realName)}__${pin}` : nameKey(realName));
export const keyId = (classCode, realName, pin) => `${classCode}__${keySuffix(realName, pin)}`;
export const normalizePin = (v) => String(v || '').replace(/[^0-9]/g, '').slice(0, 4);
export const makePin = () => {
  const a = new Uint32Array(1);
  (globalThis.crypto || window.crypto).getRandomValues(a);
  return String(a[0] % 10000).padStart(4, '0');
};
export const isValidRealName = (realName) => {
  const k = nameKey(realName);
  return k.length > 0 && String(realName).trim().length <= 30 && !/[/\t\n\r]/.test(String(realName));
};

const toMillis = (v) => (v?.toMillis ? v.toMillis() : (v ? Date.parse(v) || 0 : 0));

/** 같은 이름이 둘이면 최근에 쓴 문서로 연결 */
const pickByName = (students) => {
  const map = new Map();
  students.forEach(s => {
    if (!s.realName || !isValidRealName(s.realName)) return;
    const k = nameKey(s.realName);
    const cur = map.get(k);
    const score = Math.max(toMillis(s.lastActive), toMillis(s.createdAt));
    if (!cur || score > cur.score) map.set(k, { s, score });
  });
  return map;
};

const rosterOf = (students) => {
  const seen = new Set();
  const out = [];
  students.forEach(s => {
    const n = (s.nickname || '').trim(); const r = (s.realName || '').trim();
    const k = `${n}|${r}`;
    if ((n || r) && !seen.has(k)) { seen.add(k); out.push({ n, r }); }
  });
  return out.sort((a, b) => (a.r || a.n).localeCompare(b.r || b.n, 'ko'));
};

/** 400개씩 나눠 커밋 */
const commitOps = async (ops) => {
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    ops.slice(i, i + 400).forEach(fn => fn(batch));
    await batch.commit();
  }
};

/**
 * 교사 전용: 연결표·명단 맞추기 + 옛 교사 필드 이전.
 * @param students  학생 문서 원본(teacherNotes 병합 전) [{id, ...data}]
 * @param notesById teacherNotes 현재 값 { [id]: data }
 * @returns { changed: number }
 */
export const syncClassIndex = async (classCode, students, notesById = {}, classData = {}) => {
  if (!classCode) return { changed: 0 };
  const ops = [];

  // 0) PIN 사용 학급: PIN 없는 학생에게 발급 (교사 전용 문서)
  const pinOn = classData.pinRequired === true;
  const pinOf = {};
  students.forEach(s => {
    let pin = notesById[s.id]?.pin || '';
    if (pinOn && !/^\d{4}$/.test(pin) && s.realName && isValidRealName(s.realName)) {
      pin = makePin();
      ops.push(b => b.set(doc(db, 'teacherNotes', s.id), { classCode, pin }, { merge: true }));
    }
    pinOf[s.id] = pin;
  });

  // 1) 이름 연결표 (PIN 켜짐: 학생마다 한 칸 / 꺼짐: 이름마다 한 칸, 같은 이름이면 최근 문서)
  const want = new Map();
  if (pinOn) {
    students.forEach(s => { if (s.realName && isValidRealName(s.realName)) want.set(keySuffix(s.realName, pinOf[s.id]), { s }); });
  } else {
    pickByName(students).forEach((v, k) => want.set(k, v));
  }
  const keySnap = await getDocs(query(collection(db, 'studentKeys'), where('classCode', '==', classCode)));
  const have = new Map(keySnap.docs.map(d => [d.id, d.data()]));
  want.forEach(({ s }, k) => {
    const id = `${classCode}__${k}`;
    const data = { classCode, studentId: s.id, nickname: s.nickname || '', avatar: s.avatar || '', gender: s.gender || '' };
    const cur = have.get(id);
    if (!cur || cur.studentId !== data.studentId || cur.nickname !== data.nickname || cur.avatar !== data.avatar || cur.gender !== data.gender) {
      ops.push(b => b.set(doc(db, 'studentKeys', id), data));
    }
    have.delete(id);
  });
  have.forEach((_, id) => ops.push(b => b.delete(doc(db, 'studentKeys', id))));

  // 2) 챗봇용 명단
  const members = rosterOf(students);
  const rSnap = await getDoc(doc(db, 'rosters', classCode));
  const curMembers = rSnap.exists() ? rSnap.data().members || [] : null;
  if (!curMembers || JSON.stringify(curMembers) !== JSON.stringify(members)) {
    ops.push(b => b.set(doc(db, 'rosters', classCode), { classCode, members, updatedAt: serverTimestamp() }));
  }

  // 3) 학생 문서에 남은 교사 전용 필드 → teacherNotes
  students.forEach(s => {
    const present = TEACHER_NOTE_FIELDS.filter(f => s[f] !== undefined);
    if (!present.length) return;
    const note = { ...(notesById[s.id] || {}) };
    const out = { classCode };
    present.forEach(f => {
      if (f === 'alertActions') {
        const merged = [...(note.alertActions || [])];
        (s.alertActions || []).forEach(a => { if (!merged.some(x => JSON.stringify(x) === JSON.stringify(a))) merged.push(a); });
        out.alertActions = merged;
      } else if (f === 'alertsAckedAt') {
        out.alertsAckedAt = [note.alertsAckedAt, s.alertsAckedAt].filter(Boolean).sort().pop() || s.alertsAckedAt;
      } else if (f.startsWith('aiPrescription')) {
        // 교사 쪽에 더 최근 처방이 있으면 그것을 유지
        const noteAt = note.aiPrescriptionAt || '';
        if (!noteAt || (s.aiPrescriptionAt || '') > noteAt) out[f] = s[f];
      }
    });
    const clear = Object.fromEntries(present.map(f => [f, deleteField()]));
    ops.push(b => { b.set(doc(db, 'teacherNotes', s.id), out, { merge: true }); b.update(doc(db, 'students', s.id), clear); });
  });

  // 4) 학생 입장 허용 표시 (연결표가 준비되기 전에는 학생이 들어오지 못하게 해서 중복 문서를 막는다)
  if (Number(classData.indexVersion || 0) < INDEX_VERSION) {
    ops.push(b => b.set(doc(db, 'classes', classCode), { indexVersion: INDEX_VERSION }, { merge: true }));
  }

  if (ops.length) await commitOps(ops);
  return { changed: ops.length };
};

/** 교사 전용: 학급의 분리 데이터 전부 삭제 (체험 학급 초기화 등) */
export const purgeClassIndex = async (classCode) => {
  for (const col of ['studentKeys', 'teacherNotes']) {
    try {
      const snap = await getDocs(query(collection(db, col), where('classCode', '==', classCode)));
      if (snap.size) await commitOps(snap.docs.map(d => b => b.delete(d.ref)));
    } catch { /* 권한 문제는 무시 */ }
  }
  try { await commitOps([b => b.delete(doc(db, 'rosters', classCode))]); } catch { /* 없음 */ }
};
