/** Корневой компонент: переключение экранов игры. */
import { useGame } from './store/gameStore';
import { BattleHud } from './ui/BattleHud';
import { GeoHud } from './ui/GeoHud';
import { MainMenu } from './ui/MainMenu';
import { ResultScreen } from './ui/ResultScreen';

export function App() {
  const screen = useGame((s) => s.screen);
  if (screen === 'menu') return <MainMenu />;
  if (screen === 'geo') return <GeoHud />;
  if (screen === 'battle') return <BattleHud />;
  return <ResultScreen />;
}
