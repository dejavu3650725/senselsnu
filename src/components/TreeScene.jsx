import React from 'react';

/**
 * 학생 대화 화면의 장면: 밤 언덕에 나무와 내 캐릭터가 마주 앉아 있다.
 * - 나무는 살아 있다: 가만히 흔들리고 눈을 깜박이며, 내가 글을 쓰면 귀를 기울이고(listen),
 *   답을 생각할 때는 눈을 감고 잎이 반짝이고(think), 답을 하면 폴짝 뛴다.
 * - 내가 보낸 이야기 하나마다 하늘에 별이 하나씩 뜬다.
 * - 성장 기록이 쌓이면 나무에 금빛 열매가 달린다.
 * 모양만 담당한다. 대화 내용이나 저장에는 손대지 않는다.
 */

// 별이 뜨는 자리 (정해진 순서대로 채워진다)
const SKY = Array.from({ length: 36 }, (_, i) => {
  const r = (n) => { const x = Math.sin((i + 1) * n) * 43758.5453; return x - Math.floor(x); };
  return [18 + r(12.9898) * 364, 14 + r(78.233) * 150, 2.2 + r(39.425) * 2.4];
});
const FAR = Array.from({ length: 26 }, (_, i) => {
  const r = (n) => { const x = Math.sin((i + 7) * n) * 24634.6345; return x - Math.floor(x); };
  return [r(3.71) * 400, r(9.13) * 300, 0.6 + r(5.5) * 0.8, r(2.2) * 5];
});
const FRUIT = [[150, 250], [232, 226], [118, 300], [262, 286], [190, 206], [206, 312], [146, 344], [250, 340]];

const FLY = [[60, 380, 0], [300, 330, 1.4], [120, 430, 2.6], [340, 250, 0.7], [30, 300, 3.3]];

const TreeScene = ({ state = 'idle', growth = 0, stars = 0, avatar = '🙂', nickname = '', hopKey = 0, sendKey = 0, solo = false, stage = 2 }) => {
  // 우리 반 나무(TV)에서는 단계에 따라 자란다: 0 새싹, 1 어린 나무, 2 푸른 나무, 3 열매 나무, 4 숲
  const size = [0.3, 0.62, 1, 1, 1][stage] ?? 1;
  const fruits = stage >= 3 ? FRUIT.length : growth;
  const lit = Math.min(SKY.length, stars);
  const last = lit > 0 ? SKY[lit - 1] : null;
  return (
    <div className={`tree-scene is-${state}${solo ? ' is-solo' : ''}`}>
      <svg aria-hidden="true" viewBox="0 0 400 520" preserveAspectRatio="xMaxYMax meet">
        <defs>
          <radialGradient id="tsMoon" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#3b6fe0" stopOpacity="0.4" /><stop offset="100%" stopColor="#3b6fe0" stopOpacity="0" />
          </radialGradient>
          <filter id="tsSoft" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="4" /></filter>
        </defs>
        <ellipse cx="190" cy="270" rx="190" ry="190" fill="url(#tsMoon)" />
        {/* 초승달 */}
        <g className="ts-moon"><circle cx="62" cy="74" r="26" fill="#ffe9a8" /><circle cx="73" cy="67" r="23" fill="#111c36" /></g>
        {FAR.map(([x, y, r, d], i) => <circle key={i} className="ts-far" cx={x} cy={y} r={r} style={{ '--d': `${d.toFixed(1)}s` }} />)}

        {/* 내가 보낸 이야기만큼 뜨는 별 */}
        {SKY.slice(0, lit).map(([x, y, r], i) => (
          <g key={i} className={`ts-star${i === lit - 1 && sendKey > 0 ? ' new' : ''}`} style={{ '--tw': `${2.4 + (i % 5) * 0.6}s` }}>
            <circle cx={x} cy={y} r={r * 2.4} fill="#ffd166" opacity="0.35" filter="url(#tsSoft)" />
            <path d={`M ${x} ${y - r * 1.9} Q ${x + r * 0.3} ${y - r * 0.3} ${x + r * 1.9} ${y} Q ${x + r * 0.3} ${y + r * 0.3} ${x} ${y + r * 1.9} Q ${x - r * 0.3} ${y + r * 0.3} ${x - r * 1.9} ${y} Q ${x - r * 0.3} ${y - r * 0.3} ${x} ${y - r * 1.9} Z`} fill="#ffe29a" />
          </g>
        ))}

        {/* 방금 보낸 이야기가 별이 되어 날아간다 */}
        {last && sendKey > 0 && !solo && (
          <g key={`fly${sendKey}`} className="ts-shoot" style={{ '--tx': `${last[0] - 330}px`, '--ty': `${last[1] - 430}px` }}>
            <circle cx="330" cy="430" r="10" fill="#ffd166" opacity="0.5" filter="url(#tsSoft)" />
            <circle cx="330" cy="430" r="4" fill="#fff6d8" />
          </g>
        )}

        {/* 언덕 */}
        <path d="M -400 452 Q 60 380 200 420 T 420 400 L 2600 440 L 2600 540 L -400 540 Z" fill="#0e1b33" />
        <path d="M -400 470 Q 120 400 260 440 T 420 430 L 2600 440 L 2600 540 L -400 540 Z" fill="#12233f" />
        <path d="M -400 492 Q 150 440 300 470 T 420 462 L 2600 440 L 2600 540 L -400 540 Z" fill="#17304f" />

        {[40, 96, 268, 372, -60, -160].map((x, i) => <path key={i} className="ts-grass" d={`M ${x} ${486 - (i % 3) * 6} q 3 -14 6 0 q 3 -18 7 0 q 3 -12 6 0`} style={{ '--i': i }} />)}
        {FLY.map(([x, y, d], i) => <circle key={i} className="ts-fly" cx={x} cy={y} r="2.4" style={{ '--d': `${d}s` }} />)}

        {stage >= 4 && [[58, 0.5], [326, 0.4]].map(([x, k], i) => (
          <g key={i} className="ts-side" style={{ transform: `translate(${x}px, ${i ? 452 : 476}px) scale(${k})`, '--i': i }}>
            <path d="M -10 0 C -8 -30 -8 -50 -12 -70 L 12 -70 C 8 -50 8 -30 10 0 Z" fill="#8f6a49" />
            <circle cx="-34" cy="-120" r="44" fill="#2a8a50" /><circle cx="34" cy="-120" r="44" fill="#2a8a50" /><circle cx="0" cy="-164" r="54" fill="#3aa565" /><circle cx="0" cy="-108" r="52" fill="#349a5c" />
          </g>
        ))}

        {/* 나무 */}
        <g className="ts-tree" style={{ transform: `scale(${size})`, transformOrigin: '190px 468px', transformBox: 'view-box' }}>
          <g key={hopKey} className="ts-hop">
            <ellipse cx="190" cy="468" rx="62" ry="9" fill="#0b1830" opacity="0.6" />
            <path d="M 176 468 C 180 430 178 400 172 372 L 208 372 C 202 400 200 430 206 468 Z" fill="#a47a55" />
            <path d="M 190 400 C 196 410 198 430 196 452" stroke="#8a6444" strokeWidth="3" fill="none" strokeLinecap="round" />
            <g className="ts-crown">
              <circle cx="132" cy="296" r="62" fill="#2f9e5b" />
              <circle cx="248" cy="296" r="62" fill="#2f9e5b" />
              <circle cx="190" cy="232" r="76" fill="#46b673" />
              <circle cx="190" cy="312" r="74" fill="#3fae6a" />
              <circle cx="150" cy="222" r="18" fill="#6fd195" opacity="0.7" />
              <circle cx="238" cy="262" r="12" fill="#6fd195" opacity="0.5" />
              {FRUIT.slice(0, Math.min(FRUIT.length, fruits)).map(([x, y], i) => (
                <g key={i} className="ts-fruit" style={{ '--i': i }}><circle cx={x} cy={y} r="9" fill="#ffd166" /><circle cx={x - 3} cy={y - 3} r="2.6" fill="#fff3c9" /></g>
              ))}
              {stage >= 4 && [[128, 252], [252, 246], [190, 196], [166, 336], [228, 330]].map(([x, y], i) => (
                <g key={`b${i}`} className="ts-fruit" style={{ '--i': i + 8 }}>{[0, 72, 144, 216, 288].map(a => <circle key={a} cx={x + Math.cos(a * Math.PI / 180) * 6} cy={y + Math.sin(a * Math.PI / 180) * 6} r="5" fill="#ffb3d6" />)}<circle cx={x} cy={y} r="3.4" fill="#ffe29a" /></g>
              ))}
              {/* 얼굴 */}
              <g className="ts-face">
                <ellipse cx="150" cy="300" rx="13" ry="8" fill="#ff9eb5" opacity="0.55" />
                <ellipse cx="230" cy="300" rx="13" ry="8" fill="#ff9eb5" opacity="0.55" />
                <g className="ts-eyes">
                  <g className="ts-eye"><ellipse cx="164" cy="278" rx="9" ry="11" fill="#12233f" /><circle className="ts-glint" cx="167" cy="274" r="3.2" fill="#fff" /></g>
                  <g className="ts-eye"><ellipse cx="216" cy="278" rx="9" ry="11" fill="#12233f" /><circle className="ts-glint" cx="219" cy="274" r="3.2" fill="#fff" /></g>
                </g>
                <g className="ts-eyes-shut">
                  <path d="M 154 280 Q 164 288 174 280" stroke="#12233f" strokeWidth="4" fill="none" strokeLinecap="round" />
                  <path d="M 206 280 Q 216 288 226 280" stroke="#12233f" strokeWidth="4" fill="none" strokeLinecap="round" />
                </g>
                <path className="ts-mouth" d="M 176 304 Q 190 318 204 304" stroke="#12233f" strokeWidth="4" fill="none" strokeLinecap="round" />
                <ellipse className="ts-mouth-o" cx="190" cy="308" rx="6" ry="7" fill="#12233f" />
              </g>
              {/* 생각할 때 반짝이는 잎 */}
              <g className="ts-think">
                {[[112, 196], [190, 150], [268, 200]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" fill="#fff6d8" style={{ '--i': i }} />)}
              </g>
            </g>
          </g>
        </g>

        {/* 내 캐릭터 */}
        {!solo && <g className="ts-me">
          <ellipse cx="330" cy="476" rx="34" ry="7" fill="#0b1830" opacity="0.6" />
          <g key={sendKey} className="ts-me-hop">
            <circle cx="330" cy="436" r="34" fill="#ffd166" opacity="0.18" filter="url(#tsSoft)" />
            <text x="330" y="452" textAnchor="middle" fontSize="50">{avatar}</text>
          </g>
          <text className="ts-me-name" x="330" y="504" textAnchor="middle">{nickname}</text>
        </g>}
      </svg>
      {!solo && <div className="ts-count">{stars > 0 ? <>이야기 <b>{stars}</b>개가 별이 됐어</> : '이야기를 하나 건네면 별이 하나 떠'}</div>}
    </div>
  );
};

export default TreeScene;
