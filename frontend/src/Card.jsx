const SYM = { H: '♥', D: '♦', C: '♣', S: '♠' };

export default function Card({ card, onClick, disabled, playable }) {
  if (!card) return <div className="card back" />;
  const red = card.suit === 'H' || card.suit === 'D';
  const cls = ['card', red ? 'red' : '', card.rank === 'W' ? 'wild' : '', playable ? 'playable' : '', disabled ? 'disabled' : ''].join(' ');
  return (
    <button className={cls} onClick={onClick} disabled={disabled}>
      {card.rank === 'W' ? (
        <span className="wildtxt">JOLLY</span>
      ) : (
        <>
          <span className="rank">{card.rank}</span>
          <span className="suit">{SYM[card.suit]}</span>
        </>
      )}
    </button>
  );
}

export const suitSymbol = (s) => SYM[s];
