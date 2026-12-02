import { useEffect, useState, type ReactNode } from 'react';
import {
  diceChance, diceMultiplier, formatMoney, KENO_NUMBERS, kenoTable, MINES_TILES, minesMultiplier, plinkoTable,
  WHEEL_SEGMENTS, wheelTable, RTP, type Risk,
} from '@dh/shared';
import { get, post } from '../api';
import { useSession } from '../store';
import { BetPanel, SeedFooter, Segmented } from '../components/BetPanel';

const RISKS: Risk[] = ['low', 'medium', 'high'];

function useBet() {
  const s = useSession();
  const [amount, setAmount] = useState('1.00');
  const [last, setLast] = useState<{ hash: string; nonce: string } | null>(null);
  async function bet<T = any>(game: string, params: object): Promise<{ result: T; bet: any }> {
    const r = await post(`/games/${game}/bet`, { amount, params });
    setLast({ hash: r.bet.serverSeedHash, nonce: r.bet.nonce });
    s.setBalance(r.balance);
    const payout = BigInt(r.bet.payout);
    if (payout > 0n) s.toast(`Won ${formatMoney(payout)} (${Number(r.bet.multiplier).toFixed(2)}×)`);
    return r;
  }
  return { amount, setAmount, bet, footer: <SeedFooter hash={last?.hash} nonce={last?.nonce} /> };
}

function GameLayout({ panel, children }: { panel: ReactNode; children: ReactNode }) {
  return (
    <div className="game-layout">
      <div className="game-side">{panel}</div>
      <div className="game-stage">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------- Dice
export function DiceGame() {
  const b = useBet();
  const [target, setTarget] = useState(50);
  const [direction, setDirection] = useState<'over' | 'under'>('under');
  const [roll, setRoll] = useState<{ value: number; win: boolean } | null>(null);
  const p = { target, direction };
  const valid = diceChance(p) >= 0.01 && diceChance(p) <= 98;
  return (
    <GameLayout
      panel={
        <BetPanel amount={b.amount} setAmount={b.setAmount} disabled={!valid} footer={b.footer}
          onBet={async () => {
            const r = await b.bet<{ roll: number; win: boolean }>('dice', p);
            setRoll({ value: r.result.roll, win: r.result.win });
          }}>
          <Segmented label="Roll" value={direction} options={['under', 'over'] as const} onChange={setDirection} />
          <div className="stat-row">
            <div><span>Multiplier</span><strong>{valid ? diceMultiplier(p).toFixed(4) : '—'}×</strong></div>
            <div><span>Win chance</span><strong>{diceChance(p).toFixed(2)}%</strong></div>
          </div>
        </BetPanel>
      }>
      <div className="dice-stage">
        <div className={`dice-result ${roll ? (roll.win ? 'pos' : 'neg') : ''}`}>{roll ? roll.value.toFixed(2) : '50.00'}</div>
        <div className="dice-track">
          <div className={`dice-fill ${direction}`} style={{ ['--t' as string]: `${target}%` }} />
          {roll && <div className="dice-marker" style={{ left: `${roll.value}%` }} />}
          <input type="range" min={2} max={98} step={1} value={target} onChange={(e) => setTarget(Number(e.target.value))} aria-label="Target" />
        </div>
        <div className="dice-scale"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
        <p className="muted">Roll {direction} {target.toFixed(2)} to win.</p>
      </div>
    </GameLayout>
  );
}

// ---------------------------------------------------------------- Limbo
export function LimboGame() {
  const b = useBet();
  const [target, setTarget] = useState('2.00');
  const [res, setRes] = useState<{ result: number; win: boolean } | null>(null);
  const t = Number(target);
  const valid = t >= 1.01 && t <= 1_000_000;
  return (
    <GameLayout
      panel={
        <BetPanel amount={b.amount} setAmount={b.setAmount} disabled={!valid} footer={b.footer}
          onBet={async () => setRes((await b.bet<{ result: number; win: boolean }>('limbo', { target: t })).result)}>
          <label className="field">
            <span>Target multiplier</span>
            <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
          </label>
          <div className="stat-row"><div><span>Win chance</span><strong>{valid ? ((RTP / t) * 100).toFixed(4) : '—'}%</strong></div></div>
        </BetPanel>
      }>
      <div className="big-number-stage">
        <div className={`big-number ${res ? (res.win ? 'pos' : 'neg') : ''}`}>{res ? res.result.toFixed(2) : '1.00'}×</div>
        <p className="muted">Win if the result reaches {valid ? t.toFixed(2) : '?'}×</p>
      </div>
    </GameLayout>
  );
}

// ---------------------------------------------------------------- Coinflip
export function CoinflipGame() {
  const b = useBet();
  const [side, setSide] = useState<'heads' | 'tails'>('heads');
  const [res, setRes] = useState<{ outcome: string; win: boolean } | null>(null);
  const [flipping, setFlipping] = useState(false);
  return (
    <GameLayout
      panel={
        <BetPanel amount={b.amount} setAmount={b.setAmount} footer={b.footer} label="Flip"
          onBet={async () => {
            setFlipping(true);
            try {
              const r = await b.bet<{ outcome: string; win: boolean }>('coinflip', { side });
              await new Promise((x) => setTimeout(x, 500));
              setRes(r.result);
            } finally {
              setFlipping(false);
            }
          }}>
          <Segmented label="Side" value={side} options={['heads', 'tails'] as const} onChange={setSide} />
          <div className="stat-row"><div><span>Multiplier</span><strong>{(RTP * 2).toFixed(2)}×</strong></div></div>
        </BetPanel>
      }>
      <div className="big-number-stage">
        <div className={`coin ${flipping ? 'flipping' : ''} ${res?.outcome ?? 'heads'}`}>{res?.outcome === 'tails' ? 'T' : 'H'}</div>
        {res && <p className={res.win ? 'pos' : 'neg'}>{res.outcome.toUpperCase()} — {res.win ? 'you win' : 'no luck'}</p>}
      </div>
    </GameLayout>
  );
}

// ---------------------------------------------------------------- Plinko
export function PlinkoGame() {
  const b = useBet();
  const [rows, setRows] = useState(12);
  const [risk, setRisk] = useState<Risk>('medium');
  const [balls, setBalls] = useState<{ id: number; path: ('L' | 'R')[]; step: number }[]>([]);
  const [hit, setHit] = useState<number | null>(null);
  const table = plinkoTable(rows, risk);

  async function drop() {
    const r = await b.bet<{ path: ('L' | 'R')[]; bucket: number }>('plinko', { rows, risk });
    const id = Date.now();
    setBalls((bs) => [...bs, { id, path: r.result.path, step: 0 }]);
    for (let i = 1; i <= rows; i++) {
      await new Promise((x) => setTimeout(x, 70));
      setBalls((bs) => bs.map((ball) => (ball.id === id ? { ...ball, step: i } : ball)));
    }
    setHit(r.result.bucket);
    setTimeout(() => setBalls((bs) => bs.filter((ball) => ball.id !== id)), 400);
  }

  return (
    <GameLayout
      panel={
        <BetPanel amount={b.amount} setAmount={b.setAmount} onBet={drop} label="Drop ball" footer={b.footer}>
          <Segmented label="Risk" value={risk} options={RISKS} onChange={setRisk} />
          <Segmented label="Rows" value={rows} options={[8, 10, 12, 14, 16] as const} onChange={setRows} />
        </BetPanel>
      }>
      <div className="plinko">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="peg-row">
            {Array.from({ length: r + 3 }, (_, i) => <span key={i} className="peg" />)}
          </div>
        ))}
        {balls.map((ball) => {
          const rights = ball.path.slice(0, ball.step).filter((d) => d === 'R').length;
          const x = 50 + ((rights - ball.step / 2) / (rows + 2)) * 100;
          const y = (ball.step / (rows + 1)) * 100;
          return <span key={ball.id} className="ball" style={{ left: `${x}%`, top: `${y}%` }} />;
        })}
        <div className="buckets">
          {table.map((m, i) => (
            <span key={i} className={`bucket ${hit === i ? 'hit' : ''}`} style={{ ['--heat' as string]: Math.min(1, Math.log10(Math.max(m, 0.1) + 1) / 2) }}>
              {m >= 100 ? m.toFixed(0) : m.toFixed(1)}
            </span>
          ))}
        </div>
      </div>
    </GameLayout>
  );
}

// ---------------------------------------------------------------- Keno
export function KenoGame() {
  const b = useBet();
  const [risk, setRisk] = useState<Risk>('medium');
  const [picks, setPicks] = useState<number[]>([]);
  const [drawn, setDrawn] = useState<number[]>([]);
  const toggle = (n: number) =>
    setPicks((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length < 10 ? [...p, n] : p));
  const table = picks.length ? kenoTable(picks.length, risk) : [];
  return (
    <GameLayout
      panel={
        <BetPanel amount={b.amount} setAmount={b.setAmount} disabled={picks.length === 0} footer={b.footer}
          onBet={async () => {
            setDrawn([]);
            const r = await b.bet<{ drawn: number[] }>('keno', { picks, risk });
            for (const n of r.result.drawn) {
              setDrawn((d) => [...d, n]);
              await new Promise((x) => setTimeout(x, 60));
            }
          }}>
          <Segmented label="Risk" value={risk} options={RISKS} onChange={setRisk} />
          <div className="chip-row">
            <button type="button" className="chip" onClick={() => setPicks(Array.from({ length: 40 }, (_, i) => i + 1).sort(() => Math.random() - 0.5).slice(0, 10))}>Auto pick</button>
            <button type="button" className="chip" onClick={() => setPicks([])}>Clear</button>
          </div>
        </BetPanel>
      }>
      <div className="keno-board">
        {Array.from({ length: KENO_NUMBERS }, (_, i) => i + 1).map((n) => {
          const picked = picks.includes(n);
          const isDrawn = drawn.includes(n);
          return (
            <button key={n} className={`keno-cell ${picked ? 'picked' : ''} ${isDrawn ? 'drawn' : ''} ${picked && isDrawn ? 'hit' : ''}`} onClick={() => toggle(n)}>
              {n}
            </button>
          );
        })}
      </div>
      {table.length > 0 && (
        <div className="keno-pays">
          {table.map((m, h) => (
            <span key={h} className={m > 0 ? 'pays' : ''}>{h} hits<br /><strong>{m.toFixed(2)}×</strong></span>
          ))}
        </div>
      )}
    </GameLayout>
  );
}

// ---------------------------------------------------------------- Wheel
export function WheelGame() {
  const b = useBet();
  const [risk, setRisk] = useState<Risk>('low');
  const [segments, setSegments] = useState<number>(20);
  const [angle, setAngle] = useState(0);
  const [landed, setLanded] = useState<number | null>(null);
  const table = wheelTable(segments, risk);
  const colors = (m: number) => (m === 0 ? '#2a3350' : m < 1.5 ? '#3b82f6' : m < 2 ? '#22c55e' : m < 5 ? '#eab308' : '#ef4444');
  const step = 360 / segments;
  const gradient = table.map((m, i) => `${colors(m)} ${i * step}deg ${(i + 1) * step}deg`).join(', ');
  return (
    <GameLayout
      panel={
        <BetPanel amount={b.amount} setAmount={b.setAmount} label="Spin" footer={b.footer}
          onBet={async () => {
            setLanded(null);
            const r = await b.bet<{ segment: number }>('wheel', { segments, risk });
            const target = 360 * 5 - (r.result.segment + 0.5) * step;
            setAngle((a) => a - (a % 360) + 360 + target);
            await new Promise((x) => setTimeout(x, 1600));
            setLanded(r.result.segment);
          }}>
          <Segmented label="Risk" value={risk} options={RISKS} onChange={setRisk} />
          <Segmented label="Segments" value={segments} options={WHEEL_SEGMENTS} onChange={setSegments} />
        </BetPanel>
      }>
      <div className="wheel-stage">
        <div className="wheel-pointer" />
        <div className="wheel" style={{ background: `conic-gradient(${gradient})`, transform: `rotate(${angle}deg)` }} />
        <div className="wheel-legend">
          {[...new Set(table)].sort((a, c) => a - c).map((m) => (
            <span key={m} className={landed !== null && table[landed] === m ? 'hit' : ''} style={{ borderColor: colors(m) }}>{m.toFixed(2)}×</span>
          ))}
        </div>
      </div>
    </GameLayout>
  );
}

// ---------------------------------------------------------------- Mines
interface MinesRound { id: string; mines: number; revealed: number[]; status: string; multiplier: number; nextMultiplier: number | null; mines_positions?: number[] }

export function MinesGame() {
  const s = useSession();
  const [amount, setAmount] = useState('1.00');
  const [mineCount, setMineCount] = useState(3);
  const [round, setRound] = useState<(MinesRound & { mines?: number | number[] }) | null>(null);
  const [board, setBoard] = useState<{ mines: number[]; revealed: number[] } | null>(null);
  const [seed, setSeed] = useState<{ hash: string; nonce: string } | null>(null);
  const active = round?.status === 'active';

  useEffect(() => {
    if (s.user) get('/games/mines/active').then((r) => r.round && setRound(r.round));
  }, [s.user]);

  async function start() {
    const r = await post('/games/mines/start', { amount, mines: mineCount });
    setBoard(null);
    setRound(r.round);
    setSeed({ hash: r.serverSeedHash, nonce: r.nonce });
    s.setBalance(r.balance);
  }
  async function reveal(tile: number) {
    if (!active || round!.revealed.includes(tile)) return;
    try {
      const r = await post('/games/mines/reveal', { tile });
      setRound(r.round);
      if (r.round.status !== 'active') {
        setBoard({ mines: r.round.mines, revealed: r.round.revealed });
        if (r.hit) s.toast('Boom! You hit a mine.', 'err');
        else {
          s.toast(`Cleared the board: ${formatMoney(r.payout)}`);
          s.setBalance(r.balance);
        }
      }
    } catch (e) {
      s.toast((e as Error).message, 'err');
    }
  }
  async function cashout() {
    const r = await post('/games/mines/cashout');
    setRound(r.round);
    setBoard({ mines: r.round.mines, revealed: r.round.revealed });
    s.setBalance(r.balance);
    s.toast(`Cashed out ${formatMoney(r.payout)}`);
  }

  const revealed = round?.revealed ?? [];
  return (
    <GameLayout
      panel={
        active ? (
          <div className="bet-panel">
            <div className="stat-row">
              <div><span>Current</span><strong>{round!.multiplier.toFixed(4)}×</strong></div>
              <div><span>Next tile</span><strong>{round!.nextMultiplier?.toFixed(4) ?? '—'}×</strong></div>
            </div>
            <button className="btn btn-green btn-block btn-bet" disabled={revealed.length === 0} onClick={() => void cashout().catch((e) => s.toast(e.message, 'err'))}>
              Cash out
            </button>
            <SeedFooter hash={seed?.hash} nonce={seed?.nonce} />
          </div>
        ) : (
          <BetPanel amount={amount} setAmount={setAmount} onBet={start} label="Start game" footer={<SeedFooter hash={seed?.hash} nonce={seed?.nonce} />}>
            <label className="field">
              <span>Mines</span>
              <select value={mineCount} onChange={(e) => setMineCount(Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <div className="stat-row"><div><span>First gem pays</span><strong>{minesMultiplier(mineCount, 1).toFixed(4)}×</strong></div></div>
          </BetPanel>
        )
      }>
      <div className="mines-board">
        {Array.from({ length: MINES_TILES }, (_, i) => {
          const isMine = board?.mines.includes(i);
          const open = revealed.includes(i);
          const cls = open ? (isMine ? 'mine boom' : 'gem') : board ? (isMine ? 'mine dim' : 'gem dim') : '';
          return (
            <button key={i} className={`mine-tile ${cls}`} disabled={!active || open} onClick={() => void reveal(i)} aria-label={`Tile ${i + 1}`}>
              {open || board ? (isMine ? '💣' : '💎') : ''}
            </button>
          );
        })}
      </div>
    </GameLayout>
  );
}
