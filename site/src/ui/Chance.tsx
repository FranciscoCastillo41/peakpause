import css from './Chance.module.css';

const positions = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

type Props = { chance: number };

export function Chance({ chance }: Props) {
  const inTen = Math.round(chance * 10);
  const words = inTen === 0 ? 'Less than 1 in 10' : `About ${inTen} in 10`;
  return (
    <div className={css.chance}>
      <p>
        {words} ({Math.round(chance * 100)}%)
      </p>
      <svg
        className={css.dots}
        viewBox="0 0 160 16"
        preserveAspectRatio="xMinYMid"
        aria-hidden="true"
      >
        {positions.map((position) => (
          <circle
            key={position}
            className={position < inTen ? css.filled : css.dot}
            cx={position * 16 + 8}
            cy={8}
            r={5}
          />
        ))}
      </svg>
    </div>
  );
}
