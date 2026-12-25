import { Suspense, use, useState } from 'react';
import { loadReader } from '../data/load.ts';
import type { ReaderSet } from '../data/reader.ts';
import { Badge } from '../ui/Badge.tsx';
import { Headline } from '../ui/Headline.tsx';
import { AnswerMark } from './AnswerMark.tsx';
import { Excerpt } from './Excerpt.tsx';
import css from './Rates.module.css';
import { RateScores, type Chosen } from './RateScores.tsx';
import { verdict } from './rateWords.ts';

export function Rates() {
  return (
    <Suspense>
      <Reader />
    </Suspense>
  );
}

function Reader() {
  const sets = use(loadReader());
  // The newest set, and its price of a peak for a site on the high-voltage grid.
  const [chosen, setChosen] = useState<Chosen>({ set: (sets?.length ?? 1) - 1, question: 1 });
  const set = sets?.[chosen.set];
  if (!sets || !set) return <p>The answers didn&rsquo;t load. Reload to try again.</p>;
  return <Answers sets={sets} set={set} chosen={chosen} onChoose={setChosen} />;
}

type Props = { sets: ReaderSet[]; set: ReaderSet; chosen: Chosen; onChoose: (to: Chosen) => void };

function Answers({ sets, set, chosen, onChoose }: Props) {
  const asked = set.questions[chosen.question];
  if (!asked) return null;
  const [amount, unit] = (asked.said ?? 'No answer').split(/ (?=per )/);
  return (
    <div className={css.rates}>
      <section className={css.answer} aria-live="polite">
        <div className={css.label}>
          <Badge>Test</Badge>
          <span>A model reads the rate sheet</span>
        </div>
        <p className={css.question}>{asked.question}</p>
        <Headline then={unit ?? '\u00a0'}>{amount}</Headline>
        <p className={css.verdict}>
          <AnswerMark outcome={asked.outcome} />
          {verdict(asked)}
        </p>
      </section>
      <Excerpt asked={asked} set={set} />
      <RateScores sets={sets} chosen={chosen} onChoose={onChoose} />
    </div>
  );
}
