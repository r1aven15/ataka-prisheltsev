/** Корневой компонент: переключение экранов игры. */
import { useGame } from './store/gameStore';
import { BattleHud } from './ui/BattleHud';
import { GeoHud } from './ui/GeoHud';
import { MainMenu } from './ui/MainMenu';
import { ResultScreen } from './ui/ResultScreen';

/** Экран ожидания, пока строится карта 100×100. */
function LoadingScreen() {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-ufo-deep" data-testid="loading-screen">
      <div className="ufo-title text-[15px] tracking-[0.3em] text-ufo-accent">ЗАГРУЗКА КАРТЫ</div>
      <div className="h-1 w-40 overflow-hidden border border-ufo-line/70">
        <div className="relative h-full w-1/3 bg-ufo-accent/50 ufo-scan" />
      </div>
      <p className="text-[10px] text-ufo-dim">разведка местности · 100 × 100 клеток</p>
    </div>
  );
}

export function App() {
  const screen = useGame((s) => s.screen);
  const battle = useGame((s) => s.battle);
  if (screen === 'menu') return <MainMenu />;
  if (screen === 'geo') return <GeoHud />;
  if (screen === 'battle') return battle ? <BattleHud /> : <LoadingScreen />;
  return <ResultScreen />;
}
