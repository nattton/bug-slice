import { Navigate, Route, Routes } from 'react-router-dom';
import { GameScreen } from './pages/GameScreen';
import { TabletBooth } from './pages/TabletBooth';

export function App() {
  return (
    <Routes>
      <Route path="/game" element={<GameScreen />} />
      <Route path="/booth" element={<TabletBooth />} />
      <Route path="*" element={<Navigate to="/game" replace />} />
    </Routes>
  );
}

export default App;
