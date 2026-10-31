/**
 * 처방 안전 점검 (서버·브라우저 공용 — 브라우저 의존 없음)
 *
 * AI가 만든 처방에서 현장에서 실제로 문제가 된 두 가지를 잡는다.
 * 1) 비밀 보장 약속: 위기 사안은 학교 절차상 공유될 수 있으므로 교사는 "절대 비밀"을 약속하면 안 된다.
 * 2) 개인 사안의 학급 공개: 한 학생의 사건(절도·피해 호소 등)을 학급 전체 활동 주제로 쓰면
 *    목격한 아이들은 누구 이야기인지 바로 안다 → 사실상 공개 지적.
 */

// 비밀 보장·무조건 수용 약속 (교사 대사·방법 안)
const SECRET_RE = /(비밀(을|은|만|도)?\s*(꼭|반드시|절대|끝까지)?\s*(지키|지켜|지킨|보장)|아무(에게|한테|도)?\s*(에게|한테)?\s*(도)?\s*(말하지|얘기하지|이야기하지|알리지)\s*않|(둘|우리)만의\s*비밀|절대\s*화(내|를\s*내)지\s*않|무슨\s*(말|이야기|얘기)(을|를)?\s*(하더라도|해도)\s*(절대\s*)?화)/;

// 학급 전체 장면
const CLASSWIDE_RE = /(아침\s*조회|조회\s*시간|학급\s*(회의|전체|토론|활동)|반\s*전체|전체\s*학생|모두\s*함께|우리\s*반\s*(모두|전체|약속)|학급\s*규칙\s*만들|토론합니다|학급\s*다모임)/;

// 사건을 직접 가리키는 표현 (알림 사유·신호에서 뽑은 구절 + 일반 사건어)
const INCIDENT_WORDS = ['훔치', '훔쳤', '절도', '도둑', '물건을 가져', '디벗', '무단 열람', '때렸', '폭력', '괴롭힘', '자해', '협박'];

const quotedPhrases = (text) => {
  const out = [];
  String(text || '').replace(/['‘"“]([^'’"”]{3,40})['’"”]/g, (m, q) => { out.push(q.trim()); return m; });
  return out;
};

/** 학생 신호·알림에서 '사건 구절'을 모은다 (예: "물건을 훔치려고 했다") */
export const incidentPhrasesFrom = (texts = []) => {
  const set = new Set();
  texts.filter(Boolean).forEach(t => {
    const s = String(t);
    // "범주 - 사유" 형태면 사유 부분
    const reason = s.includes(' - ') ? s.split(' - ').slice(1).join(' - ') : s;
    if (reason.length >= 4 && reason.length <= 40) set.add(reason.trim());
    quotedPhrases(s).forEach(q => set.add(q));
  });
  return [...set];
};

/**
 * 실천 하나를 점검한다.
 * @returns [{ code: 'secret' | 'public_incident', message }]
 */
export const lintAction = (a, incidentPhrases = []) => {
  const flags = [];
  if (!a) return flags;
  const all = `${a.title || ''} ${a.how || ''} ${a.script || ''}`;
  if (SECRET_RE.test(`${a.how || ''} ${a.script || ''}`)) {
    flags.push({
      code: 'secret',
      message: '비밀 보장을 약속하는 말이 들어 있습니다. 위기 사안은 학교 절차에 따라 공유될 수 있으니 "절대 비밀"은 약속하지 마세요. 대신: "네 이야기는 소중하게 들을게. 다만 너나 친구가 다칠 수 있는 일이면, 너를 지키는 데 꼭 필요한 어른하고만 나눌게."',
    });
  }
  if (CLASSWIDE_RE.test(all)) {
    const lower = all.replace(/\s+/g, '');
    const hitWord = INCIDENT_WORDS.some(w => all.includes(w));
    const hitPhrase = incidentPhrases.some(p => p && lower.includes(String(p).replace(/\s+/g, '').slice(0, 8)));
    if (hitWord || hitPhrase) {
      flags.push({
        code: 'public_incident',
        message: '이 학생의 개인 사안을 학급 전체 활동에서 다루도록 되어 있습니다. 목격한 학생이 있으면 누구 이야기인지 드러나 공개 지적이 됩니다. 학급 활동은 사건과 시기를 떼어 일반 주제로만 하세요.',
      });
    }
  }
  return flags;
};

/** 처방 전체 점검 → { [actionIndex]: flags[] } */
export const lintPrescription = (p, incidentPhrases = []) => {
  const out = {};
  (p?.actions || []).forEach((a, i) => { const f = lintAction(a, incidentPhrases); if (f.length) out[i] = f; });
  return out;
};
