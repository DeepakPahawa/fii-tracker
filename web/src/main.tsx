import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import EtfPage from './etf/EtfPage';
import StrategyPage from './etf/strategy/StrategyPage';
import VolumePage from './etf/strategy/VolumePage';
import BtstPage from './etf/strategy/BtstPage';
import EmaRsiPage from './etf/strategy/EmaRsiPage';

/** /etf (dev server, or a host with SPA fallback) and #/etf (static hosting such as GitHub Pages) both open the ETF tracker. */
const isEtfRoute = () => /\/etf\/?$/.test(window.location.pathname) || /^#\/etf\/?$/.test(window.location.hash);

const isStrategyRoute = () => /\/strategy\/?$/.test(window.location.pathname) || /^#\/strategy\/?$/.test(window.location.hash);

const isVolumeRoute = () => /\/volume\/?$/.test(window.location.pathname) || /^#\/volume\/?$/.test(window.location.hash);

const isBtstRoute = () => /\/btst\/?$/.test(window.location.pathname) || /^#\/btst\/?$/.test(window.location.hash);

const isEmaRsiRoute = () => /\/ema-rsi\/?$/.test(window.location.pathname) || /^#\/ema-rsi\/?$/.test(window.location.hash);

function Root() {
  const [emaRsi, setEmaRsi] = useState(isEmaRsiRoute);
  const [btst, setBtst] = useState(isBtstRoute);
  const [volume, setVolume] = useState(isVolumeRoute);
  const [strategy, setStrategy] = useState(isStrategyRoute);
  const [etf, setEtf] = useState(isEtfRoute);
  useEffect(() => {
    const on = () => {
      setEtf(isEtfRoute());
      setStrategy(isStrategyRoute());
      setVolume(isVolumeRoute());
      setBtst(isBtstRoute());
      setEmaRsi(isEmaRsiRoute());
    };
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('popstate', on);
    };
  }, []);
  if (emaRsi) return <EmaRsiPage />;
  if (btst) return <BtstPage />;
  if (volume) return <VolumePage />;
  if (strategy) return <StrategyPage />;
  return etf ? <EtfPage /> : <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
