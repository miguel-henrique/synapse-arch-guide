import type { CSSProperties } from 'react';
import type { Level } from '../../pages/CoursePage';

// Renders the reading part of a Course Level (headline, paragraphs, takeaway,
// "connecting the dots" concepts and doc references) inside a PubSub course module,
// so the text keeps living in one place (src/course/pubsubLevels.ts).
export default function LevelLesson({ level }: { level: Level }) {
  return (
    <div className="course__intro psc-lesson">
      <div className="course__intro-badge" style={{ color: level.color, borderColor: level.color }}>
        {level.icon} {level.subtitle}
      </div>
      <h2 className="course__intro-headline">{level.intro.headline}</h2>
      <div className="course__intro-body">
        {level.intro.body.map((para, i) => <p key={i}>{para}</p>)}
      </div>
      <blockquote className="course__intro-highlight">{level.intro.highlight}</blockquote>

      {level.concepts && level.concepts.length > 0 && (
        <div className="course__concepts">
          <div className="course__concepts-head">
            <span className="course__concepts-title">Connecting the dots</span>
            <span className="course__concepts-sub">How this maps to ideas you may already know</span>
          </div>
          <div className="course__concepts-grid">
            {level.concepts.map((c, i) => (
              <div key={i} className="course__concept" style={{ '--lc-color': level.color } as CSSProperties}>
                <div className="course__concept-top">
                  <span className="course__concept-icon">{c.icon}</span>
                  <div>
                    <div className="course__concept-discipline">{c.discipline}</div>
                    <div className="course__concept-term">{c.term}</div>
                  </div>
                </div>
                <p className="course__concept-body">{c.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {level.docRefs && level.docRefs.length > 0 && (
        <div className="course__docrefs">
          <div className="course__docrefs-head">📄 Documented in</div>
          <ul className="course__docrefs-list">
            {level.docRefs.map((d, i) => (
              <li key={i} className="course__docref">
                <code className="course__docref-file">{d.file}</code>
                <span className="course__docref-note">{d.note}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
