import type { Outcome, ReaderSet } from '../data/reader.ts';
import { Plot } from '../ui/Plot.tsx';
import { AnswerMark, AnswerShape } from './AnswerMark.tsx';
import css from './RateScores.module.css';
import { verdict } from './rateWords.ts';
import { share } from '../page/scale.ts';

export type Chosen = { set: number; question: number };
type Props = { sets: ReaderSet[]; chosen: Chosen; onChoose: (to: Chosen) => void };

export function RateScores({ sets, chosen, onChoose }: Props) {
  return (
    <section className={css.scores}>
      <h2 className={css.title}>Three tests, 20 questions each</h2>
      <Legend />
      {sets.map((set, index) => (
        <Score
          key={set.company}
          set={set}
          chosen={index === chosen.set ? chosen.question : null}
          onChoose={(question) => onChoose({ set: index, question })}
        />
      ))}
      <p className={css.note}>
        What a peak costs is written in the power company&rsquo;s rate sheet. The reader finds it
        and shows the line. Each test uses a company it hadn&rsquo;t seen, and was run once. It was
        improved after the first two, so these are three versions. Lubbock&rsquo;s sheet was the
        easiest, clean text and not a scan, so its score says little about scanned tables. Read the
        line before you use an answer. None of this feeds the evening call.
      </p>
    </section>
  );
}

const outcomes: [Outcome, string][] = [
  ['right', 'Right'],
  ['missed', 'Left blank'],
  ['wrong', 'Wrong'],
];

function Legend() {
  return (
    <ul className={css.legend}>
      {outcomes.map(([outcome, name]) => (
        <li key={outcome}>
          <AnswerMark outcome={outcome} />
          {name}
        </li>
      ))}
    </ul>
  );
}

type ScoreProps = {
  set: ReaderSet;
  chosen: number | null;
  onChoose: (question: number) => void;
};

function Score({ set: { company, questions }, chosen, onChoose }: ScoreProps) {
  const count = questions.length;
  const right = questions.filter(({ outcome }) => outcome === 'right').length;
  const asked = questions[chosen ?? 0];
  return (
    <div className={css.score}>
      <span>{company}</span>
      <span className={css.count}>{right} right</span>
      <div className={css.answers}>
        <Plot
          label={`Question to ${company}`}
          text={asked ? `${asked.question} ${asked.said ?? 'No answer'}. ${verdict(asked)}` : ''}
          count={count}
          chosen={chosen ?? 0}
          first={1}
          onChoose={onChoose}
        >
          <svg className={css.canvas} aria-hidden="true">
            {chosen !== null && (
              <rect
                className={css.chosen}
                x={share(chosen / count)}
                width={share(1 / count)}
                height="100%"
                rx="4"
              />
            )}
            {questions.map(({ question, outcome }, index) => (
              <svg key={question} x={share((index + 0.5) / count)} y="50%" overflow="visible">
                <AnswerShape outcome={outcome} />
              </svg>
            ))}
          </svg>
        </Plot>
      </div>
    </div>
  );
}
