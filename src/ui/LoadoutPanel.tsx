/** Рюкзак: человечек в центре, оружие слева, снаряжение справа — всё выбирается кликом по картинке. */
import { registry } from '../logic/registry';
import { availableArmor, availableItems, availableWeapons, itemCount, loadoutInfo, stockOf } from '../logic/loadout';
import { useGame } from '../store/gameStore';
import { Bar, Panel } from './common';
import { ItemIcon, SoldierSilhouette, WeaponIcon } from './weaponIcons';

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

  const weapons = availableWeapons(geo.completedResearch, geo.storage);
  const armorList = availableArmor(geo.completedResearch, geo.storage);
  const salvage = /^(alien_alloy|elerium|ufo_power|weapon_fragment|corpse_|satellite)/;
  const items = availableItems(geo.completedResearch).filter(
    (item) => item.weight > 0 && !salvage.test(item.id) && (item.id !== 'rocket' || soldier.weaponId === 'rocket')
  );
  const info = loadoutInfo(soldier);
  const armor = registry.armor(soldier.armorId);

  return (
    <Panel
      title={`Рюкзак · ${soldier.name}`}
      subtitle={`${soldier.rank} · ${soldier.stats.hp} HP`}
      onClose={onClose}
      testId="panel-loadout"
      className="max-h-full lg:max-h-[calc(100%-8px)]"
    >
      <div className="grid gap-2 lg:grid-cols-[1fr_auto_1fr]">
        {/* Оружие: карточки с силуэтами, клик — взять в руки. На телефоне — первым: до манекена не долистать. */}
        <div className="order-1 space-y-1">
          <div className="ufo-label mb-1">Оружие</div>
          {weapons.map((w) => {
            const active = soldier.weaponId === w.id;
            const stock = stockOf(geo.storage, w.id);
            const fromStock = w.tier >= 2;
            const empty = fromStock && stock === 0 && !active;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => changeWeapon(soldier.id, w.id)}
                className={`flex w-full items-center gap-2 border px-1.5 py-1 text-left ${
                  active
                    ? 'border-ufo-accent bg-ufo-accent/10 text-ufo-accent'
                    : empty
                      ? 'border-ufo-line/40 text-ufo-text/45 hover:border-ufo-warm/60'
                      : 'border-ufo-line/60 text-ufo-text/85 hover:border-ufo-accent/60'
                }`}
                data-testid={`loadout-weapon-${w.id}`}
                title={empty ? `На складе нет «${w.name}»` : w.desc}
              >
                <WeaponIcon id={w.id} className="h-7 w-14 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] leading-tight">{w.name}</span>
                  <span className="block font-mono text-[9px] text-ufo-dim">
                    {w.damage} урон · {w.ammo} патр. · {w.weight} кг
                  </span>
                </span>
                {active ? (
                  <span className="shrink-0 font-mono text-[9px]">в руках</span>
                ) : fromStock ? (
                  <span
                    className={`shrink-0 font-mono text-[9px] ${empty ? 'text-ufo-warm' : 'text-ufo-accent'}`}
                    data-testid={`loadout-weapon-stock-${w.id}`}
                  >
                    {empty ? 'нет на складе' : `склад ${stock}`}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Человечек: броня, вес, статы. */}
        <div className="order-2 flex flex-col items-center border border-ufo-line/60 bg-black/30 p-2 lg:w-[190px]">
          <SoldierSilhouette className="h-24 w-auto text-ufo-text sm:h-32 lg:h-40" armor={armor.armor} />
          <div className="mt-1 text-center text-[10px] leading-tight text-ufo-text/90">
            {armor.name}
            <div className="font-mono text-[9px] text-ufo-dim">защита {armor.armor}</div>
          </div>
          <div className="mt-2 w-full" data-testid="loadout-weight">
            <Bar
              label={`вес ${info.weight.toFixed(1)} / ${info.capacity} кг`}
              value={info.weight}
              max={info.capacity}
              color={info.overloaded ? 'danger' : 'accent'}
              compact
            />
          </div>
          <div className="mt-2 flex w-full flex-wrap justify-center gap-1">
            {armorList.map((a) => {
              const stock = stockOf(geo.storage, a.id);
              const empty = a.tier >= 2 && stock === 0 && soldier.armorId !== a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => changeArmor(soldier.id, a.id)}
                  className={`border px-1.5 py-0.5 text-[9px] ${
                    soldier.armorId === a.id
                      ? 'border-ufo-accent bg-ufo-accent/10 text-ufo-accent'
                      : empty
                        ? 'border-ufo-line/40 text-ufo-text/45'
                        : 'border-ufo-line/60 text-ufo-text/80'
                  }`}
                  data-testid={`loadout-armor-${a.id}`}
                  title={empty ? `На складе нет «${a.name}»` : `${a.name}: защита ${a.armor}, ${a.weight} кг`}
                >
                  {a.name}
                  {a.tier >= 2 && <span className="ml-1 font-mono text-[8px] text-ufo-dim">{empty ? '0' : stock}</span>}
                </button>
              );
            })}
          </div>
          <div className="mt-2 grid w-full grid-cols-2 gap-x-2 border-t border-ufo-line/40 pt-1 font-mono text-[9px] text-ufo-dim">
            <span>меткость</span>
            <span className="text-right text-ufo-text/80">{soldier.stats.aim}</span>
            <span>реакция</span>
            <span className="text-right text-ufo-text/80">{soldier.stats.reaction}</span>
            <span>сила</span>
            <span className="text-right text-ufo-text/80">{soldier.stats.strength}</span>
          </div>
        </div>

        {/* Снаряжение: гранаты разных типов, аптечка, магазин. */}
        <div className="order-3 space-y-1">
          <div className="ufo-label mb-1">Снаряжение</div>
          <div className="space-y-1" data-testid="loadout-bag">
            {items.map((item) => {
              const count = itemCount(soldier, item.id);
              return (
                <div
                  key={item.id}
                  className={`flex items-center gap-2 border px-1.5 py-1 ${count > 0 ? 'border-ufo-accent/50 bg-ufo-accent/5' : 'border-ufo-line/60'}`}
                  data-testid={`loadout-item-${item.id}`}
                  title={item.desc}
                >
                  <ItemIcon
                    id={item.id}
                    className={`h-6 w-6 shrink-0 ${item.id === 'grenade_inc' ? 'text-ufo-warm' : 'text-ufo-accent'}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] leading-tight text-ufo-text">{item.name}</span>
                    <span className="block font-mono text-[9px] text-ufo-dim">
                      {item.weight} кг · взято {count}
                    </span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      className="h-6 w-6 border border-ufo-line text-ufo-text hover:border-ufo-danger disabled:opacity-40"
                      disabled={count === 0}
                      onClick={() => removeItem(soldier.id, item.id)}
                      data-testid={`loadout-remove-${item.id}`}
                      aria-label={`Убрать ${item.name}`}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="h-6 w-6 border border-ufo-line text-ufo-text hover:border-ufo-accent"
                      onClick={() => addItem(soldier.id, item.id)}
                      data-testid={`loadout-add-${item.id}`}
                      aria-label={`Добавить ${item.name}`}
                    >
                      +
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
          <p className="text-[9px] leading-snug text-ufo-dim">
            Зажигательная граната поджигает траву и землю в радиусе 2 — огонь жжёт всех, кто на нём стоит.
          </p>
        </div>
      </div>
    </Panel>
  );
}
