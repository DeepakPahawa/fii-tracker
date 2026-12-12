import { useCallback, useEffect, useState, type ReactNode } from 'react';
import App from '../App';
import EtfPage from '../etf/EtfPage';
import StrategyPage, { type StrategyView } from '../etf/strategy/StrategyPage';
import VolumePage from '../etf/strategy/VolumePage';
import BtstPage from '../etf/strategy/BtstPage';
import EmaRsiPage from '../etf/strategy/EmaRsiPage';
import ResearchPage, { type ResearchView } from '../research/ResearchPage';
import type { StrategyKey } from '../etf/strategy/btstEngine';
import { GROUPS, ROUTES, currentPath, href, routeById, routeFor, type GroupId, type PageKey, type Route } from './routes';
import { Sidebar, GroupIcon } from './Sidebar';

const RAIL_KEY = 'nav-rail';

function readRail(): boolean {
  try {
    return localStorage.getItem(RAIL_KEY) === '1';
  } catch {
    return false;
  }
}

export default function Shell() {
  const [path, setPath] = useState(currentPath);
  const route = routeFor(path);
  const [rail, setRail] = useState(readRail);
  const [drawer, setDrawer] = useState(false);
  /** Each page component is mounted on first visit and kept, so switching back keeps its data and scroll. */
  const [opened, setOpened] = useState<Set<PageKey>>(() => new Set([route.page]));
  /** The last route shown by each shared page, so a hidden page keeps its own view. */
  const [lastRoute, setLastRoute] = useState<Partial<Record<PageKey, Route>>>(() => ({ [route.page]: route }));

  useEffect(() => {
    const on = () => setPath(currentPath());
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('popstate', on);
    };
  }, []);

  useEffect(() => {
    setOpened((s) => (s.has(route.page) ? s : new Set(s).add(route.page)));
    setLastRoute((m) => (m[route.page] === route ? m : { ...m, [route.page]: route }));
    setDrawer(false);
    document.title = `${route.title} · FII Tracker`;
  }, [route]);

  const toggleRail = useCallback(() => {
    setRail((r) => {
      try {
        localStorage.setItem(RAIL_KEY, r ? '0' : '1');
      } catch {
        /* not persisted */
      }
      return !r;
    });
  }, []);

  // Cmd/Ctrl+B hides the sidebar (rail on desktop, drawer on small screens); Esc closes the drawer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        if (window.matchMedia('(min-width: 1024px)').matches) toggleRail();
        else setDrawer((d) => !d);
      } else if (e.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleRail]);

  const go = (id: string) => {
    window.location.hash = href(routeById(id));
  };

  const group = GROUPS.find((g) => g.id === route.group)!;

  const pages: Record<PageKey, (r: Route) => ReactNode> = {
    fii: () => <App />,
    etf: () => <EtfPage />,
    strategy: (r) => <StrategyPage view={(r.view ?? 'single') as StrategyView} onOpenEtf={() => go('mom-etf')} />,
    emaRsi: () => <EmaRsiPage />,
    volume: () => <VolumePage />,
    btst: (r) => <BtstPage strategy={(r.view ?? 'C') as StrategyKey} />,
    research: (r) => <ResearchPage view={(r.view ?? 'ema') as ResearchView} />,
  };

  return (
    <div className="flex h-full bg-bg text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>

      {/* Desktop: a fixed column that folds to an icon rail. */}
      <div className={`hidden shrink-0 transition-[width] duration-200 lg:block ${rail ? 'w-16' : 'w-[18.5rem]'}`}>
        <Sidebar route={route} rail={rail} onToggleRail={toggleRail} onExpandGroup={() => rail && toggleRail()} />
      </div>

      {/* Small screens: the same sidebar as a drawer. */}
      <div className={`fixed inset-0 z-50 lg:hidden ${drawer ? '' : 'pointer-events-none'}`} aria-hidden={!drawer}>
        <div className={`absolute inset-0 bg-[#0b0e1f]/50 transition-opacity ${drawer ? 'opacity-100' : 'opacity-0'}`} onClick={() => setDrawer(false)} />
        <div className={`absolute inset-y-0 left-0 w-[min(19rem,86vw)] shadow-2xl transition-transform duration-200 ${drawer ? 'translate-x-0' : '-translate-x-full'}`}>
          {drawer && <Sidebar route={route} rail={false} onClose={() => setDrawer(false)} />}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-3 sm:px-5">
          <button
            type="button"
            onClick={() => setDrawer(true)}
            aria-label="Open strategies"
            className="grid h-8 w-8 place-items-center rounded-md text-ink-2 hover:bg-surface-2 lg:hidden"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M4 7h16M4 12h16M4 17h10" />
            </svg>
          </button>
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
            <span className="hidden items-center gap-1.5 text-ink-3 sm:flex">
              <span className="text-ink-4">
                <GroupIcon id={group.id as GroupId} size={15} />
              </span>
              {group.name}
            </span>
            <span className="hidden text-ink-4 sm:inline" aria-hidden>
              /
            </span>
            <span className="truncate font-medium text-ink" aria-current="page">
              {route.name}
            </span>
          </nav>
        </header>

        <main id="main" className="relative min-h-0 flex-1">
          {(Object.keys(pages) as PageKey[]).map((key) => {
            if (!opened.has(key)) return null;
            const active = route.page === key;
            const r = active ? route : lastRoute[key] ?? ROUTES.find((x) => x.page === key)!;
            return (
              <div
                key={key}
                hidden={!active}
                className={`absolute inset-0 overflow-y-auto ${key === 'fii' ? 'lg:overflow-hidden' : ''}`}
              >
                <div className={`mx-auto w-full max-w-[1500px] px-4 py-5 sm:px-6 ${key === 'fii' ? 'flex flex-col lg:h-full' : ''}`}>
                  <PageHeader route={r} />
                  {pages[key](r)}
                </div>
              </div>
            );
          })}
        </main>
      </div>
    </div>
  );
}

function PageHeader({ route }: { route: Route }) {
  return (
    <div className="mb-4 shrink-0">
      <h1 className="font-display text-[1.5rem] leading-tight sm:text-[1.75rem] font-bold tracking-[-0.015em] text-ink">{route.title}</h1>
      <p className="mt-1 max-w-[72ch] text-[0.9375rem] leading-relaxed text-ink-2">{route.blurb}</p>
    </div>
  );
}
