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

// Wrapper to pass location state to GameSession
const GameSessionWrapper = () => {
  const location = useLocation();
  const { aiRole, rpgSystem, character } = location.state || { aiRole: 'dm', rpgSystem: 'dnd5e', character: null };
  return <GameSession aiRole={aiRole} rpgSystem={rpgSystem} character={character} />;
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
