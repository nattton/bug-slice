import { Navigate, Route, Routes } from "react-router-dom";
import { AdminPanel } from "./pages/AdminPanel";
import { GameScreen } from "./pages/GameScreen";
import { Launcher } from "./pages/Launcher";
import { TabletBooth } from "./pages/TabletBooth";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Launcher />} />
      <Route path="/game" element={<GameScreen />} />
      <Route path="/booth" element={<TabletBooth />} />
      <Route path="/admin" element={<AdminPanel />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
