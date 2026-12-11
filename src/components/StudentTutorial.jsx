import React from 'react';
import TreeScene from './TreeScene';

// 학생이 처음 들어왔을 때 한 번 보는 안내. 밤하늘 위에 네 가지만 짧게.
const ITEMS = [
  { t: '닉네임과 캐릭터를 만들어', d: '처음에만 진짜 이름을 적고, 화면에서는 내가 고른 닉네임과 캐릭터로 지내.' },
  { t: 'AI 친구와 이야기해', d: '오늘 있었던 일, 같이 놀고 싶은 친구, 속상했던 일. 뭐든 편하게 말해도 돼.' },
  { t: '힘든 일은 혼자 두지 않아', d: '많이 힘든 이야기는 선생님이 알고 함께 도울 수 있어.' },
  { t: '안전하게 지켜 줘', d: '나쁜 말이나 해로운 말은 걸러 줘. 안심하고 학교 이야기를 해 봐.' },
];

const StudentTutorial = ({ onComplete }) => (
  <div className="sheet-back hello-back">
    <div className="hello-tree"><TreeScene solo /></div>
    <div className="hello">
      <h2 className="hello-title">안녕, 반가워.</h2>
      <p className="hello-sub">여기는 네 마음을 편하게 꺼내 놓는 곳이야.</p>
      <ol className="hello-list">
        {ITEMS.map((it, i) => (
          <li key={it.t}>
            <span className="hello-num">{i + 1}</span>
            <div><b>{it.t}</b><span>{it.d}</span></div>
          </li>
        ))}
      </ol>
      <button className="sheet-go" onClick={onComplete}>내 캐릭터 만들고 시작하기</button>
    </div>
  </div>
);

export default StudentTutorial;
