import { useEffect, useState } from 'react';
import { HomePage } from './pages/HomePage.tsx';
import { PhonePlayerPage } from './pages/PhonePlayerPage.tsx';
import { TvRoomPage } from './pages/TvRoomPage.tsx';

type RouteState =
  | { view: 'home' }
  | { view: 'tv'; roomCode?: string }
  | { view: 'play'; roomCode?: string };

function parseLocation(): RouteState {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const queryRoom = (params.get('room') || '').toUpperCase().slice(0, 6) || undefined;

  if (path.startsWith('/play') || path.startsWith('/join')) {
    return { view: 'play', roomCode: queryRoom };
  }
  const roomMatch = path.match(/^\/room\/([A-Za-z0-9]{3,8})/);
  if (roomMatch) {
    return { view: 'tv', roomCode: roomMatch[1].toUpperCase() };
  }
  if (path.startsWith('/tv')) {
    return { view: 'tv', roomCode: queryRoom };
  }
  if (queryRoom) {
    return { view: 'play', roomCode: queryRoom };
  }
  return { view: 'home' };
}

export function App() {
  const [route, setRoute] = useState<RouteState>(() => parseLocation());

  useEffect(() => {
    const onPop = () => setRoute(parseLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (path: string) => {
    window.history.pushState(null, '', path);
    setRoute(parseLocation());
  };

  if (route.view === 'tv') {
    return <TvRoomPage initialCode={route.roomCode} onGoHome={() => navigate('/')} />;
  }
  if (route.view === 'play') {
    return <PhonePlayerPage initialRoomCode={route.roomCode} />;
  }
  return (
    <HomePage
      onOpenTv={() => navigate('/tv')}
      onJoinPhone={(code) => navigate(code ? `/play?room=${encodeURIComponent(code)}` : '/play')}
    />
  );
}
