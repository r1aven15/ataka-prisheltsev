/** Окно сбора отряда перед вылетом: кого берём, с чем и в каком состоянии. */
import { combatStats, normalizeSquad, readySoldiers, rosterBonus, squadCapacity } from '../logic/geoscape';
import { loadoutInfo } from '../logic/loadout';
import { rankIndexOf, xpToNext } from '../logic/ranks';
import { registry } from '../logic/registry';
import { useGame } from '../store/gameStore';
import { Btn, Panel, Stat, Tag } from './common';

export function SquadPicker() {
  const geo = useGame((s) => s.geo);
  const picker = useGame((s) => s.squadPicker);
  const toggle = useGame((s) => s.toggleSquadMember);
  const autoSquad = useGame((s) => s.autoSquad);
  const clearSquad = useGame((s) => s.clearSquad);
  const close = useGame((s) => s.closeSquadPicker);
  const startMission = useGame((s) => s.startMission);
  const openLoadout = useGame((s) => s.openLoadout);

  const capacity = squadCapacity(geo);
  const ready = readySoldiers(geo);
  const chosen = normalizeSquad(geo, geo.squadIds ?? []);
  const picked = new Set(chosen);
  const squad = ready.filter((s) => picked.has(s.id));
  const wounded = geo.soldiers.filter((s) => s.alive && (s.injury ?? 0) > 0);
  const lost = geo.soldiers.filter((s) => !s.alive);
  const bonus = rosterBonus(geo.completedResearch);
  const country = picker?.countryId ? geo.countries.find((c) => c.id === picker.countryId) : undefined;

  const bonusText = [
    bonus.hp ? `+${bonus.hp} HP` : '',
    bonus.tu ? `+${bonus.tu} TU` : '',
    bonus.aim ? `+${bonus.aim} меткости` : '',
    bonus.reaction ? `+${bonus.reaction} реакции` : ''
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Panel
      title="Сбор отряда"
      subtitle={country ? `контракт: ${country.name}` : 'свободный перехват'}
      onClose={close}
      testId="panel-squad-picker"
      className="h-full"
      actions={
        <>
          <Btn className="!min-h-[30px] !px-2 !text-[10px]" onClick={autoSquad} testId="squad-auto">
            Авто
          </Btn>
          <Btn className="!min-h-[30px] !px-2 !text-[10px]" onClick={clearSquad} testId="squad-clear">
            Снять всех
          </Btn>
        </>
      }
    >
      {/* Счётчик мест закреплён сверху: при прокрутке списка видно, сколько уже набрано. */}
      <div className="sticky top-0 z-10 -mx-3 -mt-2 mb-2 flex flex-wrap items-center gap-1.5 border-b border-ufo-line/50 bg-ufo-deep/95 px-3 py-1.5 backdrop-blur">
        <span data-testid="squad-counter">
          <Tag tone={picked.size ? 'accent' : 'danger'}>
            мест: {picked.size} / {capacity}
          </Tag>
        </span>
        {bonusText && <Tag tone="warn">подготовка: {bonusText}</Tag>}
        <span className="text-[10px] leading-snug text-ufo-dim">
          Кто идёт в бой — решаете вы. Рюкзак рядом с именем: сменить оружие до вылета.
        </span>
      </div>

      <div className="space-y-1.5">
        {ready.map((soldier) => {
          const inSquad = picked.has(soldier.id);
          const weapon = registry.weapon(soldier.weaponId);
          const armor = registry.armor(soldier.armorId);
          const stats = combatStats(soldier, geo.completedResearch);
          const info = loadoutInfo(soldier);
          const next = xpToNext(soldier);
          const advanced = weapon.tier >= 2;
          return (
            <div
              key={soldier.id}
              className={`border p-2 ${inSquad ? 'border-ufo-accent/70 bg-ufo-accent/5' : 'border-ufo-line/70 bg-black/25'}`}
              data-testid={`squad-row-${soldier.id}`}
            >
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => toggle(soldier.id)}
                  aria-pressed={inSquad}
                  className="min-w-0 flex-1 text-left"
                  data-testid={`squad-pick-${soldier.id}`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className={`font-mono text-[11px] ${inSquad ? 'text-ufo-accent' : 'text-ufo-dim'}`}>
                      {inSquad ? '◼' : '◻'}
                    </span>
                    <span className="truncate text-[12px] text-ufo-text">{soldier.name}</span>
                    <span className="ufo-label truncate">{soldier.rank}</span>
                    {advanced && (
                      <span data-testid={`squad-advanced-${soldier.id}`}>
                        <Tag tone="accent">{weapon.short}</Tag>
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-ufo-dim" data-testid={`squad-gear-${soldier.id}`}>
                    {weapon.name} · {armor.name} · {info.weight}/{info.capacity} кг
                  </div>
                  <div className="truncate text-[10px] text-ufo-dim">
                    {next ? `опыт ${next.have}/${next.need} → ${next.next.name}` : 'полковник · элита'} · звание{' '}
                    {rankIndexOf(soldier) + 1}/{7}
                  </div>
                </button>
                <Btn
                  className="!min-h-[30px] !shrink-0 !px-2 !text-[10px]"
                  onClick={() => {
                    close();
                    openLoadout(soldier.id);
                  }}
                  testId={`squad-loadout-${soldier.id}`}
                >
                  Рюкзак
                </Btn>
              </div>
              <div className="mt-1 grid grid-cols-4 gap-x-2">
                <Stat label="HP" value={stats.hp} />
                <Stat label="TU" value={stats.tu} />
                <Stat label="Метк." value={stats.aim} />
                <Stat label="Реак." value={stats.reaction} />
              </div>
            </div>
          );
        })}
        {ready.length === 0 && (
          <p className="text-[11px] text-ufo-dim" data-testid="squad-empty">
            Все бойцы в госпитале: подождите или наймите новых.
          </p>
        )}
      </div>

      {wounded.length > 0 && (
        <>
          <div className="ufo-label mb-1 mt-3">госпиталь</div>
          <div className="space-y-1">
            {wounded.map((soldier) => (
              <div key={soldier.id} className="border border-ufo-warn/40 bg-black/20 px-2 py-1 opacity-70">
                <span className="text-[11px] text-ufo-text/80">{soldier.name}</span>{' '}
                <span className="font-mono text-[10px] text-ufo-warn">
                  ещё {Math.ceil((soldier.injury ?? 0) / 60)} ч
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {lost.length > 0 && (
        <p className="mt-2 text-[10px] text-ufo-dim">Выбыли: {lost.map((s) => s.name).join(', ')}.</p>
      )}

      <p className="mt-2 text-[10px] leading-snug text-ufo-dim" data-testid="squad-preview">
        На задание: {squad.length ? squad.map((s) => s.name).join(', ') : 'никого не выбрано'}.
      </p>
      <p className="mt-1 text-[10px] leading-snug text-ufo-dim">
        Состав запоминается: следующий вылет начнётся с этих же бойцов. Раненые выпадают из отряда сами.
      </p>
      {/* Кнопка вылета закреплена: на телефоне список бойцов прокручивается, а решение всегда под рукой. */}
      <div className="sticky bottom-0 -mx-3 -mb-2 mt-2 flex items-center gap-2 border-t border-ufo-line/70 bg-ufo-deep/95 px-3 py-2 backdrop-blur">
        <Btn
          variant="accent"
          className="!h-10 flex-1"
          disabled={picked.size === 0}
          onClick={() => startMission(picker?.countryId)}
          testId="squad-launch"
        >
          ▸ Вылет · {picked.size} {picked.size === 1 ? 'боец' : 'бойцов'}
        </Btn>
        <Btn className="!h-10 !px-3" onClick={close} testId="squad-cancel">
          Отмена
        </Btn>
      </div>
    </Panel>
  );
}
