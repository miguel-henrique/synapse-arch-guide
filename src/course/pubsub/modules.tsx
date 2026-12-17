import type { ReactNode } from 'react';
import { Callout, Section } from '../../components/kit/Kit';
import LevelLesson from '../../components/pubsubcourse/LevelLesson';
import Kid from '../../components/school/Kid';
import History from '../../components/school/History';
import SigningWalk from '../../components/school/SigningWalk';
import BulkEmailWalk from '../../components/school/BulkEmailWalk';
import SeeIt from '../../components/school/SeeIt';
import {
  PipelineSection, StoredSection, NamesSection, SimulatorSection,
  PayloadsSection, ChainsSection, PublishSection, RulesSection,
} from '../../components/deep/PubSubDeep';
import TopicMatchGame from '../games/TopicMatchGame';
import SigningCaseGame from '../games/SigningCaseGame';
import PipelineGame from '../games/PipelineGame';
import { PUBSUB_LEVELS } from '../pubsubLevels';
import type { ActivityType, Level } from '../../pages/CoursePage';

// ─────────────────────────────────────────────────────────────────────────────
// The PubSub course: one ordered path from "like I'm 5" to the real code.
// Every module is built from content that already existed (the old PubSub school
// tab, Course levels 12-14 and Deep Dives → PubSub), now in one sequence.
// Order matters: each module only uses ideas from the ones before it.
// ─────────────────────────────────────────────────────────────────────────────

export interface ModuleDef {
  id: string;
  part: string;
  icon: string;
  title: string;
  blurb: string;       // one line, shown in the picker and on the landing page
  minutes: number;     // rough reading + playing time
  content: ReactNode;
  quiz?: Level;        // the module ends with this level's knowledge check
  faq?: number;        // key into COURSE_FAQ
}

const level = (id: number): Level => PUBSUB_LEVELS.find(l => l.id === id)!;
const act = <K extends ActivityType['kind']>(l: Level, _k: K) => l.activity as Extract<ActivityType, { kind: K }>;

const toQuiz = () => document.getElementById('ps-quiz')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

function Practice({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  return <Section label="Practice" title={title} intro={intro}>{children}</Section>;
}

const L12 = level(12);
const L13 = level(13);
const L14 = level(14);

export const PARTS: { id: string; title: string; blurb: string }[] = [
  { id: 'start', title: 'Start here', blurb: 'The idea, with no jargon, and why people invented it.' },
  { id: 'pieces', title: 'The pieces', blurb: 'The five words, the topic address, and where they are stored.' },
  { id: 'machine', title: 'The machine', blurb: 'How one event travels, what one delivery does, and the extras.' },
  { id: 'cases', title: 'Real cases', blurb: 'A real signing, the real feature built on it, and one still on paper.' },
  { id: 'practice', title: 'Practice', blurb: 'Make it break, then go and see it in the real app.' },
];

export const MODULES: ModuleDef[] = [
  {
    id: 'kid', part: 'start', icon: '🧒', title: 'Like I\'m 5', minutes: 10,
    blurb: 'A town noticeboard, mapped piece by piece to the real names.',
    content: <Kid />,
  },
  {
    id: 'history', part: 'start', icon: '📜', title: 'Where it came from', minutes: 8,
    blurb: 'Direct calls, queues, topics, webhooks: what each one fixed.',
    content: <History />,
  },
  {
    id: 'pieces', part: 'pieces', icon: '📣', title: 'The five pieces and the address', minutes: 15,
    blurb: 'Topic, event, subscriber, delivery, handler, and the five-slot topic name.',
    content: (
      <>
        <LevelLesson level={L12} />
        <Practice
          title="Who hears this topic?"
          intro={<p>Each round shows a subscriber's pattern. Tick every topic it would receive. This is the skill you need to read any subscriber row.</p>}
        >
          <TopicMatchGame activity={act(L12, 'topicmatch')} onComplete={toQuiz} />
        </Practice>
      </>
    ),
    quiz: L12, faq: 12,
  },
  {
    id: 'stored', part: 'pieces', icon: '🗄️', title: 'Where it lives: Lists and names', minutes: 10,
    blurb: 'Topics and subscribers are List items; events and deliveries are tables. Why names are API.',
    content: (
      <>
        <StoredSection />
        <NamesSection />
      </>
    ),
  },
  {
    id: 'pipeline', part: 'machine', icon: '🔀', title: 'The pipeline, end to end', minutes: 10,
    blurb: 'Click through the real diagram: emit, Postgres, relay, Kafka, executor, delivery.',
    content: <PipelineSection />,
  },
  {
    id: 'delivery', part: 'machine', icon: '🧪', title: 'Inside one delivery', minutes: 10,
    blurb: 'The seven steps of executeSubscriber, with a simulator to break each one.',
    content: <SimulatorSection />,
  },
  {
    id: 'chains', part: 'machine', icon: '⛓️', title: 'Payloads, chains and publishing', minutes: 15,
    blurb: 'Data shapes, merge tags, subtopic chains with loop protection, and /pubsub/v1/publish.',
    content: (
      <>
        <PayloadsSection />
        <ChainsSection />
        <PublishSection />
      </>
    ),
  },
  {
    id: 'signing', part: 'cases', icon: '🎬', title: 'One signing, animated', minutes: 12,
    blurb: 'A real agreement signing travels through the real code, hop by hop.',
    content: <SigningWalk />,
  },
  {
    id: 'case', part: 'cases', icon: '🎯', title: 'Case study: Lead → Converted', minutes: 20,
    blurb: 'The real feature built on that signing (PR #2114), its guards, and a case game.',
    content: (
      <>
        <LevelLesson level={L13} />
        <Practice
          title="Fire a signing and watch every subscriber decide"
          intro={<p>You are the caller of the stage engine. Then work out, lead by lead, why some moved and others did not.</p>}
        >
          <SigningCaseGame activity={act(L13, 'signingcase')} onComplete={toQuiz} />
        </Practice>
      </>
    ),
    quiz: L13, faq: 13,
  },
  {
    id: 'bulk', part: 'cases', icon: '✉️', title: 'Case study: bulk emails (planned)', minutes: 10,
    blurb: 'A design that is only on paper: practise reviewing it for reuse and failure.',
    content: <BulkEmailWalk />,
  },
  {
    id: 'failure', part: 'practice', icon: '💥', title: 'When it breaks: build the pipeline', minutes: 20,
    blurb: 'Order the real steps, then survive "what happens if" failure scenarios.',
    content: (
      <>
        <LevelLesson level={L14} />
        <Practice
          title="Build the pipeline"
          intro={<p>Put the real steps in order, leave the decoys out, then survive five "what happens if" scenarios.</p>}
        >
          <PipelineGame activity={act(L14, 'pipeline')} onComplete={toQuiz} completeLabel="Go to the quiz →" />
        </Practice>
      </>
    ),
    quiz: L14,
  },
  {
    id: 'seeit', part: 'practice', icon: '🔭', title: 'See it in Synapse', minutes: 25,
    blurb: 'Every Admin → PubSub tab, SQL to check each guard, and a local test of the lead flow.',
    content: (
      <>
        <SeeIt />
        <RulesSection />
        <Callout kind="tip" title="Done?">
          Flag this module "done" below. Anything that felt shaky is one click away in the module list on the left.
        </Callout>
      </>
    ),
  },
];

export const MODULE_IDS = MODULES.map(m => m.id);

// Old links keep working: the six PubSub school session ids, and Deep Dives → PubSub.
export const MODULE_ALIASES: Record<string, string> = { game: 'failure', pubsub: 'pipeline' };

export function resolveModuleId(raw: string | undefined): string | null {
  if (!raw) return null;
  const id = MODULE_ALIASES[raw] ?? raw;
  return MODULE_IDS.includes(id) ? id : null;
}
