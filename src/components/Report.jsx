import React, { useState, useEffect } from 'react';
import { FileText, Download } from 'lucide-react';
import { seoulGradeLabel, standardsFor } from '../utils/seoulSel';
import { assessClass } from '../utils/studentSignals';
import { MORAL, moralLevelOf, moralLevelLabel, codesForActivity, isNextBandNote } from '../utils/moralCurriculum';

const Report = ({ studentsData, teacherProfile }) => {
  const [customPlan, setCustomPlan] = useState('');

  const gradeLabel = seoulGradeLabel(teacherProfile?.selLevel, teacherProfile?.gradeYear);
  const gradeStandards = standardsFor(gradeLabel, []);
  const moralLevel = moralLevelOf(teacherProfile?.selLevel, teacherProfile?.gradeYear);
  const evidenceActivities = ['peerNomination', 'moodCheckin', 'conflictHandling', 'seatingFairness', 'isolatedSupport', 'familyLink'];
  const totalStudents = studentsData.length;
  const healthCount = studentsData.filter(s => s.mood === '건강').length;
  const normalCount = studentsData.filter(s => s.mood === '보통').length;
  const hardCount = studentsData.filter(s => s.mood === '힘듦').length;

  // 관계망·살필 학생: 화면의 다른 메뉴와 같은 계산을 쓴다
  const { graph, atRisk } = assessClass(studentsData);
  const nodes = [...graph.values()];
  const links = nodes.reduce((n, nd) => n + nd.given.size, 0);
  const mutualPairs = nodes.reduce((n, nd) => n + nd.mutual.size, 0) / 2;
  const noneReceived = nodes.filter(nd => nd.received === 0).length;
  const tiers = atRisk.reduce((acc, r) => { acc[r.tier] = (acc[r.tier] || 0) + 1; return acc; }, {});
  // 성취기준마다 몇 명의 맞춤 처방에 인용됐는지
  const countOf = (code, key) => studentsData.filter(st => (st.aiPrescriptionData?.[key] || []).includes(code)).length;
  const prescribed = studentsData.filter(st => st.aiPrescriptionData || st.aiPrescription).length;
  const selLabel = ({ elementary_low: '초등 저학년', elementary_high: '초등 고학년', middle: '중학교', high: '고등학교' })[teacherProfile?.selLevel] || '미설정';

  useEffect(() => {
    if (!customPlan) {
      const atRiskWithPrescriptions = studentsData.filter(s => s.aiPrescription);
      if (atRiskWithPrescriptions.length > 0) {
        const planText = atRiskWithPrescriptions.map(s => 
          `[${s.realName} 학생 집중 지도 계획]\n${s.aiPrescription}`
        ).join('\n\n');
        setCustomPlan(planText);
      }
    }
  }, [studentsData, customPlan]);

  return (
    <div className="glass-card" style={{ padding: '32px', display: 'flex', flexDirection: 'column', flex: 1 }}>
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div className="vh-ic">
            <FileText size={28} color="var(--primary-color)" />
          </div>
          <h2 style={{ color: '#0b1224', margin: 0, fontSize: '1.8rem' }}>학급 정서 종합 리포트</h2>
        </div>
        <button 
          onClick={() => window.print()}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 20px', background: 'var(--text-main)', color: 'white', border: 'none', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'background 0.2s' }}
          onMouseOver={(e) => e.currentTarget.style.background = '#0b1224'}
          onMouseOut={(e) => e.currentTarget.style.background = 'var(--text-main)'}
        >
          <Download size={18} /> PDF 저장 및 인쇄
        </button>
      </div>

      <div className="rp" id="print-area">
        <header className="rp-top">
          <h1>{teacherProfile?.className || '우리 반'} 정서 종합 보고서</h1>
          <p>{new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })} · 교육부 한국형 사회정서교육({selLabel}) · 서울 사회정서교육 {gradeLabel}</p>
        </header>

        <h3 className="rp-h">한눈에</h3>
        <div className="rp-nums">
          <div><b>{totalStudents}</b><span>참여 학생</span></div>
          <div className="good"><b>{healthCount}</b><span>기분 건강</span></div>
          <div className="mid"><b>{normalCount}</b><span>보통</span></div>
          <div className="low"><b>{hardCount}</b><span>힘듦</span></div>
        </div>

        <h3 className="rp-h">관계망</h3>
        <div className="rp-nums">
          <div><b>{links}</b><span>긍정 지목</span></div>
          <div className="gold"><b>{mutualPairs}</b><span>서로 지목한 쌍</span></div>
          <div className={noneReceived ? 'low' : ''}><b>{noneReceived}</b><span>받은 지목이 없는 학생</span></div>
          <div><b>{(tiers.urgent || 0) + (tiers.high || 0) + (tiers.watch || 0)}</b><span>살필 학생 (긴급 {tiers.urgent || 0} · 높음 {tiers.high || 0} · 관심 {tiers.watch || 0})</span></div>
        </div>
        <p className="rp-lead">학생이 챗봇에게 말한 내용을 바탕으로 한 숫자입니다. 학생별 내용은 [관계 신호]와 [맞춤 처방]에서 확인합니다.</p>

        <h3 className="rp-h">향후 지도 계획</h3>
        <p className="rp-lead no-print">맞춤 처방에서 만든 내용이 들어옵니다. 고쳐 쓴 뒤 인쇄하세요.</p>
        <textarea 
          value={customPlan}
          onChange={(e) => setCustomPlan(e.target.value)}
          placeholder="맞춤 처방에서 생성된 내용이 자동으로 불러와집니다. 자유롭게 텍스트를 수정하고 보완하여 리포트를 완성하세요."
          style={{ 
            width: '100%', 
            minHeight: '200px', 
            padding: '16px', 
            borderRadius: '12px', 
            border: '1px solid #d3dae5', 
            marginTop: '16px', 
            fontSize: '0.95rem', 
            lineHeight: '1.7', 
            fontFamily: 'inherit', 
            resize: 'vertical',
            background: 'white',
            color: '#334155'
          }}
        />

        <h3 className="rp-h">근거 성취기준</h3>
        <p className="rp-lead">오른쪽 숫자는 그 기준을 인용한 맞춤 처방의 학생 수입니다{prescribed ? ` (처방 ${prescribed}명 기준)` : ''}. 인용이 많은 순서입니다.</p>
        <table className="rp-table">
          <thead><tr><th>서울 사회정서교육 {gradeLabel}</th><th>영역</th><th>인용</th></tr></thead>
          <tbody>
            {gradeStandards.map(st => ({ ...st, n: countOf(st.code, 'standards') })).sort((x, y) => y.n - x.n).map(st => (
              <tr key={st.code} className={st.n ? '' : 'none'}>
                <td><code>{st.code}</code>{st.text}</td>
                <td>{st.area}</td>
                <td className="n">{st.n ? `${st.n}명` : '없음'}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <table className="rp-table">
          <thead><tr><th>2022 개정 도덕과 교육과정 ({moralLevelLabel(moralLevel)}{isNextBandNote(teacherProfile?.selLevel, teacherProfile?.gradeYear) ? ', 초1~2는 다음 학년군 연계' : ''})</th><th>이 학급의 활동</th><th>인용</th></tr></thead>
          <tbody>
            {evidenceActivities.flatMap(k => {
              const act = MORAL.senselMapping.activities.find(a => a.key === k);
              const codes = codesForActivity(k, moralLevel);
              if (!act || !codes.length) return [];
              return codes.map(st => { const n = countOf(st.code, 'moralStandards'); return (
                <tr key={`${k}-${st.code}`} className={n ? '' : 'none'}>
                  <td><code>{st.code}</code>{st.text}</td>
                  <td>{act.name}</td>
                  <td className="n">{n ? `${n}명` : '없음'}</td>
                </tr>
              ); });
            })}
          </tbody>
        </table>
        <p className="rp-foot">{MORAL.design.process}</p>
      </div>
    </div>
  );
};

export default Report;
