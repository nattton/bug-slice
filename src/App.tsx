import { Navigate, Route, Routes } from 'react-router-dom';
import { GameScreen } from './pages/GameScreen';

export function App() {
  return (
    <Routes>
      <Route path="/game" element={<GameScreen />} />
      <Route path="*" element={<Navigate to="/game" replace />} />
    </Routes>
  );
}

export default App;
