/** Итоги операции: победа или поражение, трофеи, возврат на базу. */
import { registry } from '../logic/registry';
import { useGame } from '../store/gameStore';
import { Btn, Stat } from './common';

export function ResultScreen() {
  const report = useGame((s) => s.report);
  const toGeo = useGame((s) => s.toGeo);
  const toMenu = useGame((s) => s.toMenu);
  if (!report) return null;
  const win = report.outcome === 'win';
  const captives = Object.entries(report.captured ?? {});

  return (
    <div className="relative flex h-full w-full items-center justify-center bg-ufo-deep ufo-grid-bg p-4">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(62,230,196,0.08),transparent_60%)]" />
      <div className="ufo-panel relative w-full max-w-[520px] p-5" data-testid="result-screen">
        <div className={`ufo-label ${report.campaignWon ? 'text-ufo-accent' : ''}`}>
          {report.campaignWon ? 'кампания завершена' : 'операция завершена'}
        </div>
        <h1 className={`mt-1 text-[26px] font-black tracking-[0.14em] ${win ? 'text-ufo-accent ufo-glow' : 'text-ufo-danger'}`}>
          {win ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ'}
        </h1>
        <p className="mt-1 text-[12px] text-ufo-text/85">{report.missionName}</p>

        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-y border-ufo-line/60 py-2">
          <Stat label="Пришельцев уничтожено" value={report.kills} accent />
          <Stat label="Потери отряда" value={report.losses} />
          <Stat label="Ходов в бою" value={report.turns} />
          <Stat label="Трофеи" value={`$${report.salvage}`} accent />
          <Stat label="В госпитале" value={report.wounded?.length ?? 0} />
          {captives.length > 0 && (
            <Stat
              label="Пленные в «Содержание»"
              value={captives.map(([species, count]) => `${registry.alien(species).name} ×${count}`).join(', ')}
              accent
            />
          )}
          {report.personnel && report.personnel.scientists + report.personnel.engineers > 0 && (
            <Stat
              label="Штаб прислал"
              value={`учёных ${report.personnel.scientists}, инженеров ${report.personnel.engineers}`}
              accent
            />
          )}
        </div>

        <p className="mt-2 text-[11px] leading-snug text-ufo-dim">
          {win
            ? 'Обломки изучены, техника пришельцев отправлена в лабораторию. Бойцы получили опыт, база — финансирование.'
            : 'Отряд потерян. Совет обороны требует ускорить исследования и усилить броню.'}
          {report.campaignWon ? ' Королева улья уничтожена — вторжение остановлено.' : ''}
          {captives.length ? ' Пленного можно допросить в «Лаборатории».' : ''}
          {report.wounded?.length
            ? ` Раненые (${report.wounded.length}) выписаны в госпиталь на двое суток.`
            : ''}
        </p>

        <div className="mt-3 flex gap-2">
          <Btn variant="accent" className="flex-1 !h-11" onClick={toGeo} testId="result-to-geo">
            На базу
          </Btn>
          <Btn className="!h-11" onClick={toMenu} testId="result-to-menu">
            В меню
          </Btn>
        </div>
      </div>
    </div>
  );
}
