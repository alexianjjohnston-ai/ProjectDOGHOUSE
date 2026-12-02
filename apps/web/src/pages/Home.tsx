import { Link } from 'react-router-dom';
import { ORIGINALS } from '@dh/shared';
import { BRAND } from '../brand';
import { useSession } from '../store';
import { LiveWins, OriginalCard, SlotCard, useSlots, type SlotSummary } from '../components/Cards';

function Row({ title, to, slots }: { title: string; to: string; slots: SlotSummary[] }) {
  return (
    <section>
      <div className="section-head">
        <h2>{title}</h2>
        <Link to={to} className="see-all">See all</Link>
      </div>
      <div className="card-row">
        {slots.map((s) => <SlotCard key={s.slug} s={s} />)}
      </div>
    </section>
  );
}

export function Home() {
  const s = useSession();
  const slots = useSlots();
  return (
    <div className="page">
      <div className="hero-grid">
        <div className="hero hero-a">
          <p className="eyebrow">{s.user ? `Welcome back, ${s.user.username}` : `Welcome to ${BRAND.name}`}</p>
          <h1>Find the gems. Dodge the mines.</h1>
          <p>Every round is provably fair: check any result yourself from the seeds.</p>
          <Link to="/originals/mines" className="btn btn-blue">Play Mines</Link>
        </div>
        <div className="hero hero-b">
          <p className="eyebrow">House studio</p>
          <h1>100 original slots</h1>
          <p>Paylines, ways and tumbling pay-anywhere reels, from cosy to extreme.</p>
          <Link to="/slots" className="btn btn-green">Browse slots</Link>
        </div>
      </div>

      <LiveWins />

      <section>
        <div className="section-head">
          <h2>Originals</h2>
          <Link to="/originals" className="see-all">See all</Link>
        </div>
        <div className="card-row">
          {ORIGINALS.map((o) => <OriginalCard key={o.id} id={o.id} name={o.name} />)}
        </div>
      </section>

      {slots && (
        <>
          <Row title="Featured slots" to="/slots" slots={slots.slice(0, 14)} />
          <Row title="Tumbling reels" to="/slots?mode=cluster" slots={slots.filter((x) => x.mode === 'cluster').slice(0, 14)} />
          <Row title="Extreme volatility" to="/slots?vol=extreme" slots={slots.filter((x) => x.volatility === 'extreme').slice(0, 14)} />
          <Row title="Classic three-reel" to="/slots?layout=3x3" slots={slots.filter((x) => x.reels === 3).slice(0, 14)} />
        </>
      )}
    </div>
  );
}
