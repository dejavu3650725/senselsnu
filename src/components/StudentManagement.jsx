import React, { useState } from 'react';
import { Trash2, Users, UserPlus, ClipboardList, X, KeyRound, Printer, RefreshCw } from 'lucide-react';
import { db } from '../firebase';
import { doc, deleteDoc, updateDoc, setDoc, collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { makePin } from '../utils/classIndex';
import { validateNickname, NICK_MAX } from '../utils/nickname';

// 학생 등록 시 무작위로 부여할 기본 아바타 목록
const DEFAULT_AVATARS = [
  '🐻', '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐼', '🐨', '🐯',
  '🦁', '🐮', '🐷', '🐸', '🐵', '🐧', '🐦', '🦉', '🦄', '🐢',
  '🐬', '🐳', '🦋', '🌳', '🍀', '🌻', '🌷', '🍄'
];

const randomAvatar = () => DEFAULT_AVATARS[Math.floor(Math.random() * DEFAULT_AVATARS.length)];

/**
 * 학생 관리: 학생 명단 조회 / 개별 추가 / 일괄 추가 / 삭제
 * - 교사가 미리 실명을 등록해 두면, 학생이 같은 실명으로 입장할 때 해당 데이터가 그대로 연결됩니다.
 */
const StudentManagement = ({ studentsData, classCode, pinRequired = false, onTogglePin, className = '' }) => {
  const [pinBusy, setPinBusy] = useState(false);
  const [showPins, setShowPins] = useState(false);

  const togglePin = async () => {
    if (!onTogglePin) return;
    const next = !pinRequired;
    const msg = next
      ? '학생 PIN을 켭니다.\n\n• 학생마다 4자리 PIN이 자동으로 만들어집니다. [PIN 카드 인쇄]로 나눠 주세요.\n• 이미 자기 크롬북으로 들어온 적 있는 학생은 그 기기에서는 PIN 없이 그대로 이어집니다.\n• 다른 기기에서 들어오거나 처음 들어오는 학생은 이름 + PIN이 필요합니다.\n• 새 학생은 스스로 등록할 수 없고, 선생님이 명단에 추가해야 합니다.\n\n켤까요?'
      : '학생 PIN을 끕니다. 이름만으로 다시 들어올 수 있게 됩니다. 끌까요?';
    if (!window.confirm(msg)) return;
    setPinBusy(true);
    try { await onTogglePin(next); if (next) setShowPins(true); } catch (e) { console.error(e); alert('변경하지 못했어요. 잠시 후 다시 시도해 주세요.'); }
    finally { setPinBusy(false); }
  };

  const reissuePin = async (student) => {
    if (!window.confirm(`${student.realName}의 PIN을 새로 만듭니다. 예전 PIN은 바로 쓸 수 없게 됩니다.`)) return;
    try { await setDoc(doc(db, 'teacherNotes', student.id), { classCode, pin: makePin() }, { merge: true }); }
    catch (e) { console.error(e); alert('PIN을 바꾸지 못했어요.'); }
  };

  const printPinCards = () => {
    const esc = (t) => String(t || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const rows = [...studentsData].sort((a, b) => String(a.realName || '').localeCompare(String(b.realName || ''), 'ko'));
    const cards = rows.map(s => `<div class="c"><div class="n">${esc(s.realName)}</div><div class="p">${esc(s.pin || '····')}</div><div class="h">학급 코드 <b>${esc(classCode)}</b> · 이름과 PIN을 넣으면 나무와 이야기할 수 있어요. PIN은 친구에게 알려 주지 마세요.</div></div>`).join('');
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) { alert('팝업이 막혀 있어요. 팝업을 허용해 주세요.'); return; }
    w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(className || classCode)} PIN 카드</title><style>
      body{font-family:'Malgun Gothic',sans-serif;margin:16px}h1{font-size:16px;margin:0 0 10px}
      .g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
      .c{border:1.5px dashed #999;border-radius:10px;padding:12px;break-inside:avoid;text-align:center}
      .n{font-size:18px;font-weight:700}.p{font-size:32px;font-weight:800;letter-spacing:6px;margin:6px 0;font-family:Consolas,monospace}
      .h{font-size:10px;color:#555;line-height:1.4}@media print{h1{display:none}}
    </style></head><body><h1>${esc(className || classCode)} — 학생 PIN 카드 (점선대로 잘라 나눠 주세요)</h1><div class="g">${cards}</div>
    <script>setTimeout(function(){window.print()},300)<\/script></body></html>`);
    w.document.close();
  };

  // 개별 추가 폼 상태
  const [newName, setNewName] = useState('');
  const [newNickname, setNewNickname] = useState('');
  const [newGender, setNewGender] = useState('남'); // 마지막 선택 유지 → 남학생/여학생 명단을 연달아 빠르게 입력 가능
  const [isAdding, setIsAdding] = useState(false);

  // 일괄 추가 모달 상태
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [isBulkAdding, setIsBulkAdding] = useState(false);

  // 장난 닉네임 정리: 교사가 직접 바꾼다 (같은 규칙 적용). 지목 기록은 닉네임 문자열로 저장되므로 함께 치환.
  const handleRenameNick = async (student) => {
    const next = window.prompt(`${student.realName}의 닉네임을 바꿉니다 (${NICK_MAX}자 이내, 욕설·놀림·선생님 흉내 금지)`, student.nickname || '');
    if (next === null) return;
    const nick = next.trim();
    const err = validateNickname(nick);
    if (err) { alert(err); return; }
    if (nick === student.nickname) return;
    if (studentsData.some(s => s.id !== student.id && s.nickname === nick)) { alert('이미 다른 학생이 쓰는 닉네임이에요.'); return; }
    try {
      await updateDoc(doc(db, 'students', student.id), { nickname: nick });
      const old = student.nickname;
      if (old) {
        // 다른 학생들의 지목·갈등 기록 속 옛 닉네임을 새 닉네임으로 치환
        await Promise.all(studentsData.filter(s => s.id !== student.id).map(async s => {
          const upd = {};
          if ((s.nominations || []).includes(old)) upd.nominations = s.nominations.map(n => (n === old ? nick : n));
          if ((s.conflicts || []).includes(old)) upd.conflicts = s.conflicts.map(n => (n === old ? nick : n));
          if ((s.nominationLog || []).some(x => x?.target === old)) upd.nominationLog = s.nominationLog.map(x => (x?.target === old ? { ...x, target: nick } : x));
          if ((s.conflictMentions || []).some(x => x?.target === old)) upd.conflictMentions = s.conflictMentions.map(x => (x?.target === old ? { ...x, target: nick } : x));
          if (Object.keys(upd).length) await updateDoc(doc(db, 'students', s.id), upd);
        }));
      }
    } catch (e) { console.error('nickname update error', e); alert('변경에 실패했어요. 잠시 후 다시 시도해 주세요.'); }
  };

  const createStudentDoc = async (realName, nickname, gender) => {
    await addDoc(collection(db, 'students'), {
      realName,
      nickname: nickname || realName,
      gender: gender === '남' || gender === '여' ? gender : '',
      mood: '보통',
      avatar: randomAvatar(),
      classCode,
      createdAt: serverTimestamp(),
      lastActive: serverTimestamp(),
      messages: [],
      nominations: [],
      addedBy: 'teacher' // 교사 사전 등록 표시
    });
  };

  // 개별 학생 추가
  const handleAdd = async () => {
    const name = newName.trim();
    if (!name) {
      alert('학생 실명을 입력해주세요.');
      return;
    }
    if (studentsData.some(s => s.realName === name)) {
      alert(`'${name}' 학생은 이미 명단에 있습니다.`);
      return;
    }
    setIsAdding(true);
    try {
      await createStudentDoc(name, newNickname.trim(), newGender);
      setNewName('');
      setNewNickname('');
      // newGender는 초기화하지 않음: 같은 성별 명단을 연속 입력할 때 빠름
    } catch (error) {
      console.error('Error adding student:', error);
      alert('학생 추가 중 오류가 발생했습니다.');
    } finally {
      setIsAdding(false);
    }
  };

  // 일괄 추가: 한 줄에 한 명씩, "실명" 또는 "실명,닉네임" 형식
  const handleBulkAdd = async () => {
    const lines = bulkText
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0);

    if (lines.length === 0) {
      alert('추가할 학생 명단을 입력해주세요.');
      return;
    }

    setIsBulkAdding(true);
    let added = 0;
    let skipped = 0;
    try {
      const existingNames = new Set(studentsData.map(s => s.realName));
      for (const line of lines) {
        // 형식: "실명" / "실명,성별" / "실명,닉네임" / "실명,닉네임,성별" (성별: 남/여, 순서 무관)
        const parts = line.split(',').map(part => part.trim()).filter(Boolean);
        const name = parts[0];
        let nickname = '';
        let gender = '';
        for (const part of parts.slice(1)) {
          if (part === '남' || part === '여' || part === '남자' || part === '여자') {
            gender = part.charAt(0);
          } else if (!nickname) {
            nickname = part;
          }
        }
        if (!name || existingNames.has(name)) {
          skipped++;
          continue;
        }
        await createStudentDoc(name, nickname, gender);
        existingNames.add(name);
        added++;
      }
      alert(`일괄 등록 완료! (추가: ${added}명${skipped > 0 ? `, 건너뜀(중복/빈 줄): ${skipped}명` : ''})`);
      setBulkText('');
      setIsBulkOpen(false);
    } catch (error) {
      console.error('Error bulk adding students:', error);
      alert(`일괄 등록 중 오류가 발생했습니다. (${added}명까지 추가됨)`);
    } finally {
      setIsBulkAdding(false);
    }
  };

  // 자유 대화 모드(학생 단위): 챗봇이 유일한 출구인 학생을 위해 관계 태그·기술 태그·하루 상한을 끄고 위기 알림만 남긴다
  const handleToggleFreeTalk = async (student) => {
    const next = !student.freeTalk;
    if (next && !window.confirm(`${student.realName} 학생을 '자유 대화 모드'로 바꿀까요?\n\n- 친구 지목·갈등·외로움·기술 태그를 기록하지 않습니다 (관계망·처방에 반영 안 됨)\n- 하루 대화 상한이 적용되지 않습니다\n- 위기 알림(5개 중대 범주)은 그대로 유지됩니다`)) return;
    try {
      await updateDoc(doc(db, 'students', student.id), { freeTalk: next, freeTalkChangedAt: new Date().toISOString() });
    } catch (error) {
      console.error('Error updating freeTalk:', error);
      alert('모드 변경 중 오류가 발생했습니다.');
    }
  };

  // 명단에서 성별 직접 변경 (기존에 성별 없이 등록된 학생도 여기서 지정 가능)
  const handleSetGender = async (studentId, gender) => {
    try {
      await updateDoc(doc(db, 'students', studentId), { gender });
    } catch (error) {
      console.error('Error updating gender:', error);
      alert('성별 변경 중 오류가 발생했습니다.');
    }
  };

  const handleDelete = async (studentId, studentName) => {
    if (window.confirm(`${studentName} 학생을 정말 삭제하시겠습니까? (관련 대화 내역도 모두 삭제됩니다)`)) {
      try {
        await deleteDoc(doc(db, 'students', studentId));
        await deleteDoc(doc(db, 'teacherNotes', studentId)).catch(() => {}); // 처방·조치 기록도 함께 (이름 연결표는 대시보드가 정리)
        alert('삭제되었습니다.');
      } catch (error) {
        console.error('Error deleting student:', error);
        alert('삭제 중 오류가 발생했습니다.');
      }
    }
  };

  const G = ({ g, active, onClick, size = 'md' }) => {
    const male = g === '남';
    const color = male ? '#2b6cb0' : '#b83280';
    return (
      <button onClick={onClick} className="sm-g" style={{ padding: size === 'sm' ? '3px 9px' : '8px 14px', fontSize: size === 'sm' ? '0.78rem' : '0.9rem', border: `1.5px solid ${active ? color : '#e2e8f0'}`, background: active ? (male ? '#ebf8ff' : '#fff5f7') : '#fff', color: active ? color : '#a0aec0' }}>
        {male ? '👦 남' : '👧 여'}
      </button>
    );
  };

  return (
    <div className="glass-card sm-page">
      <div className="sm-head">
        <div className="sm-title"><Users size={20} /> 학생 관리 <span className="sm-count">{studentsData.length}명</span></div>
        <div className="sm-actions">
          <button className="btn btn-secondary" onClick={() => setIsBulkOpen(true)}><ClipboardList size={16} /> 명단 일괄 등록</button>
        </div>
      </div>
      <div className="sm-help">미리 등록한 실명으로 학생이 입장하면 기록이 자동으로 이어집니다. 성별·대화 모드는 명단에서 바로 바꿀 수 있어요.</div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', background: pinRequired ? '#f0fff4' : '#f7fafc', border: `1px solid ${pinRequired ? '#9ae6b4' : '#e2e8f0'}`, borderRadius: '12px', padding: '10px 14px', margin: '4px 0 14px' }}>
        <KeyRound size={18} color={pinRequired ? '#2f855a' : '#718096'} />
        <div style={{ flex: 1, minWidth: '220px', fontSize: '0.86rem', color: '#4a5568', lineHeight: 1.5 }}>
          <b style={{ color: pinRequired ? '#2f855a' : '#2d3748' }}>학생 PIN {pinRequired ? '켜짐' : '꺼짐'}</b>
          {pinRequired
            ? ' — 친구 이름만으로는 들어갈 수 없어요. 자기 크롬북으로 들어온 적 있는 학생은 PIN 없이 이어집니다.'
            : ' — 지금은 이름만 알면 들어올 수 있어요. 켜면 학생마다 4자리 PIN이 생깁니다.'}
        </div>
        {pinRequired && (
          <>
            <button className="btn btn-secondary" onClick={() => setShowPins(v => !v)} style={{ fontSize: '0.82rem' }}>{showPins ? 'PIN 가리기' : 'PIN 보기'}</button>
            <button className="btn btn-secondary" onClick={printPinCards} style={{ fontSize: '0.82rem' }}><Printer size={14} /> PIN 카드 인쇄</button>
          </>
        )}
        <button className="btn btn-primary" onClick={togglePin} disabled={pinBusy || !onTogglePin} style={{ fontSize: '0.82rem', background: pinRequired ? '#a0aec0' : undefined }}>{pinBusy ? '바꾸는 중…' : pinRequired ? '끄기' : 'PIN 켜기'}</button>
      </div>

      <div className="sm-add">
        <UserPlus size={18} color="var(--primary-color)" />
        <input type="text" value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAdd()} placeholder="실명 (예: 홍길동)" />
        <input type="text" value={newNickname} onChange={e => setNewNickname(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAdd()} placeholder="닉네임 (선택)" />
        <div className="sm-gwrap"><G g="남" active={newGender === '남'} onClick={() => setNewGender('남')} /><G g="여" active={newGender === '여'} onClick={() => setNewGender('여')} /></div>
        <button className="btn btn-primary" onClick={handleAdd} disabled={isAdding}><UserPlus size={16} /> {isAdding ? '추가 중…' : '추가'}</button>
      </div>

      <div className="sm-table-wrap">
        <table className="sm-table">
          <colgroup><col style={{ width: '56px' }} /><col style={{ width: '120px' }} /><col style={{ width: '150px' }} /><col /><col style={{ width: '90px' }} /><col style={{ width: '110px' }} />{pinRequired && <col style={{ width: '120px' }} />}<col style={{ width: '56px' }} /></colgroup>
          <thead>
            <tr>
              <th></th><th>실명</th><th>성별</th><th>닉네임</th><th>상태</th><th title="관계 태그·하루 상한 없이 대화만. 위기 알림은 유지">대화 모드</th>{pinRequired && <th>PIN</th>}<th></th>
            </tr>
          </thead>
          <tbody>
            {studentsData.length === 0 ? (
              <tr><td colSpan={pinRequired ? 8 : 7} className="sm-empty">등록된 학생이 없어요. 위에서 추가하거나 명단을 붙여 넣으세요.</td></tr>
            ) : (
              studentsData.map((student, idx) => (
                <tr key={student.id || idx}>
                  <td className="sm-avatar">{student.avatar || '👤'}</td>
                  <td className="sm-name">{student.realName}</td>
                  <td><div className="sm-gwrap"><G size="sm" g="남" active={student.gender === '남'} onClick={() => handleSetGender(student.id, '남')} /><G size="sm" g="여" active={student.gender === '여'} onClick={() => handleSetGender(student.id, '여')} /></div></td>
                  <td className="sm-nick" title={`${student.nickname} — 클릭해서 바꾸기`} style={{ cursor: 'pointer' }} onClick={() => handleRenameNick(student)}>{student.nickname}</td>
                  <td><span className={`sm-mood ${student.mood === '건강' ? 'good' : student.mood === '보통' ? 'mid' : student.mood ? 'bad' : ''}`}>{student.mood || '—'}</span></td>
                  <td>
                    <button onClick={() => handleToggleFreeTalk(student)} className={`sm-mode ${student.freeTalk ? 'free' : ''}`} title={student.freeTalk ? '자유 대화 모드: 관계·기술 태그와 하루 상한 없음, 위기 알림만 유지. 클릭하면 일반 모드로' : '일반 모드: 관계 신호·성장 기록 수집. 클릭하면 자유 대화 모드로'}>{student.freeTalk ? '🍃 자유 대화' : '일반'}</button>
                  </td>
                  {pinRequired && (
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span style={{ fontFamily: 'Consolas, monospace', fontWeight: 700, letterSpacing: '2px', color: student.pin ? '#2d3748' : '#a0aec0' }}>{student.pin ? (showPins ? student.pin : '••••') : '만드는 중'}</span>
                      <button onClick={() => reissuePin(student)} title="PIN 새로 만들기 (잃어버렸을 때)" style={{ marginLeft: '6px', background: 'transparent', border: 'none', cursor: 'pointer', color: '#718096', verticalAlign: '-3px' }}><RefreshCw size={14} /></button>
                    </td>
                  )}
                  <td className="sm-del"><button onClick={() => handleDelete(student.id, student.realName)} title="학생 삭제"><Trash2 size={16} /></button></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* 일괄 등록 모달 */}
      {isBulkOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
          <div style={{ background: 'white', padding: '32px', borderRadius: '24px', width: '90%', maxWidth: '480px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <h3 style={{ margin: 0, color: 'var(--text-main)', fontSize: '1.4rem' }}>📋 명단 일괄 등록</h3>
              <button onClick={() => setIsBulkOpen(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#a0aec0' }}>
                <X size={24} />
              </button>
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', marginBottom: '16px', lineHeight: 1.6 }}>
              한 줄에 한 명씩 입력해주세요. 쉼표(,)로 구분하며 <b>남</b> 또는 <b>여</b>를 붙이면 성별이 함께 등록됩니다.<br />
              예: <b>실명,남</b> · <b>실명,닉네임,여</b> · <b>실명</b> (성별 생략 가능)
            </p>
            <textarea
              value={bulkText}
              onChange={e => setBulkText(e.target.value)}
              placeholder={'홍길동,남\n김철수,씩씩한 호랑이,남\n이영희,여'}
              rows={8}
              style={{ width: '100%', padding: '16px', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '1rem', outline: 'none', resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }}
            />
            <button
              onClick={handleBulkAdd}
              disabled={isBulkAdding}
              style={{
                width: '100%', marginTop: '16px', padding: '14px', background: isBulkAdding ? '#a0aec0' : 'var(--primary-color)',
                color: 'white', border: 'none', borderRadius: '12px', fontSize: '1.05rem', fontWeight: 'bold',
                cursor: isBulkAdding ? 'not-allowed' : 'pointer'
              }}
            >
              {isBulkAdding ? '등록 중...' : '일괄 등록하기'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentManagement;
