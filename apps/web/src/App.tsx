import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Account, MyBets, Responsible } from './pages/Account';
import { Admin } from './pages/Admin';
import { Fairness } from './pages/Fairness';
import { Home } from './pages/Home';
import { OriginalPlay, Originals } from './pages/Originals';
import { SlotPlay } from './pages/SlotPlay';
import { Slots } from './pages/Slots';

export function App() {
  const { pathname } = useLocation();
  useEffect(() => window.scrollTo(0, 0), [pathname]);
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/slots" element={<Slots />} />
        <Route path="/slots/:slug" element={<SlotPlay />} />
        <Route path="/originals" element={<Originals />} />
        <Route path="/originals/:game" element={<OriginalPlay />} />
        <Route path="/fairness" element={<Fairness />} />
        <Route path="/bets" element={<MyBets />} />
        <Route path="/account" element={<Account />} />
        <Route path="/responsible" element={<Responsible />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<div className="page"><h1>Page not found</h1></div>} />
      </Routes>
    </Layout>
  );
}
