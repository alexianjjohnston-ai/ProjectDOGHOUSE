import type { ReactElement } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ORIGINALS } from '@dh/shared';
import { OriginalCard } from '../components/Cards';
import { CoinflipGame, DiceGame, KenoGame, LimboGame, MinesGame, PlinkoGame, WheelGame } from '../games/OriginalGames';

const GAMES: Record<string, () => ReactElement> = {
  dice: DiceGame, limbo: LimboGame, plinko: PlinkoGame, mines: MinesGame, keno: KenoGame, wheel: WheelGame, coinflip: CoinflipGame,
};

export function Originals() {
  return (
    <div className="page">
      <h1>Originals</h1>
      <p className="muted">House games with a 1% edge (99% RTP). Every result can be verified on the Fairness page.</p>
      <div className="card-grid">
        {ORIGINALS.map((o) => <OriginalCard key={o.id} id={o.id} name={o.name} />)}
      </div>
    </div>
  );
}

export function OriginalPlay() {
  const { game = '' } = useParams();
  const meta = ORIGINALS.find((o) => o.id === game);
  const Game = GAMES[game];
  if (!meta || !Game) return <div className="page"><p>Unknown game. <Link to="/originals">See all originals</Link></p></div>;
  return (
    <div className="page">
      <div className="slot-head">
        <div>
          <h1>{meta.name}</h1>
          <p className="muted">{meta.blurb}</p>
        </div>
        <div className="tag-row"><span className="tag">RTP 99%</span><Link className="tag" to="/fairness">Provably fair</Link></div>
      </div>
      <Game />
    </div>
  );
}
