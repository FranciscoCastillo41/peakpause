import type { ReaderLine, ReaderQuestion, ReaderSet } from '../data/reader.ts';
import css from './Excerpt.module.css';

type Props = { asked: ReaderQuestion; set: ReaderSet };

export function Excerpt({
  asked: { lines, page, heading, outcome },
  set: { company, url },
}: Props) {
  return (
    <figure className={css.excerpt}>
      <figcaption className={css.source}>
        <a href={page ? `${url}#page=${page}` : url}>
          {company}
          {page ? `, page ${page}` : ''}
        </a>
        {outcome === 'missed' && ' The line it should have found'}
        {heading && ` Column: ${heading}`}
      </figcaption>
      <div className={css.paper}>
        {lines ? (
          lines.map((line) => <Line key={line.text} {...line} />)
        ) : (
          <p>It pointed at no line, because the document has no answer to this.</p>
        )}
      </div>
    </figure>
  );
}

function Line({ text, proof, value }: ReaderLine) {
  if (!proof) return <p>{text}</p>;
  const at = value ? text.indexOf(value) : -1;
  if (!value || at < 0) return <p className={css.proof}>{text}</p>;
  return (
    <p className={css.proof}>
      {text.slice(0, at)}
      <mark className={css.value}>{value}</mark>
      {text.slice(at + value.length)}
    </p>
  );
}
