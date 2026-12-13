import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { applyTheme, getActiveSystem } from './theme';
import { LangProvider, LangToggle } from './i18n';
import GameSession from './components/GameSession';
import LandingPage from './components/LandingPage';
import SetupPage from './components/SetupPage';
import SettingsPage from './components/SettingsPage';
import CharacterCreator from './components/CharacterCreator';
import ErrorBoundary from './components/ErrorBoundary';

// Wrapper so GameSession can read fresh location.state or fall back to saved session on reload
const GameSessionWrapper = () => {
  const location = useLocation();
  const state = (location.state as {
    aiRole?: 'dm' | 'player';
    rpgSystem?: string;
    character?: any;
  } | null) || {};
  return <GameSession aiRole={state.aiRole} rpgSystem={state.rpgSystem} character={state.character} />;
};

const App: React.FC = () => {
  // Apply the last-used system's theme on every load, before any screen mounts.
  useEffect(() => { applyTheme(getActiveSystem()); }, []);

  return (
    <ErrorBoundary>
      <LangProvider>
        <Router basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <div className="h-screen w-screen rpg-bg overflow-hidden">
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/setup" element={<SetupPage />} />
              <Route path="/create-character" element={<CharacterCreator />} />
              <Route path="/game" element={<GameSessionWrapper />} />
            </Routes>
            <LangToggle />
          </div>
        </Router>
      </LangProvider>
    </ErrorBoundary>
  );
};

export default App;
