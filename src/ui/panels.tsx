/** Окна поверх карты: исследования, личный состав, рюкзак, досье, корабль, журнал. */
import { useState } from 'react';
import { registry } from '../logic/registry';
import { availableArmor, availableItems, availableWeapons, itemCount, loadoutInfo } from '../logic/loadout';
import { availableResearch, researchBlocker } from '../logic/geoscape';
import { xpToNext } from '../logic/ranks';
import { useGame } from '../store/gameStore';
import { Bar, Btn, Divider, Panel, Stat, Tag } from './common';

export function ResearchPanel({ onClose }: { onClose: () => void }) {
  const geo = useGame((s) => s.geo);
  const research = useGame((s) => s.research);
  const available = availableResearch(geo);
  const locked = registry.get().research.filter((node) => !available.includes(node) && !geo.completedResearch.includes(node.id));
  const current = geo.research ? registry.researchNode(geo.research.id) : null;

  return (
    <Panel title="Исследования" subtitle={`учёных: ${geo.scientists}`} onClose={onClose} testId="panel-research" className="h-full">
      {current && (
        <div className="mb-3 border border-ufo-accent/50 bg-ufo-accent/5 p-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-ufo-accent">{current.name}</span>
            <Tag tone="accent">в работе</Tag>
          </div>
          <div className="mt-2">
            <Bar label="Прогресс" value={geo.research!.progress} max={current.cost} />
          </div>
        </div>
      )}
      {geo.completedResearch.length > 0 && (
        <>
          <div className="ufo-label mb-1">Завершено</div>
          <div className="mb-3 flex flex-wrap gap-1">
            {geo.completedResearch.map((id) => (
              <Tag key={id} tone="accent">
                {registry.researchNode(id)?.name ?? id}
              </Tag>
            ))}
          </div>
        </>
      )}
      <div className="ufo-label mb-1">Доступно</div>
      <div className="space-y-1.5">
        {available.length === 0 && <p className="text-[11px] text-ufo-dim">Все доступные темы изучены. Ждите новых трофеев.</p>}
        {available.map((node) => (
          <div key={node.id} className="border border-ufo-line/70 bg-black/30 p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-ufo-text">{node.name}</span>
              <span className="shrink-0 font-mono text-[10px] text-ufo-warm">
                ${node.price ?? 0} · {Math.round(node.cost)} оч.
              </span>
            </div>
            <p className="mt-1 text-[10px] leading-snug text-ufo-dim">{node.dossier}</p>
            {node.requiresItems && Object.keys(node.requiresItems).length > 0 && (
              <p className="mt-1 font-mono text-[9.5px] text-ufo-dim">
                со склада:{' '}
                {Object.entries(node.requiresItems)
                  .map(([itemId, count]) => `${registry.item(itemId).name} ${geo.storage[itemId] ?? 0}/${count}`)
                  .join(' · ')}
              </p>
            )}
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="ufo-label min-w-0 truncate">
                {node.unlocks.length ? `открывает: ${node.unlocks.map((u) => unlockName(u)).join(', ')}` : 'аналитика'}
              </span>
              <Btn
                className="!min-h-[30px] !shrink-0 !px-2 !text-[10px]"
                variant="accent"
                disabled={!!researchBlocker(geo, node)}
                onClick={() => research(node.id)}
                testId={`research-${node.id}`}
                title={researchBlocker(geo, node) ?? 'Начать исследование'}
              >
                Изучить
              </Btn>
            </div>
            {researchBlocker(geo, node) && (
              <p className="mt-1 text-[9px] text-ufo-warn">{researchBlocker(geo, node)}</p>
            )}
          </div>
        ))}
      </div>
      {locked.length > 0 && (
        <>
          <div className="ufo-label mb-1 mt-3">Заблокировано деревом</div>
          <div className="space-y-1">
            {locked.map((node) => (
              <div key={node.id} className="border border-ufo-line/40 bg-black/20 p-2 opacity-70">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-ufo-dim">{node.name}</span>
                  <span className="shrink-0 font-mono text-[9.5px] text-ufo-dim">
                    ${node.price ?? 0} · {Math.round(node.cost)} оч.
                  </span>
                </div>
                <p className="mt-0.5 font-mono text-[9px] text-ufo-dim">
                  требует: {node.requires.map((id) => registry.researchNode(id)?.name ?? id).join(', ')}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}

function unlockName(id: string): string {
  const weapon = registry.get().weapons.find((w) => w.id === id);
  if (weapon) return weapon.name;
  const armor = registry.get().armor.find((a) => a.id === id);
  if (armor) return armor.name;
  if (id === 'ship_avenger') return 'Мститель';
  if (id === 'medkit_plus') return 'улучшенные аптечки';
  if (id === 'psi_shield') return 'пси-защита';
  return id;
}

export function SoldiersPanel({ onClose, onOpenLoadout }: { onClose: () => void; onOpenLoadout: (id: string) => void }) {
  const geo = useGame((s) => s.geo);
  const hire = useGame((s) => s.hire);
  const autoEquip = useGame((s) => s.autoEquipSoldier);

  return (
    <Panel
      title="Личный состав"
      subtitle={`боеготовых: ${geo.soldiers.filter((s) => s.alive && !(s.injury && s.injury > 0)).length} · госпиталь: ${geo.soldiers.filter((s) => (s.injury ?? 0) > 0).length}`}
      onClose={onClose}
      testId="panel-soldiers"
      className="h-full"
      actions={
        <Btn className="!min-h-[30px] !px-2 !text-[10px]" onClick={hire} testId="hire-soldier">
          Нанять · $150
        </Btn>
      }
    >
      <div className="space-y-1.5">
        {geo.soldiers.map((soldier) => {
          const weapon = registry.weapon(soldier.weaponId);
          const armor = registry.armor(soldier.armorId);
          const info = loadoutInfo(soldier);
          const next = xpToNext(soldier);
          return (
            <div
              key={soldier.id}
              className={`border p-2 ${soldier.alive ? 'border-ufo-line/70 bg-black/25' : 'border-ufo-danger/40 bg-ufo-danger/5 opacity-60'}`}
              data-testid={`soldier-${soldier.id}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[12px] text-ufo-text">
                    {soldier.name} <span className="ufo-label">{soldier.rank}</span>
                  </div>
                  <div className="truncate text-[10px] text-ufo-dim">
                    {weapon.short} · {armor.name} · {info.weight}/{info.capacity} кг
                  </div>
                  <div className="truncate text-[10px] text-ufo-dim" data-testid={`soldier-rank-${soldier.id}`}>
                    {soldier.injury && soldier.injury > 0
                      ? `госпиталь: ${Math.ceil(soldier.injury / 60)} ч`
                      : next
                        ? `опыт ${next.have}/${next.need} → ${next.next.name}`
                        : 'полковник · элита'}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Btn
                    className="!min-h-[30px] !px-2 !text-[10px]"
                    onClick={() => autoEquip(soldier.id)}
                    testId={`auto-equip-${soldier.id}`}
                  >
                    Авто
                  </Btn>
                  <Btn
                    className="!min-h-[30px] !px-2 !text-[10px]"
                    variant="accent"
                    onClick={() => onOpenLoadout(soldier.id)}
                    testId={`open-loadout-${soldier.id}`}
                  >
                    Рюкзак
                  </Btn>
                </div>
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-0.5">
                <Stat label="HP" value={soldier.stats.hp} />
                <Stat label="TU" value={soldier.stats.tu} />
                <Stat label="Меткость" value={soldier.stats.aim} />
                <Stat label="Реакция" value={soldier.stats.reaction} />
                <Stat label="Сила" value={soldier.stats.strength} />
                <Stat label="Вылетов" value={soldier.missions} />
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export function LoadoutPanel({ soldierId, onClose }: { soldierId: string; onClose: () => void }) {
  const geo = useGame((s) => s.geo);
  const changeWeapon = useGame((s) => s.changeWeapon);
  const changeArmor = useGame((s) => s.changeArmor);
  const addItem = useGame((s) => s.addItemToSoldier);
  const removeItem = useGame((s) => s.removeItemFromSoldier);
  const soldier = geo.soldiers.find((s) => s.id === soldierId);

  if (!soldier) {
    return (
      <Panel title="Рюкзак" onClose={onClose} testId="panel-loadout">
        <p className="text-[11px] text-ufo-dim">Боец не найден.</p>
      </Panel>
    );
  }

  const weapons = availableWeapons(geo.completedResearch);
  const armorList = availableArmor(geo.completedResearch);
  const items = availableItems(geo.completedResearch);
  const info = loadoutInfo(soldier);
  const weapon = registry.weapon(soldier.weaponId);

  return (
    <Panel
      title={`Рюкзак · ${soldier.name}`}
      subtitle={`${soldier.rank} · ${soldier.stats.hp} HP`}
      onClose={onClose}
      testId="panel-loadout"
      className="h-full"
    >
      <div className="grid gap-2 md:grid-cols-2">
        <div className="space-y-2">
          <div>
            <div className="ufo-label mb-1">Оружие в руках</div>
            <select
              value={soldier.weaponId}
              onChange={(event) => changeWeapon(soldier.id, event.target.value)}
              className="w-full border border-ufo-line2 bg-black/60 px-2 py-1.5 font-mono text-[11px] text-ufo-text outline-none focus:border-ufo-accent"
              data-testid="loadout-weapon-select"
            >
              {weapons.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} · {w.weight} кг
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] leading-snug text-ufo-dim">{weapon.desc}</p>
            <div className="mt-1 grid grid-cols-3 gap-2">
              <Stat label="Урон" value={weapon.damage} />
              <Stat label="Патроны" value={weapon.ammo} />
              <Stat label="TU" value={`${weapon.tuSnap}/${weapon.tuShot}`} />
            </div>
          </div>
          <div>
            <div className="ufo-label mb-1">Броня</div>
            <div className="space-y-1">
              {armorList.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => changeArmor(soldier.id, a.id)}
                  className={`flex w-full items-center justify-between border px-2 py-1 text-left text-[11px] ${
                    soldier.armorId === a.id ? 'border-ufo-accent bg-ufo-accent/10 text-ufo-accent' : 'border-ufo-line/70 text-ufo-text/90'
                  }`}
                  data-testid={`armor-${a.id}`}
                >
                  <span>{a.name}</span>
                  <span className="font-mono text-[10px] text-ufo-dim">
                    защита {a.armor} · {a.weight} кг
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div>
            <div className="ufo-label mb-1">Рюкзак</div>
            <div className="space-y-1" data-testid="loadout-bag">
              {soldier.items.length === 0 && <p className="text-[10px] text-ufo-dim">Пусто — добавьте снаряжение из склада.</p>}
              {soldier.items.map((entry) => {
                const item = registry.item(entry.itemId);
                return (
                  <div key={entry.itemId} className="flex items-center justify-between border border-ufo-line/60 bg-black/30 px-2 py-1">
                    <div className="min-w-0">
                      <div className="truncate text-[11px] text-ufo-text">{item.name}</div>
                      <div className="text-[9px] text-ufo-dim">
                        {entry.count} шт · {item.weight * entry.count} кг
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        className="h-6 w-6 border border-ufo-line text-ufo-text hover:border-ufo-danger"
                        onClick={() => removeItem(soldier.id, entry.itemId)}
                        data-testid={`bag-minus-${entry.itemId}`}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        className="h-6 w-6 border border-ufo-line text-ufo-text hover:border-ufo-accent"
                        onClick={() => addItem(soldier.id, entry.itemId)}
                        data-testid={`bag-plus-${entry.itemId}`}
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <Divider />
          <div>
            <div className="ufo-label mb-1">Склад базы</div>
            <div className="space-y-1" data-testid="loadout-stock">
              {items.map((item) => (
                <div key={item.id} className="flex items-center justify-between border border-ufo-line/50 bg-black/20 px-2 py-1">
                  <div className="min-w-0">
                    <div className="truncate text-[11px] text-ufo-text">{item.name}</div>
                    <div className="truncate text-[9px] text-ufo-dim">
                      {item.weight} кг · в рюкзаке {itemCount(soldier, item.id)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="h-6 w-6 border border-ufo-line text-ufo-text hover:border-ufo-accent"
                    onClick={() => addItem(soldier.id, item.id)}
                    data-testid={`stock-add-${item.id}`}
                  >
                    +
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="mt-2">
        <Bar
          label={`Вес ${info.weight} / ${info.capacity} кг`}
          value={info.weight}
          max={info.capacity}
          color={info.overloaded ? 'danger' : info.weight > info.capacity * 0.85 ? 'warm' : 'accent'}
        />
      </div>
    </Panel>
  );
}

export function ModsPanel({ onClose }: { onClose: () => void }) {
  const mods = useGame((s) => s.mods);
  const loadMods = useGame((s) => s.loadMods);
  const data = registry.get();
  return (
    <Panel title="Моды" subtitle="JSON поверх базового контента" onClose={onClose} testId="panel-mods" className="h-full">
      <div className="flex flex-wrap items-center gap-2">
        <span data-testid="mods-count">
          <Tag tone={mods.names.length ? 'accent' : 'default'}>подключено: {mods.names.length}</Tag>
        </span>
        <Tag>оружие {data.weapons.length}</Tag>
        <Tag>пришельцы {data.aliens.length}</Tag>
        <Tag>темы {data.research.length}</Tag>
        <Btn className="!min-h-[28px] !px-2 !text-[10px]" onClick={() => void loadMods()} testId="mods-reload">
          Перечитать
        </Btn>
      </div>

      {mods.names.length > 0 ? (
        <div className="mt-2 space-y-1">
          {mods.names.map((name) => (
            <div key={name} className="border border-ufo-accent/40 bg-ufo-accent/5 px-2 py-1 text-[11px] text-ufo-accent">
              {name}
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-[11px] leading-snug text-ufo-dim" data-testid="mods-empty">
          Моды не подключены. Игра работает на базовом контенте.
        </p>
      )}

      {mods.issues.length > 0 && (
        <div className="mt-3 border border-ufo-danger/50 bg-ufo-danger/5 p-2" data-testid="mods-issues">
          <div className="ufo-label mb-1 text-ufo-danger">ошибки разбора</div>
          {mods.issues.map((issue, index) => (
            <p key={`${issue.file}-${index}`} className="font-mono text-[10px] leading-snug text-ufo-danger/90">
              {issue.file}: {issue.message}
            </p>
          ))}
        </div>
      )}

      <div className="mt-3 space-y-1 text-[10.5px] leading-snug text-ufo-text/80">
        <p className="ufo-label">как добавить мод</p>
        <p>1. Положите JSON в папку `mods` рядом с игрой (в APK — в assets/public/mods).</p>
        <p>2. Впишите имя файла в `mods/index.json`: {'{ "mods": ["mods/my-mod.json"] }'}.</p>
        <p>3. Перезапустите игру или нажмите «Перечитать».</p>
        <p className="text-ufo-dim">
          Записи с существующим id заменяют поля базовой записи, новые id добавляются. Файл с ошибкой отклоняется целиком,
          поэтому опечатка не ломает баланс. Образец — `mods/example.json`.
        </p>
      </div>
    </Panel>
  );
}

export function DossierPanel({ onClose }: { onClose: () => void }) {
  const geo = useGame((s) => s.geo);
  const aliens = registry.get().aliens;
  const [selected, setSelected] = useState(aliens[0]?.id ?? 'grey');
  const alien = aliens.find((a) => a.id === selected) ?? aliens[0];
  const known = geo.completedResearch.includes('xeno_biology');

  return (
    <Panel title="Досье" subtitle="уфопедия" onClose={onClose} testId="panel-dossier" className="h-full">
      <div className="flex flex-wrap gap-1">
        {aliens.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => setSelected(a.id)}
            className={`border px-2 py-1 text-[10px] uppercase tracking-wider ${
              selected === a.id ? 'border-ufo-accent text-ufo-accent' : 'border-ufo-line text-ufo-dim'
            }`}
            data-testid={`dossier-${a.id}`}
          >
            {a.name}
          </button>
        ))}
      </div>
      <Divider />
      <div className="flex items-start gap-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center border border-ufo-line bg-black/40">
          <span className="text-[28px]">{alien.id === 'brute' ? '👹' : '👽'}</span>
        </div>
        <div className="min-w-0">
          <div className="text-[13px] text-ufo-accent" data-testid="dossier-name">
            {alien.name}
          </div>
          <div className="mt-1 grid grid-cols-2 gap-x-4">
            <Stat label="HP" value={alien.hp} />
            <Stat label="TU" value={alien.tu} />
            <Stat label="Меткость" value={alien.aim} />
            <Stat label="Броня" value={alien.armor} />
          </div>
        </div>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-ufo-text/90" data-testid="dossier-text">
        {alien.dossier}
      </p>
      {!known && (
        <p className="mt-2 border border-ufo-warm/40 bg-ufo-warm/5 p-2 text-[10px] text-ufo-warm">
          Исследуйте «Ксенобиологию», чтобы получать точные данные о слабых местах.
        </p>
      )}
      <Divider />
      <div className="ufo-label mb-1">Технологии</div>
      <div className="space-y-1">
        {registry.get().research.map((node) => (
          <div key={node.id} className="border border-ufo-line/50 px-2 py-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-ufo-text">{node.name}</span>
              {geo.completedResearch.includes(node.id) ? <Tag tone="accent">изучено</Tag> : <Tag>не изучено</Tag>}
            </div>
            <p className="text-[10px] leading-snug text-ufo-dim">{node.dossier}</p>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function ShipPanel({ onClose }: { onClose: () => void }) {
  const geo = useGame((s) => s.geo);
  const unlocked = geo.completedResearch.includes('ufo_nav');
  const ship = registry.ship(unlocked ? 'avenger' : 'interceptor');
  return (
    <Panel title={ship.name} subtitle="ангар" onClose={onClose} testId="panel-ship" className="h-full">
      <div className="mb-2 flex items-center gap-3">
        <div className="text-[34px]">🛸</div>
        <p className="text-[11px] leading-snug text-ufo-dim">{ship.desc}</p>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1">
        <Stat label="Макс. скорость" value={ship.speed} accent />
        <Stat label="Ускорение" value={ship.accel} accent />
        <Stat label="Топливо" value={ship.fuel} />
        <Stat label="Оружейные отсеки" value={ship.weapons} />
        <Stat label="Урон залпа" value={ship.damage} />
        <Stat label="Грузовой отсек" value={ship.cargo} />
        <Stat label="Отсек БПЛА" value={ship.drones} />
        <Stat label="Готовность" value={geo.interceptor.ready ? 'к вылету' : 'дозаправка'} />
      </div>
      {!unlocked && (
        <p className="mt-2 border border-ufo-line/60 bg-black/30 p-2 text-[10px] text-ufo-dim">
          «Мститель» откроется после исследования «Навигация НЛО» (нужны «Сплавы пришельцев»).
        </p>
      )}
    </Panel>
  );
}

export function JournalPanel({ onClose }: { onClose: () => void }) {
  const log = useGame((s) => s.geo.log);
  return (
    <Panel title="Журнал" subtitle="события базы" onClose={onClose} testId="panel-journal" className="h-full">
      <div className="space-y-1">
        {log.slice(0, 40).map((entry, i) => (
          <p key={`${i}-${entry.slice(0, 12)}`} className="border-b border-ufo-line/30 pb-1 text-[11px] leading-snug text-ufo-text/85">
            {entry}
          </p>
        ))}
      </div>
    </Panel>
  );
}

export function HelpPanel({ onClose }: { onClose: () => void }) {
  return (
    <Panel title="Управление" subtitle="мышь и тач" onClose={onClose} testId="panel-help" className="h-full">
      <div className="space-y-1.5 text-[11px] text-ufo-text/90">
        <p><span className="text-ufo-accent">Глобус:</span> тяните планету пальцем или мышью, щипок — зум.</p>
        <p><span className="text-ufo-accent">Бой, выбор бойца:</span> тап по бойцу или по строке в панели.</p>
        <p><span className="text-ufo-accent">Движение:</span> тап по клетке — показывается путь и цена в TU.</p>
        <p><span className="text-ufo-accent">Стрельба:</span> «Выстрел» → тап по пришельцу (или тап по видимому пришельцу).</p>
        <p><span className="text-ufo-accent">Камера:</span> свайп по пустому месту — панорама, щипок — зум.</p>
        <p><span className="text-ufo-accent">Ход:</span> кнопка «Конец хода». Сохранение — автоматически.</p>
        <p className="pt-2 text-ufo-dim">
          Совет: приседание даёт укрытие, но снижает обзор. Реакционный огонь срабатывает, если у бойца есть TU.
        </p>
      </div>
    </Panel>
  );
}
