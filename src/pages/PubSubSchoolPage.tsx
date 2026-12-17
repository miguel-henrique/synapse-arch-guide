import { useState } from 'react';
import { Callout, PageHeader, Section, Tabs } from '../components/kit/Kit';
import Kid from '../components/school/Kid';
import History from '../components/school/History';
import SigningWalk from '../components/school/SigningWalk';
import BulkEmailWalk from '../components/school/BulkEmailWalk';
import SeeIt from '../components/school/SeeIt';
import PipelineGame, { PIPELINE_ACTIVITY } from '../course/games/PipelineGame';
import type { Page } from '../types';
import './DeepDivesPage.css';

// PubSub school: six sessions for someone who has read the pub/sub docs and still
// does not "feel" it. Linkable as #/pubsub/<session-id>.
const TABS = [
  { id: 'kid', label: '1 · Like I\'m 5', icon: '🧒' },
  { id: 'history', label: '2 · Where it came from', icon: '📜' },
  { id: 'signing', label: '3 · One signing, animated', icon: '🎬' },
  { id: 'bulk', label: '4 · Case study: bulk emails', icon: '✉️' },
  { id: 'game', label: '5 · Build the pipeline', icon: '🎮' },
  { id: 'seeit', label: '6 · See it in Synapse', icon: '🔭' },
];

function GameSession({ setPage }: { setPage: (p: Page) => void }) {
  const [done, setDone] = useState(false);
  return (
    <Section
      label="Session 5"
      title="Build the pipeline"
      intro={<p>Put the real steps in order, leave the decoys out, then survive five "what happens if" scenarios. The same game is Level 14 of the Course, where it unlocks a short quiz.</p>}
    >
      <PipelineGame activity={PIPELINE_ACTIVITY} onComplete={() => setDone(true)} completeLabel="Finish" />
      {done && (
        <Callout kind="tip" title="Done">
          Now take the quiz for these sessions: <button className="kit-link-btn" onClick={() => setPage('course')}>Course → Level 14 →</button>
        </Callout>
      )}
    </Section>
  );
}

export default function PubSubSchoolPage({ setPage }: { setPage: (p: Page) => void }) {
  const [tab, setTab] = useState(() => {
    const sub = window.location.hash.split('/')[2];
    return TABS.some(t => t.id === sub) ? sub! : 'kid';
  });

  function change(id: string) {
    setTab(id);
    history.replaceState(null, '', `#/pubsub/${id}`);
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="kit-page">
      <PageHeader
        label="PubSub school"
        title="Pub/sub, understood"
        desc={
          <>
            You have read the docs. This is for the part the docs cannot give you: a picture in your head. Start with the
            noticeboard, learn why the idea exists, then watch one real signing travel through the real code, step by step,
            including what happens when a step runs twice or fails. Finish by building the pipeline yourself, and then
            doing it for real on your machine.
          </>
        }
      >
        <button className="kit-link-btn" onClick={() => setPage('deepdives')}>Reference version: Deep Dives → PubSub →</button>
      </PageHeader>

      <Tabs tabs={TABS} active={tab} onChange={change} />

      {tab === 'kid' && <Kid />}
      {tab === 'history' && <History />}
      {tab === 'signing' && <SigningWalk />}
      {tab === 'bulk' && <BulkEmailWalk />}
      {tab === 'game' && <GameSession setPage={setPage} />}
      {tab === 'seeit' && <SeeIt />}
    </div>
  );
}
