import { useEffect, useState } from 'react';
import { formatMoney } from '@dh/shared';
import { get, post } from '../api';
import { useSession } from '../store';
import { gameLabel, useSlots } from '../components/Cards';

export function Admin() {
  const s = useSession();
  const slots = useSlots();
  const [stats, setStats] = useState<any>(null);
  const [wds, setWds] = useState<any[]>([]);
  const [kyc, setKyc] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);

  const load = async () => {
    const [a, b, c, d] = await Promise.all([get('/admin/stats'), get('/admin/withdrawals'), get('/admin/kyc'), get('/admin/audit')]);
    setStats(a);
    setWds(b.withdrawals);
    setKyc(c.users);
    setAudit(d.entries);
  };
  useEffect(() => {
    if (s.user?.role === 'admin') void load();
  }, [s.user]);
  if (s.user?.role !== 'admin') return <div className="page"><p>Admins only.</p></div>;

  const act = (fn: () => Promise<unknown>) => async () => {
    try {
      await fn();
      await load();
    } catch (e) {
      s.toast((e as Error).message, 'err');
    }
  };
  const totals = stats?.last30Days.reduce(
    (t: any, r: any) => ({ wagered: t.wagered + BigInt(r.wagered), ggr: t.ggr + BigInt(r.ggr), bets: t.bets + BigInt(r.bets) }),
    { wagered: 0n, ggr: 0n, bets: 0n },
  );

  return (
    <div className="page">
      <h1>Admin</h1>
      {totals && (
        <div className="stat-tiles">
          <div className="panel tile"><span>Players</span><strong>{stats.users}</strong></div>
          <div className="panel tile"><span>Bets (30d)</span><strong>{totals.bets.toString()}</strong></div>
          <div className="panel tile"><span>Wagered (30d)</span><strong>{formatMoney(totals.wagered)}</strong></div>
          <div className="panel tile"><span>Gross gaming revenue (30d)</span><strong>{formatMoney(totals.ggr)}</strong></div>
        </div>
      )}

      <div className="panel">
        <h2>Pending withdrawals</h2>
        {wds.length === 0 ? <p className="muted">Nothing pending.</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>User</th><th>KYC</th><th>Amount</th><th>Destination</th><th>Requested</th><th></th></tr></thead>
            <tbody>
              {wds.map((w) => (
                <tr key={w.id}>
                  <td>{w.username}</td><td>{w.kyc_status}</td><td className="money">{formatMoney(w.amount)}</td>
                  <td className="mono small">{w.destination}</td><td>{new Date(w.created_at).toLocaleString()}</td>
                  <td>
                    <button className="btn btn-green" onClick={act(() => post(`/admin/withdrawals/${w.id}/approve`))}>Approve</button>{' '}
                    <button className="btn btn-ghost danger" onClick={act(() => post(`/admin/withdrawals/${w.id}/reject`, { note: prompt('Reason for rejection?') ?? '' }))}>Reject</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>

      <div className="panel">
        <h2>Identity checks</h2>
        {kyc.length === 0 ? <p className="muted">No pending checks.</p> : kyc.map((u) => (
          <div key={u.id} className="row-line">
            <span>{u.username}</span><span className="muted">{u.email ?? 'no email'}</span>
            <span>
              <button className="btn btn-green" onClick={act(() => post(`/admin/users/${u.id}/kyc`, { status: 'verified' }))}>Verify</button>{' '}
              <button className="btn btn-ghost danger" onClick={act(() => post(`/admin/users/${u.id}/kyc`, { status: 'rejected' }))}>Reject</button>
            </span>
          </div>
        ))}
      </div>

      {stats && (
        <div className="panel">
          <h2>Games (30 days)</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Game</th><th>Bets</th><th>Wagered</th><th>Paid</th><th>GGR</th><th>Actual RTP</th></tr></thead>
            <tbody>
              {stats.last30Days.map((r: any) => (
                <tr key={r.game}>
                  <td>{gameLabel(r.game, slots)}</td><td>{r.bets}</td><td className="money">{formatMoney(r.wagered)}</td>
                  <td className="money">{formatMoney(r.paid)}</td><td className="money">{formatMoney(r.ggr)}</td>
                  <td>{((Number(r.paid) / Math.max(1, Number(r.wagered))) * 100).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
      )}

      <div className="panel">
        <h2>Audit log</h2>
        {audit.map((a) => (
          <div key={a.id} className="row-line small">
            <span>{new Date(a.created_at).toLocaleString()}</span><span>{a.actor ?? 'system'}</span><span>{a.action}</span><span className="muted">{a.target}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
