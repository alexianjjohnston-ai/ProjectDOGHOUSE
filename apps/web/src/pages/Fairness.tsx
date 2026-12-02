import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  createFloatStream, getSlot, hashServerSeed, minePositions, payScaleFor, playCoinflip, playDice, playKeno, playLimbo,
  playPlinko, playWheel, spinSlot, SLOTS,
} from '@dh/shared';
import { get, post } from '../api';
import { useSession } from '../store';

const GAMES = ['dice', 'limbo', 'plinko', 'mines', 'keno', 'wheel', 'coinflip', 'slot'] as const;

/** Re-computes a result entirely in the browser with the same shared code the server uses. */
function verify(game: string, serverSeed: string, clientSeed: string, nonce: number, params: any, slug: string) {
  const next = createFloatStream(serverSeed, clientSeed, nonce);
  switch (game) {
    case 'dice': return playDice(next, params);
    case 'limbo': return playLimbo(next, params);
    case 'plinko': return playPlinko(next, params);
    case 'keno': return playKeno(next, params);
    case 'wheel': return playWheel(next, params);
    case 'coinflip': return playCoinflip(next, params);
    case 'mines': return { minePositions: minePositions(next, params.mines) };
    case 'slot': {
      const cfg = getSlot(slug);
      if (!cfg) throw new Error('unknown slot');
      const o = spinSlot(cfg, next, payScaleFor(slug));
      return { multiplier: o.multiplier, freeSpins: o.freeSpinsAwarded, baseGrid: o.base.steps[0]!.grid };
    }
  }
  throw new Error('unknown game');
}

const DEFAULT_PARAMS: Record<string, string> = {
  dice: '{"target": 50, "direction": "under"}',
  limbo: '{"target": 2}',
  plinko: '{"rows": 12, "risk": "medium"}',
  mines: '{"mines": 3}',
  keno: '{"picks": [1, 2, 3, 4, 5], "risk": "medium"}',
  wheel: '{"segments": 20, "risk": "low"}',
  coinflip: '{"side": "heads"}',
  slot: '{}',
};

export function Fairness() {
  const s = useSession();
  const [params] = useSearchParams();
  const [seeds, setSeeds] = useState<any>(null);
  const [newClient, setNewClient] = useState('');
  const [form, setForm] = useState({
    game: params.get('game') ?? 'dice',
    serverSeed: params.get('serverSeed') ?? '',
    clientSeed: params.get('clientSeed') ?? '',
    nonce: params.get('nonce') ?? '0',
    params: params.get('params') ?? DEFAULT_PARAMS.dice!,
    slug: params.get('slug') ?? SLOTS[0]!.slug,
  });

  const load = () => s.user && get('/fair').then(setSeeds);
  useEffect(() => {
    void load();
  }, [s.user]);

  async function rotate() {
    try {
      await post('/fair/rotate', newClient ? { clientSeed: newClient } : {});
      setNewClient('');
      await load();
      s.toast('Seeds rotated. The previous server seed is now revealed below.');
    } catch (e) {
      s.toast((e as Error).message, 'err');
    }
  }

  const output = useMemo(() => {
    if (!form.serverSeed || !form.clientSeed) return null;
    try {
      return JSON.stringify(verify(form.game, form.serverSeed, form.clientSeed, Number(form.nonce), JSON.parse(form.params), form.slug), null, 1);
    } catch (e) {
      return `Error: ${(e as Error).message}`;
    }
  }, [form]);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v, ...(k === 'game' ? { params: DEFAULT_PARAMS[v]! } : {}) }));

  return (
    <div className="page narrow">
      <h1>Provably fair</h1>
      <div className="panel prose">
        <p>
          Before you bet, we commit to a secret <strong>server seed</strong> by showing you its SHA-256 hash. You choose the{' '}
          <strong>client seed</strong>. Each bet uses the next <strong>nonce</strong> (0, 1, 2…).
        </p>
        <p>
          The result comes from <code>HMAC_SHA256(serverSeed, clientSeed:nonce:round)</code>, read 4 bytes at a time as numbers between 0 and 1.
          When you rotate seeds the old server seed is revealed, so you can check its hash matches and recompute every bet.
        </p>
      </div>

      {s.user && seeds && (
        <div className="panel">
          <h2>Your seeds</h2>
          <dl className="kv">
            <dt>Active server seed (hashed)</dt><dd className="mono">{seeds.active.serverSeedHash}</dd>
            <dt>Client seed</dt><dd className="mono">{seeds.active.clientSeed}</dd>
            <dt>Next nonce</dt><dd className="mono">{seeds.active.nonce}</dd>
          </dl>
          <div className="inline-form">
            <input placeholder="New client seed (optional)" value={newClient} onChange={(e) => setNewClient(e.target.value)} maxLength={64} />
            <button className="btn btn-blue" onClick={() => void rotate()}>Rotate seeds</button>
          </div>
          {seeds.previous.length > 0 && (
            <>
              <h3>Revealed seeds</h3>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Server seed</th><th>Client seed</th><th>Bets</th><th></th></tr></thead>
                  <tbody>
                    {seeds.previous.map((p: any) => (
                      <tr key={p.id}>
                        <td className="mono small">{p.server_seed}</td>
                        <td className="mono small">{p.client_seed}</td>
                        <td>{p.nonce}</td>
                        <td><button className="link" onClick={() => setForm((f) => ({ ...f, serverSeed: p.server_seed, clientSeed: p.client_seed, nonce: '0' }))}>Use</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      <div className="panel">
        <h2>Verify a result</h2>
        <div className="form grid2">
          <label>Game
            <select value={form.game} onChange={(e) => set('game', e.target.value)}>
              {GAMES.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          {form.game === 'slot' ? (
            <label>Slot
              <select value={form.slug} onChange={(e) => set('slug', e.target.value)}>
                {SLOTS.map((x) => <option key={x.slug} value={x.slug}>{x.name}</option>)}
              </select>
            </label>
          ) : (
            <label>Parameters (JSON)
              <input className="mono" value={form.params} onChange={(e) => set('params', e.target.value)} />
            </label>
          )}
          <label>Server seed (revealed)
            <input className="mono" value={form.serverSeed} onChange={(e) => set('serverSeed', e.target.value)} />
          </label>
          <label>Client seed
            <input className="mono" value={form.clientSeed} onChange={(e) => set('clientSeed', e.target.value)} />
          </label>
          <label>Nonce
            <input inputMode="numeric" value={form.nonce} onChange={(e) => set('nonce', e.target.value)} />
          </label>
          {form.serverSeed && (
            <label>SHA-256 of server seed
              <input className="mono" readOnly value={hashServerSeed(form.serverSeed)} />
            </label>
          )}
        </div>
        <pre className="verify-out">{output ?? 'Enter a revealed server seed and client seed to recompute the result.'}</pre>
      </div>
    </div>
  );
}
