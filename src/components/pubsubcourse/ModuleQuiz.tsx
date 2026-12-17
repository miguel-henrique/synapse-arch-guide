import { useState } from 'react';
import type { Level } from '../../pages/CoursePage';

type Question = Level['questions'][number];

export const PASS_RATIO = 0.67;

// Knowledge check at the end of a module. Unlike the main Course it can be retaken
// any number of times (the whole point of the module picker is to go back and redo).
export default function ModuleQuiz({ questions, color, onPass }: { questions: Question[]; color: string; onPass: () => void }) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [round, setRound] = useState(1);

  const answered = answers.filter(a => a !== null).length;
  const finished = answered === questions.length;
  const score = answers.filter((a, i) => a === questions[i]!.correct).length;
  const passed = finished && score >= Math.ceil(questions.length * PASS_RATIO);

  function pick(qi: number, oi: number) {
    if (answers[qi] !== null) return;
    const next = [...answers];
    next[qi] = oi;
    setAnswers(next);
    const nowScore = next.filter((a, i) => a === questions[i]!.correct).length;
    if (next.every(a => a !== null) && nowScore >= Math.ceil(questions.length * PASS_RATIO)) onPass();
  }

  function retry() {
    setAnswers(questions.map(() => null));
    setRound(r => r + 1);
  }

  return (
    <div id="ps-quiz" className="psc-quiz" key={round}>
      <div className="course__activity-header">
        <div className="course__activity-label">Knowledge check</div>
        <h3 className="course__activity-title">{questions.length} questions. {Math.ceil(questions.length * PASS_RATIO)} right marks the module done.</h3>
      </div>
      <div className="course__questions">
        {questions.map((q, qi) => {
          const chosen = answers[qi];
          return (
            <div key={qi} className="course__question card">
              <div className="course__question-header">
                <span className="course__question-num">Q{qi + 1}</span>
                <p className="course__question-text">{q.q}</p>
              </div>
              <div className="course__options">
                {q.options.map((opt, oi) => {
                  let cls = 'course__option';
                  if (chosen !== null) {
                    if (q.correct === oi) cls += ' course__option--correct';
                    else if (chosen === oi) cls += ' course__option--wrong';
                    else cls += ' course__option--dim';
                  }
                  return (
                    <button key={oi} className={cls} disabled={chosen !== null} onClick={() => pick(qi, oi)}>
                      <span className="course__option-letter">{['A', 'B', 'C', 'D'][oi]}</span>
                      {opt}
                    </button>
                  );
                })}
              </div>
              {chosen !== null && (
                <div className={`course__explanation animate-fade-in ${chosen === q.correct ? 'course__explanation--correct' : 'course__explanation--wrong'}`}>
                  <span>{chosen === q.correct ? '✅' : '❌'}</span>
                  <p>{q.explanation}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {finished && (
        <div className="course__result card animate-fade-up">
          <div className="course__result-score" style={{ color }}>{score}/{questions.length}</div>
          <div className="course__result-label">{passed ? '🎉 Module passed' : '😅 Almost there'}</div>
          <p className="course__result-desc">
            {passed
              ? 'Saved: this module is marked done. You can retake the check any time.'
              : 'Re-read the parts you missed (the explanations above say which), then try again. Or flag the module for another pass below.'}
          </p>
          <div className="course__result-actions">
            <button className="course__back-btn" onClick={retry}>↻ Retake the check</button>
          </div>
        </div>
      )}
    </div>
  );
}
