/**
 * 학생 한 명의 처방을 '받는 사람에 맞게' 걸러서 텍스트로 만든다.
 *
 * 원칙 (sensel-framework.md '관계 데이터 원칙'):
 * - 다른 학생의 이름·지목·갈등은 교사 화면 밖으로 나가지 않는다 → 교사용 외에는 '친구 가/나/다'로 가린다.
 * - 보호자 동의서는 '제3자 제공 없음' → 학교 밖(외부 자문)은 이 학생 이름까지 가린 사례 형태만.
 * - 챗봇에 한 말(따옴표 구절)은 보호자·외부로 그대로 나가지 않는다 → 학생이 말할 통로를 닫지 않기 위해.
 * - 보호자에게는 학급 관계 데이터(누가 지목했는지·안 했는지)를 전하지 않는다.
 */

export const AUDIENCES = {
  teacher: {
    key: 'teacher', label: '나만 보기', sub: '교사 기록용 · 원문 그대로',
    banner: '[교사 기록용 — 다른 학생 이름 포함, 외부 전달 금지]',
    note: '처방 전체를 그대로 복사합니다. 다른 학생 이름이 들어 있으니 내 기록에만 쓰세요.',
  },
  school: {
    key: 'school', label: '교내 협의', sub: '특수교사 · Wee클래스 · 관리자',
    banner: '[교내 협의용 — 같은 학교 지원 담당자 열람, 학교 밖 전달 금지]',
    note: '같은 학교 교직원이 학생 지원 목적으로 함께 보는 범위입니다. 다른 학생 이름은 "친구 가·나·다"로 가렸습니다.',
  },
  parent: {
    key: 'parent', label: '보호자 상담', sub: '이 학생 보호자에게',
    banner: '',
    note: '학급 관계 데이터(지목·갈등·고립)와 챗봇에 한 말은 뺐습니다. 선생님이 직접 본 사실과 학교에서의 지원 계획 중심으로 다듬어 쓰세요.',
  },
  external: {
    key: 'external', label: '외부 자문', sub: '학교 밖 선배 교사 · 전문가',
    banner: '[사례 자문용 — 학생·학교를 알 수 있는 정보 없음]',
    note: '보호자 동의 범위(제3자 제공 없음) 밖이라 이 학생 이름까지 가린 사례 형태입니다. 학교·학년·날짜도 넣지 마세요.',
  },
};

const LABELS = ['가', '나', '다', '라', '마', '바', '사', '아', '자', '차', '카', '타', '파', '하'];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const namesOf = (s) => {
  const out = [];
  const real = (s?.realName || '').trim();
  const nick = (s?.nickname || '').trim();
  if (real.length >= 2) out.push(real);
  if (nick.length >= 2 && nick !== real) out.push(nick);
  // 세 글자 한국 이름이면 이름만(성 제외)도 가린다: "윤우가", "도진이가"
  if (/^[가-힣]{3}$/.test(real)) out.push(real.slice(1));
  return out;
};

/**
 * 텍스트 속 이름을 라벨로 바꾼다. "준학이가"처럼 애칭 '이'도 함께 처리.
 * @param map [{ name, label }]
 */
// 라벨 뒤 조사 교정 (뒤에 '의' 등이 이어져도 첫 조사만 고친다: "친구 다과의" → "친구 다와의")
const JOSA_TO_VOWEL = [['이랑', '랑'], ['으로', '로'], ['이나', '나'], ['이야', '야'], ['이', '가'], ['은', '는'], ['을', '를'], ['과', '와'], ['아', '야']];
const JOSA_TO_BATCHIM = [['랑', '이랑'], ['로', '으로'], ['가', '이'], ['는', '은'], ['를', '을'], ['와', '과'], ['야', '아']];
const fixLabelJosa = (text, label) => {
  const last = label.charCodeAt(label.length - 1);
  if (last < 0xac00 || last > 0xd7a3) return text;
  const table = (last - 0xac00) % 28 ? JOSA_TO_BATCHIM : JOSA_TO_VOWEL;
  const re = new RegExp(`${esc(label)}(${table.map(([a]) => a).join('|')})`, 'g');
  return text.replace(re, (m, j) => label + (table.find(([a]) => a === j)?.[1] ?? j));
};

const redactNames = (text, map) => {
  if (!text) return '';
  let out = String(text);
  const sorted = [...map].sort((a, b) => b.name.length - a.name.length);
  sorted.forEach(({ name, label }) => {
    const re = new RegExp(`(?<![가-힣])${esc(name)}(?:이(?=[가는를랑와도의야한에]))?(?:\\s*학생)?`, 'g');
    out = out.replace(re, label);
  });
  [...new Set(map.map(m => m.label))].forEach(l => { out = fixLabelJosa(out, l); });
  return out;
};

// 챗봇에 한 말로 보이는 따옴표 구절 → 생략. 짧은 낱말('보통', '마음 짝꿍')은 활동명·응답값이라 남긴다.
const SPEECH_HINT = /(훔치|훔쳤|때렸|때리|죽|불태|싫|무단|피해|호소|못함|했다|했어|이야|비밀|화낼|화내|일러|이를)/;
const QUOTE_RE = /['‘"“]([^'’"”]{2,60})['’"”](\s*(이라고|라고|이라는|라는|이란|란|는)(?![가-힣])(\s*(한|말한|응답한|언급한))?)?/g;
const dropQuotes = (t) => String(t || '')
  .replace(QUOTE_RE, (m, q) => (q.length > 8 || SPEECH_HINT.test(q) ? '(챗봇에 한 말 — 생략)' : m))
  .replace(/\s{2,}/g, ' ').trim();

// 학급 관계 데이터가 담긴 문장 → 보호자·외부에서는 문장째 뺀다
const RELATION_RE = /(지목|관계망|소시오그램|고립|긍정\s*지목|갈등\s*신호|갈등을\s*스스로|인기|받지\s*못)/;
const splitSentences = (t) => String(t || '').split(/(?<=[.!?다요음함])\s+/).filter(Boolean);
const dropRelationSentences = (t) => splitSentences(t).filter(s => !RELATION_RE.test(s)).join(' ').trim();

/**
 * @param p        처방 (화면용, 실명 복원됨)
 * @param student  대상 학생 문서
 * @param studentsData 학급 학생 전체 (다른 학생 이름 가리기용)
 * @param audience 'teacher' | 'school' | 'parent' | 'external'
 * @returns { text, removed: string[] }  removed = 이 버전에서 뺀 것 안내
 */
export const buildShareText = (p, student, studentsData = [], audience = 'teacher') => {
  if (!p || !student) return { text: '', removed: [] };
  const A = AUDIENCES[audience] || AUDIENCES.teacher;
  const removed = [];

  // 이름 가리기 표
  const map = [];
  if (audience !== 'teacher') {
    let i = 0;
    const seen = new Set();
    studentsData.forEach(s => {
      if (s.id === student.id) return;
      const label = `친구 ${LABELS[i % LABELS.length]}${i >= LABELS.length ? Math.floor(i / LABELS.length) + 1 : ''}`;
      let used = false;
      namesOf(s).forEach(n => { if (!seen.has(n)) { seen.add(n); map.push({ name: n, label }); used = true; } });
      if (used) i++;
    });
    if (audience === 'external') {
      namesOf(student).forEach(n => map.push({ name: n, label: '이 학생' }));
    } else {
      // 대상 학생 닉네임(챗봇 속 이름)은 실명으로 통일
      const nick = (student.nickname || '').trim();
      if (nick && nick !== student.realName) map.push({ name: nick, label: student.realName });
    }
    removed.push('다른 학생 이름 → "친구 가·나·다"');
  }

  const rd = (t) => (audience === 'teacher' ? String(t || '') : redactNames(t, map));
  const clean = (t) => {
    let s = rd(t);
    if (audience === 'parent' || audience === 'external') s = dropQuotes(s);
    if (audience === 'parent') s = dropRelationSentences(s);
    return s.trim();
  };
  if (audience === 'parent' || audience === 'external') removed.push('챗봇에 한 말(따옴표 구절)');
  if (audience === 'parent') removed.push('학급 관계 데이터(지목·갈등·고립) 문장', '조심스러운 가설·또래 배치·연계 기준');

  const who = audience === 'external' ? '이 학생' : (student.realName || student.nickname || '학생');
  const L = [];
  if (A.banner) L.push(A.banner);

  if (audience === 'parent') {
    L.push(`${who} 학생 — 학교에서의 지원 계획`);
    L.push('');
    L.push('■ 선생님이 직접 본 모습 (작성해 주세요)');
    L.push('- ');
    const strengths = clean(p.strengths);
    if (strengths) { L.push(''); L.push(`■ ${who}의 강점`); L.push(strengths); }
    if (p.focus?.length) {
      L.push(''); L.push('■ 지금 함께 키우려는 힘');
      p.focus.forEach(f => { const why = clean(f.why); L.push(`- ${f.competency}${why ? `: ${why}` : ''}`); });
    }
    if (p.actions?.length) {
      L.push(''); L.push('■ 학교에서 이렇게 돕겠습니다');
      p.actions.forEach((a, i) => {
        const how = clean(a.how);
        L.push(`${i + 1}. ${clean(a.title)} (${a.competency})`);
        if (how) L.push(`   ${how}`);
      });
    }
    if (p.checkpoints?.length) {
      L.push(''); L.push('■ 1~2주 뒤 함께 살펴볼 모습');
      p.checkpoints.map(clean).filter(Boolean).forEach(c => L.push(`- ${c}`));
    }
    L.push(''); L.push('■ 가정에서 함께해 주셨으면 하는 것 (작성해 주세요)');
    L.push('- ');
    L.push('');
    L.push('※ 이 계획은 담임교사가 학생 지원을 위해 세운 것이며 진단이 아닙니다.');
  } else {
    L.push(audience === 'external' ? '사례 요약 — 초등 통합학급 학생' : `${who} — SEL 맞춤 지도 계획`);
    L.push('');
    if (p.summary) L.push(`■ 관찰 요약: ${clean(p.summary)}`);
    if (p.hypothesis) L.push(`■ 조심스러운 가설: ${clean(p.hypothesis)}`);
    if (p.strengths) L.push(`■ 강점·자원: ${clean(p.strengths)}`);
    if (p.focus?.length) L.push(`■ 초점 역량: ${p.focus.map(f => `${f.competency} — ${clean(f.why)}`).join(' / ')}`);
    (p.actions || []).forEach((a, i) => {
      L.push(`${i + 1}. [${a.competency}] ${clean(a.title)}`);
      if (a.how) L.push(`   방법: ${clean(a.how)}`);
      if (a.script) L.push(`   교사 말: "${clean(a.script)}"`);
      if (a.peers?.length && audience !== 'external') L.push(`   함께할 친구: ${a.peers.map(rd).join(', ')}`);
      if (a.standard) L.push(`   성취기준: [${a.standard}]`);
      if (a.moral) L.push(`   도덕: [${a.moral}]`);
    });
    if (p.peerPlan) L.push(`■ 또래 연결: ${clean(p.peerPlan)}`);
    if (p.caution) L.push(`■ 피해야 할 접근: ${clean(p.caution)}`);
    if (p.checkpoints?.length) L.push(`■ 1주 후 확인: ${p.checkpoints.map(clean).join(' · ')}`);
    if (p.escalation) L.push(`■ 연계 기준: ${clean(p.escalation)}`);
    L.push('');
    L.push('※ 학생이 챗봇에 한 말과 학급 관계 신호를 바탕으로 AI가 만든 참고 초안이며, 사실 확인과 최종 판단은 교사가 합니다.');
    if (audience === 'external') L.push('※ 조언을 구하는 질문: ');
  }
  if (audience !== 'parent' && audience !== 'external' && p.generatedAt) {
    L.push(`(생성 ${new Date(p.generatedAt).toLocaleDateString('ko-KR')})`);
  }
  return { text: L.join('\n').replace(/\n{3,}/g, '\n\n'), removed };
};
