/** Единое состояние игры: экраны, геоскейп, бой, действия игрока. */
import { create } from 'zustand';
import { biomeForMission } from '../logic/biomes';
import { bossFor, campaignComplete, missionFor } from '../logic/missions';
import {
  MEDKIT_HEAL,
  MEDKIT_HEAL_IMPROVED,
  battleLoot,
  battleSalvage,
  checkOutcome,
  createBattle,
  alienTurnStep,
  beginAlienTurn,
  finishAlienTurn,
  freeSearchTurn,
  hasContact,
  moveUnit,
  pathFor,
  reachableFor,
  reload as reloadLogic,
  selectUnit as selectUnitLogic,
  tickObjective,
  setOverwatch,
  fireRocket,
  reviveUnit as reviveLogic,
  shoot,
  stunTarget,
  throwGrenade,
  toggleStance,
  useMedkit,
  unitAt
} from '../logic/battle';
import {
  advanceTime,
  applyBattleReport,
  createGeo,
  hireSoldier,
  launchIntercept,
  normalizeSquad,
  readySoldiers,
  rosterBonus,
  stunUpgrade,
  squadCapacity,
  squadForMission,
  startProduction,
  researchBlocker,
  radarRange,
  buyAircraft as buyAircraftLogic,
  buyUpgrade as buyUpgradeLogic,
  launchSatellite as launchSatelliteLogic,
  missionEnemies,
  missionPersonnel,
  startResearch,
  interrogate,
  threatLevel,
  updateSoldier
} from '../logic/geoscape';
import { addItem, autoEquip, equipArmor, equipWeapon, removeItem } from '../logic/loadout';
import { marketBuy, marketSell } from '../logic/market';
import { fetchMods, type ModIssue } from '../logic/mods';
import { registry } from '../logic/registry';
import { loadGame, saveGame } from '../logic/save';
import type { BattleReport, BattleState, GeoState, Screen, Soldier } from '../logic/types';

interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'warn' | 'good';
}

interface GameStore {
  screen: Screen;
  geo: GeoState;
  battle: BattleState | null;
  report: BattleReport | null;
  toasts: Toast[];
  loadoutSoldierId: string | null;
  /** Боец, на которого просят переключиться: у текущего ещё остались TU. */
  pendingSwitch: string | null;
  seed: number;
  /** Пауза между действиями пришельцев (мс), чтобы игрок видел ход ИИ. */
  alienDelayMs: number;
  /** Идёт генерация карты боя. */
  loading: boolean;
  /** Подключённые JSON-моды и ошибки их разбора. */
  mods: { names: string[]; issues: ModIssue[]; loaded: boolean };
  /** Время последнего автосохранения (мс) — для индикатора в интерфейсе. */
  savedAt: number | null;
  /** Окно сбора отряда перед вылетом; страна — для контракта командного центра. */
  squadPicker: { countryId?: string } | null;

  newGame: (difficulty?: 'норма' | 'сложно') => void;
  continueGame: () => boolean;
  loadMods: () => Promise<void>;
  toMenu: () => void;
  toGeo: () => void;
  advance: (minutes: number) => void;
  intercept: () => void;
  research: (id: string) => void;
  buyAircraft: (modelId: string) => void;
  buyUpgrade: (upgradeId: string) => void;
  launchSatellite: () => void;
  produce: (itemId: string) => void;
  hire: () => void;
  autoEquipSoldier: (soldierId: string) => void;

  openLoadout: (soldierId: string | null) => void;
  changeWeapon: (soldierId: string, weaponId: string) => void;
  changeArmor: (soldierId: string, armorId: string) => void;
  addItemToSoldier: (soldierId: string, itemId: string) => void;
  removeItemFromSoldier: (soldierId: string, itemId: string) => void;

  /** Запуск задания: без страны — обычный перехват, со страной — контракт командного центра. */
  startMission: (countryId?: string) => void;
  openSquadPicker: (countryId?: string) => void;
  closeSquadPicker: () => void;
  /** Включить/выключить бойца в отряде на вылет. */
  toggleSquadMember: (soldierId: string) => void;
  /** Собрать отряд автоматически: самые опытные готовые бойцы. */
  autoSquad: () => void;
  clearSquad: () => void;
  /** Допрос пленного в лаборатории. */
  interrogateCaptive: (species: string) => void;
  marketBuyItem: (id: string) => void;
  marketSellItem: (id: string) => void;
  toggleOverwatch: () => void;
  selectUnit: (id: string) => void;
  /** Смена бойца через интерфейс: если у текущего остались TU, сначала спрашиваем подтверждение. */
  requestSelect: (id: string) => void;
  requestNext: () => void;
  confirmSwitch: () => void;
  cancelSwitch: () => void;
  nextSoldier: () => void;
  moveTo: (x: number, y: number) => void;
  shootAt: (targetId: string, mode: 'snap' | 'aimed') => void;
  /** Стан-луч: оглушить пришельца в пяти клетках, чтобы взять его живым. */
  stunAt: (targetId: string) => void;
  throwGrenadeAt: (x: number, y: number, kind?: 'frag' | 'incendiary') => void;
  fireRocketAt: (x: number, y: number) => void;
  /** Реанимация раненого аптечкой: цель — соседняя клетка. */
  reviveAt: (targetId: string) => void;
  /** Реанимация ближайшего раненого в радиусе шага. */
  reviveNearest: () => void;
  endTurn: () => Promise<void>;
  reloadWeapon: () => void;
  useMedkit: () => void;
  toggleStance: () => void;
  retreat: () => void;
  finishBattle: () => void;
  clearToasts: () => void;
  pushToast: (text: string, kind?: Toast['kind']) => void;
  saveNow: () => void;
}

const initialGeo = createGeo(1);

/** Минимум TU, при котором смена бойца спрашивает подтверждение: меньше — уже нечем действовать. */
export const SWITCH_CONFIRM_TU = 20;

let toastId = 0;

/** Если выбранный боец погиб, выбираем следующего живого. */

/** Снаряжение, изменённое в бою, применяем к юниту на карте: рюкзак работает и во время миссии. */
function syncBattleEquipment(state: { battle: BattleState | null }, soldier: Soldier): BattleState | null {
  const battle = state.battle;
  if (!battle) return battle;
  const unit = battle.units.find((u) => u.id === soldier.id);
  if (!unit) return battle;
  const weapon = registry.weapon(soldier.weaponId);
  const armor = registry.armor(soldier.armorId);
  const medkits = soldier.items.find((it) => it.itemId === 'medkit')?.count ?? 0;
  const grenades = soldier.items.find((it) => it.itemId === 'grenade')?.count ?? 0;
  const incendiaries = soldier.items.find((it) => it.itemId === 'grenade_inc')?.count ?? 0;
  const weaponChanged = unit.weaponId !== soldier.weaponId;
  const mags = soldier.items.find((it) => it.itemId === 'magazine')?.count ?? 0;
  return {
    ...battle,
    units: battle.units.map((u) =>
      u.id !== soldier.id
        ? u
        : {
            ...u,
            weaponId: soldier.weaponId,
            ammo: weaponChanged ? weapon.ammo : Math.min(u.ammo, weapon.ammo),
            // Запас патронов считается по магазинам: иначе смена оружия оставляла «чужие» патроны.
            ammoReserve: weaponChanged ? mags * weapon.ammo : u.ammoReserve,
            armor: armor.armor,
            medkits,
            grenades,
            incendiaries
          }
    )
  };
}

const ensureSelection = (battle: BattleState) => {
  const current = battle.units.find((u) => u.id === battle.selectedId);
  if (current?.alive) return;
  const next = battle.units.find((u) => u.faction === 'xcom' && u.alive);
  battle.selectedId = next ? next.id : null;
};

export const useGame = create<GameStore>((set, get) => ({
  screen: 'menu',
  geo: initialGeo,
  battle: null,
  report: null,
  toasts: [],
  loadoutSoldierId: null,
  pendingSwitch: null,
  seed: 1,
  alienDelayMs: 420,
  loading: false,
  mods: { names: [], issues: [], loaded: false },
  savedAt: null,
  squadPicker: null,

  loadMods: async () => {
    const result = await fetchMods();
    set({ mods: { names: result.names, issues: result.issues, loaded: true } });
    if (result.issues.length) {
      get().pushToast(`Моды: ${result.issues.length} ошибк(и) — подробности в окне «Моды».`, 'warn');
    } else if (result.names.length) {
      get().pushToast(`Подключены моды: ${result.names.join(', ')}.`, 'good');
    }
  },

  pushToast: (text, kind = 'info') =>
    set((state) => ({ toasts: [...state.toasts.slice(-3), { id: ++toastId, text, kind }] })),

  clearToasts: () => set({ toasts: [] }),

  newGame: (difficulty = 'норма') => {
    const seed = Math.floor(Math.random() * 100000);
    set({
      seed,
      geo: createGeo(seed, difficulty),
      battle: null,
      report: null,
      screen: 'geo',
      loadoutSoldierId: null,
      toasts: [{ id: ++toastId, text: 'База «Север» на связи. Первый перехват — по готовности.', kind: 'good' }]
    });
    get().saveNow();
  },

  continueGame: () => {
    const data = loadGame();
    if (!data) return false;
    // Старые сохранения без отряда и пленных: поля досоздаём, выбор чистим от выбывших.
    const geo: GeoState = {
      ...data.geo,
      squadIds: normalizeSquad(data.geo, data.geo.squadIds ?? []),
      captives: data.geo.captives ?? {}
    };
    set({
      geo,
      battle: data.battle,
      screen: data.battle && data.battle.outcome === 'ongoing' ? 'battle' : 'geo',
      report: null
    });
    return true;
  },

  toMenu: () => set({ screen: 'menu' }),

  toGeo: () => {
    set({ screen: 'geo', battle: null, report: null });
    get().saveNow();
  },

  advance: (minutes) => set((state) => ({ geo: advanceTime(state.geo, minutes, state.seed) })),

  intercept: () => {
    const { geo, seed } = get();
    const result = launchIntercept(geo, seed);
    set({ geo: result.geo });
    get().pushToast(result.text, result.success ? 'good' : 'warn');
  },

  research: (id) => {
    const { geo } = get();
    const node = registry.researchNode(id);
    const blocker = node ? researchBlocker(geo, node) : 'тема недоступна';
    if (blocker) {
      get().pushToast(`Исследование невозможно: ${blocker}.`, 'warn');
      return;
    }
    set({ geo: startResearch(geo, id) });
    get().pushToast(`Лаборатория приступила к работе: ${node!.name} (-$${node!.price ?? 0}).`, 'info');
  },

  buyAircraft: (modelId) => {
    const before = get().geo.aircraft.length;
    const geo = buyAircraftLogic(get().geo, modelId);
    set({ geo });
    get().pushToast(
      geo.aircraft.length > before ? `Куплен новый борт (-$${(registry.ship(modelId) as unknown as { cost?: number }).cost ?? 0}).` : 'Покупка невозможна: нет денег, ангар занят или нужна технология.',
      geo.aircraft.length > before ? 'good' : 'warn'
    );
  },

  buyUpgrade: (upgradeId) => {
    const before = get().geo.upgrades.length;
    const geo = buyUpgradeLogic(get().geo, upgradeId);
    set({ geo });
    get().pushToast(
      geo.upgrades.length > before ? 'Улучшение установлено.' : 'Улучшение недоступно: нужна технология или деньги.',
      geo.upgrades.length > before ? 'good' : 'warn'
    );
  },

  launchSatellite: () => {
    const before = get().geo.satellites.length;
    const geo = launchSatelliteLogic(get().geo);
    set({ geo });
    get().pushToast(
      geo.satellites.length > before ? `Спутник на орбите. Зона радара: ${radarRange(geo)}°.` : 'Нет готового спутника на складе.',
      geo.satellites.length > before ? 'good' : 'warn'
    );
  },

  produce: (itemId) => {
    const before = get().geo;
    const geo = startProduction(before, itemId);
    if (geo === before) {
      get().pushToast('Производство недоступно: мастерская занята, нет денег или технологии.', 'warn');
      return;
    }
    set({ geo });
    get().pushToast('Заказ принят в мастерскую.', 'good');
  },

  hire: () => {
    const before = get().geo.soldiers.length;
    const geo = hireSoldier(get().geo);
    set({ geo });
    get().pushToast(
      geo.soldiers.length > before ? `Новый боец: ${geo.soldiers[geo.soldiers.length - 1].name}` : 'Не хватает средств на найм.',
      geo.soldiers.length > before ? 'good' : 'warn'
    );
  },

  autoEquipSoldier: (soldierId) => {
    const { geo } = get();
    const soldier = geo.soldiers.find((s) => s.id === soldierId);
    if (!soldier) return;
    // Автоснаряжение берёт только то, что есть на складе: иначе боец «получал» несуществующий лазер.
    const planned = autoEquip(soldier, geo.completedResearch, geo.storage);
    const weapon = equipWeapon({ ...soldier, items: planned.items }, planned.weaponId, geo.storage);
    if (!weapon.ok) {
      get().pushToast(weapon.reason ?? 'Не удалось сменить оружие.', 'warn');
      return;
    }
    const armor = equipArmor(weapon.soldier, planned.armorId, weapon.storage);
    if (!armor.ok) {
      get().pushToast(armor.reason ?? 'Не удалось сменить броню.', 'warn');
      return;
    }
    const battle = syncBattleEquipment(get(), armor.soldier);
    set({ geo: { ...updateSoldier(geo, armor.soldier), storage: armor.storage }, battle });
    get().pushToast(`${soldier.name}: снаряжение обновлено.`, 'good');
  },

  openLoadout: (soldierId) => set({ loadoutSoldierId: soldierId }),

  changeWeapon: (soldierId, weaponId) => {
    const { geo } = get();
    const soldier = geo.soldiers.find((s) => s.id === soldierId);
    if (!soldier) return;
    const result = equipWeapon(soldier, weaponId, geo.storage);
    if (!result.ok) {
      get().pushToast(result.reason ?? 'Не удалось сменить оружие.', 'warn');
      return;
    }
    const battle = syncBattleEquipment(get(), result.soldier);
    set({ geo: { ...updateSoldier(geo, result.soldier), storage: result.storage }, battle });
    if (soldier.weaponId !== weaponId) {
      get().pushToast(`${soldier.name}: ${registry.weapon(weaponId).name} в руках.`, 'good');
    }
  },

  changeArmor: (soldierId, armorId) => {
    const { geo } = get();
    const soldier = geo.soldiers.find((s) => s.id === soldierId);
    if (!soldier) return;
    const result = equipArmor(soldier, armorId, geo.storage);
    if (!result.ok) {
      get().pushToast(result.reason ?? 'Броня слишком тяжёлая для этого бойца.', 'warn');
      return;
    }
    const battle = syncBattleEquipment(get(), result.soldier);
    set({ geo: { ...updateSoldier(geo, result.soldier), storage: result.storage }, battle });
    if (soldier.armorId !== armorId) {
      get().pushToast(`${soldier.name}: ${registry.armor(armorId).name}.`, 'good');
    }
  },

  addItemToSoldier: (soldierId, itemId) => {
    const { geo } = get();
    const soldier = geo.soldiers.find((s) => s.id === soldierId);
    if (!soldier) return;
    const result = addItem(soldier, itemId);
    if (!result.ok) {
      get().pushToast(result.reason ?? 'Не удалось добавить предмет', 'warn');
      return;
    }
    const battle = syncBattleEquipment(get(), result.soldier);
    set({ geo: updateSoldier(geo, result.soldier), battle });
  },

  removeItemFromSoldier: (soldierId, itemId) => {
    const { geo } = get();
    const soldier = geo.soldiers.find((s) => s.id === soldierId);
    if (!soldier) return;
    const result = removeItem(soldier, itemId);
    if (!result.ok) return;
    const battle = syncBattleEquipment(get(), result.soldier);
    set({ geo: updateSoldier(geo, result.soldier), battle });
  },

  openSquadPicker: (countryId) => {
    const { geo } = get();
    // Пустой выбор заполняем готовыми бойцами: вылет должен начинаться с готового состава.
    const squadIds = normalizeSquad(geo, geo.squadIds ?? []);
    const filled = squadIds.length ? squadIds : readySoldiers(geo).slice(0, squadCapacity(geo)).map((s) => s.id);
    set({ geo: { ...geo, squadIds: filled }, squadPicker: { countryId } });
  },
  closeSquadPicker: () => set({ squadPicker: null }),

  toggleSquadMember: (soldierId) => {
    const { geo } = get();
    const current = normalizeSquad(geo, geo.squadIds ?? []);
    if (current.includes(soldierId)) {
      set({ geo: { ...geo, squadIds: current.filter((id) => id !== soldierId) } });
      return;
    }
    if (current.length >= squadCapacity(geo)) {
      get().pushToast(`В отсеке ${squadCapacity(geo)} места: снимите кого-то перед добавлением.`, 'warn');
      return;
    }
    set({ geo: { ...geo, squadIds: [...current, soldierId] } });
  },

  autoSquad: () => {
    const { geo } = get();
    const picked = [...readySoldiers(geo)]
      .sort((a, b) => b.missions + b.kills - (a.missions + a.kills))
      .slice(0, squadCapacity(geo))
      .map((s) => s.id);
    set({ geo: { ...geo, squadIds: picked } });
  },

  clearSquad: () => set({ geo: { ...get().geo, squadIds: [] } }),

  interrogateCaptive: (species) => {
    const { geo } = get();
    const result = interrogate(geo, species);
    if (!result.ok) {
      get().pushToast(result.reason ?? 'Допрос невозможен.', 'warn');
      return;
    }
    set({ geo: result.geo, squadPicker: null });
    const alien = registry.alien(species);
    if (result.unlocked) {
      const node = registry.researchNode(result.unlocked);
      get().pushToast(`Допрос «${alien.name}»: открыта тема «${node?.name ?? result.unlocked}».`, 'good');
    } else {
      get().pushToast(`Допрос «${alien.name}»: +${result.points} очков исследования.`, 'good');
    }
    get().saveNow();
  },

  startMission: (countryId) => {
    const { geo } = get();
    // Пустой выбор — штаб подставляет первых готовых: вылет не должен упираться в форму.
    const squad = squadForMission(geo);
    if (!squad.length) {
      get().pushToast('Нет бойцов для вылета: все в госпитале или выбыли.', 'warn');
      return;
    }
    // Выбор запоминается: следующий вылет начнётся с того же состава.
    const squadIds = normalizeSquad(geo, squad.map((s) => s.id));
    const country = countryId ? geo.countries.find((c) => c.id === countryId) : undefined;
    // Карта 100×100 генерируется не мгновенно: показываем экран загрузки, затем строим бой.
    set({ screen: 'battle', battle: null, report: null, loading: true, squadPicker: null, geo: { ...geo, squadIds } });
    setTimeout(() => {
      const state = get();
      const missionIndex = state.geo.stats.missions;
      const missionType = missionFor(state.seed, missionIndex);
      const alienIds = missionEnemies(state.geo);
      if (missionType === 'boss') alienIds.push(bossFor(missionIndex));
      const battle = createBattle({
        seed: state.seed + state.geo.time,
        soldiers: squad,
        alienIds,
        threat: threatLevel(state.geo),
        biome: biomeForMission(state.seed, missionIndex),
        missionType,
        rosterBonus: rosterBonus(state.geo.completedResearch),
        medkitHeal: state.geo.completedResearch.includes('xeno_biology') ? MEDKIT_HEAL_IMPROVED : MEDKIT_HEAL,
        psiShield: state.geo.completedResearch.includes('psi_lab'),
        stun: stunUpgrade(state.geo.completedResearch),
        missionName: country
          ? `Задание командного центра: ${country.name}`
          : state.geo.ufo?.crashed
            ? 'Обломки НЛО: сектор «Север»'
            : 'Посадка в пригороде: шоссе 12'
      });
      battle.countryId = countryId;
      battle.contact = hasContact(battle);
      set({ battle, loading: false });
      get().saveNow();
    }, 40);
  },

  selectUnit: (id) => {
    const { battle } = get();
    if (!battle || battle.phase !== 'player') return;
    selectUnitLogic(battle, id);
    set({ battle: { ...battle, events: [] } });
  },

  requestSelect: (id) => {
    const { battle } = get();
    if (!battle || battle.phase !== 'player') return;
    const current = battle.units.find((u) => u.id === battle.selectedId);
    const target = battle.units.find((u) => u.id === id);
    if (!target || target.faction !== 'xcom' || !target.alive || target.downed) return;
    if (current && current.id !== id && current.faction === 'xcom' && current.alive && current.tu >= SWITCH_CONFIRM_TU) {
      set({ pendingSwitch: id });
      return;
    }
    get().selectUnit(id);
  },

  requestNext: () => {
    const { battle } = get();
    if (!battle || battle.phase !== 'player') return;
    const squad = battle.units.filter((u) => u.faction === 'xcom' && u.alive);
    if (squad.length < 2) return;
    const currentIndex = squad.findIndex((u) => u.id === battle.selectedId);
    const ordered = [...squad.slice(currentIndex + 1), ...squad.slice(0, currentIndex + 1)];
    const next = ordered.find((u) => u.tu > 0 && u.id !== battle.selectedId) ?? ordered.find((u) => u.id !== battle.selectedId);
    if (next) get().requestSelect(next.id);
  },

  confirmSwitch: () => {
    const id = get().pendingSwitch;
    set({ pendingSwitch: null });
    if (id) get().selectUnit(id);
  },

  cancelSwitch: () => set({ pendingSwitch: null }),

  nextSoldier: () => {
    const { battle } = get();
    if (!battle || battle.phase !== 'player') return;
    const squad = battle.units.filter((u) => u.faction === 'xcom' && u.alive);
    if (!squad.length) return;
    const currentIndex = squad.findIndex((u) => u.id === battle.selectedId);
    const ordered = [...squad.slice(currentIndex + 1), ...squad.slice(0, currentIndex + 1)];
    const next = ordered.find((u) => u.tu > 0) ?? ordered[0];
    selectUnitLogic(battle, next.id);
    set({ battle: { ...battle, events: [] } });
  },

  moveTo: (x, y) => {
    const { battle } = get();
    if (!battle || !battle.selectedId || battle.phase !== 'player') return;
    const occupant = unitAt(battle, x, y);
    if (occupant && occupant.faction === 'alien' && battle.visible[battle.map.w * y + x]) {
      // Клик по пришельцу в режиме движения больше не стреляет: сначала выберите «Огонь».
      get().pushToast('Клетка занята пришельцем: выберите «Огонь» или «Прицел».', 'warn');
      return;
    }
    const path = pathFor(battle, battle.selectedId, { x, y });
    if (path.length < 2) return;
    const unit = battle.units.find((u) => u.id === battle.selectedId)!;
    const result = moveUnit(battle, unit.id, path);
    if (!result.ok) {
      if (result.reason) get().pushToast(result.reason, 'warn');
      return;
    }
    if (result.interrupted) get().pushToast(`${unit.name}: движение прервано — реакционный огонь!`, 'warn');
    ensureSelection(battle);
    checkOutcome(battle);
    set({ battle: { ...battle } });
    if (battle.outcome !== 'ongoing') get().finishBattle();
  },

  shootAt: (targetId, mode) => {
    const { battle } = get();
    if (!battle || !battle.selectedId || battle.phase !== 'player') return;
    const shooter = battle.units.find((u) => u.id === battle.selectedId)!;
    const result = shoot(battle, battle.selectedId, targetId, mode);
    if (!result.log) return;
    battle.contact = hasContact(battle);
    ensureSelection(battle);
    set({ battle: { ...battle } });
    get().pushToast(`${shooter.name}: ${result.hit ? `попадание, ${result.damage}` : 'промах'} (шанс ${result.chance}%)`, result.hit ? 'good' : 'warn');
    if (battle.outcome !== 'ongoing') get().finishBattle();
  },

  stunAt: (targetId) => {
    const { battle } = get();
    if (!battle || !battle.selectedId || battle.phase !== 'player') return;
    const shooter = battle.units.find((u) => u.id === battle.selectedId)!;
    const target = battle.units.find((u) => u.id === targetId);
    const result = stunTarget(battle, battle.selectedId, targetId);
    if (!result.ok) {
      get().pushToast(`Стан-луч не сработал: ${result.reason ?? 'нет цели'}.`, 'warn');
      return;
    }
    battle.contact = hasContact(battle);
    ensureSelection(battle);
    set({ battle: { ...battle } });
    get().pushToast(
      result.hit
        ? `${shooter.name}: ${target?.name ?? 'пришелец'} оглушён — берите живым (шанс ${result.chance}%).`
        : `${shooter.name}: стан-луч мимо (шанс ${result.chance}%).`,
      result.hit ? 'good' : 'warn'
    );
    if (battle.outcome !== 'ongoing') get().finishBattle();
  },

  throwGrenadeAt: (x, y, kind = 'frag') => {
    const { battle } = get();
    if (!battle || !battle.selectedId || battle.phase !== 'player') return;
    const result = throwGrenade(battle, battle.selectedId, x, y, kind);
    battle.contact = hasContact(battle);
    if (!result.ok) {
      get().pushToast(
        result.reason
          ? `Бросок не вышел: ${result.reason}.`
          : kind === 'incendiary'
            ? 'Зажигательная недоступна: нет заряда или мало TU.'
            : 'Граната недоступна: нет заряда или мало TU.',
        'warn'
      );
      return;
    }
    ensureSelection(battle);
    set({ battle: { ...battle } });
    get().pushToast(
      kind === 'incendiary' ? `Поджог: ${result.damage} урона, огонь на 4 хода.` : `Взрыв: суммарный урон ${result.damage}.`,
      'good'
    );
    if (battle.outcome !== 'ongoing') get().finishBattle();
  },

  fireRocketAt: (x, y) => {
    const { battle } = get();
    if (!battle || !battle.selectedId || battle.phase !== 'player') return;
    const result = fireRocket(battle, battle.selectedId, x, y);
    if (!result.ok) {
      get().pushToast(result.reason ?? 'Ракета недоступна.', 'warn');
      return;
    }
    battle.contact = hasContact(battle);
    ensureSelection(battle);
    set({ battle: { ...battle } });
    get().pushToast(`Ракета: урон ${result.damage} по площади ${result.radius}.`, 'good');
    if (battle.outcome !== 'ongoing') get().finishBattle();
  },

  reviveAt: (targetId) => {
    const { battle } = get();
    if (!battle || !battle.selectedId || battle.phase !== 'player') return;
    const result = reviveLogic(battle, battle.selectedId, targetId);
    if (!result.ok) {
      get().pushToast(result.reason ?? 'Реанимация недоступна.', 'warn');
      return;
    }
    battle.contact = hasContact(battle);
    set({ battle: { ...battle } });
    get().pushToast('Раненый в строю: действовать сможет со следующего хода.', 'good');
    if (battle.outcome !== 'ongoing') get().finishBattle();
  },

  reviveNearest: () => {
    const { battle } = get();
    if (!battle || !battle.selectedId) return;
    const medic = battle.units.find((u) => u.id === battle.selectedId);
    if (!medic) return;
    const target = battle.units.find(
      (u) => u.faction === 'xcom' && u.downed && Math.max(Math.abs(u.x - medic.x), Math.abs(u.y - medic.y)) <= 1
    );
    if (!target) {
      get().pushToast('Рядом нет раненого: подойдите к нему вплотную.', 'warn');
      return;
    }
    get().reviveAt(target.id);
  },

  /** Ход пришельцев идёт по шагам с паузой: игрок видит, что происходит. */
  endTurn: async () => {
    const { battle, alienDelayMs } = get();
    if (!battle || battle.phase === 'alien' || battle.outcome !== 'ongoing') return;

    // Оборона тикает в конце хода игрока, даже если пришельцев ещё не видно.
    tickObjective(battle);
    if (battle.outcome !== 'ongoing') {
      set({ battle: { ...battle } });
      get().finishBattle();
      return;
    }

    // Пока пришельцы не замечены, ход пришельцев не запускается: идёт свободный поиск.
    if (!hasContact(battle)) {
      freeSearchTurn(battle);
      ensureSelection(battle);
      set({ battle: { ...battle } });
      get().pushToast('Пришельцы не обнаружены: отряд продолжает поиск.', 'info');
      get().saveNow();
      return;
    }

    beginAlienTurn(battle);
    set({ battle: { ...battle } });

    const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

    let more = true;
    while (more) {
      await pause(alienDelayMs);
      const current = get().battle;
      if (!current || current.outcome !== 'ongoing') break;
      more = alienTurnStep(current);
      ensureSelection(current);
      set({ battle: { ...current } });
      if (current.outcome !== 'ongoing') {
        get().finishBattle();
        return;
      }
    }

    await pause(Math.round(alienDelayMs * 0.6));
    const current = get().battle;
    if (!current || current.outcome !== 'ongoing') return;
    finishAlienTurn(current);
    ensureSelection(current);
    set({ battle: { ...current } });
    if (current.outcome !== 'ongoing') get().finishBattle();
    else get().saveNow();
  },

  toggleOverwatch: () => {
    const { battle } = get();
    if (!battle || !battle.selectedId || battle.phase !== 'player') return;
    if (!setOverwatch(battle, battle.selectedId)) {
      get().pushToast('Для наблюдения нужны патроны и запас TU.', 'warn');
      return;
    }
    set({ battle: { ...battle } });
  },

  marketBuyItem: (id) => {
    const { geo } = get();
    const next = marketBuy(geo, id);
    if (next === geo) {
      get().pushToast('Покупка недоступна: не хватает денег или товара нет в продаже.', 'warn');
      return;
    }
    set({ geo: next });
    get().saveNow();
  },

  marketSellItem: (id) => {
    const { geo } = get();
    const next = marketSell(geo, id);
    if (next === geo) {
      get().pushToast('Продавать нечего.', 'warn');
      return;
    }
    set({ geo: next });
    get().saveNow();
  },

  reloadWeapon: () => {
    const { battle } = get();
    if (!battle || !battle.selectedId || battle.phase !== 'player') return;
    if (!reloadLogic(battle, battle.selectedId)) {
      get().pushToast('Перезарядка невозможна.', 'warn');
      return;
    }
    set({ battle: { ...battle } });
  },

  useMedkit: () => {
    const { battle } = get();
    if (!battle || !battle.selectedId || battle.phase !== 'player') return;
    if (!useMedkit(battle, battle.selectedId)) {
      get().pushToast('Аптечка не нужна или недоступна.', 'warn');
      return;
    }
    set({ battle: { ...battle } });
  },

  toggleStance: () => {
    const { battle } = get();
    if (!battle || !battle.selectedId || battle.phase !== 'player') return;
    toggleStance(battle, battle.selectedId);
    set({ battle: { ...battle } });
  },

  retreat: () => {
    const { battle } = get();
    if (!battle) return;
    battle.outcome = 'lose';
    battle.log.unshift('Отряд отошёл на базу. Операция прервана.');
    set({ battle: { ...battle } });
    get().finishBattle();
  },

  finishBattle: () => {
    const { battle, geo } = get();
    if (!battle) return;
    const kills = battle.units.filter((u) => u.faction === 'alien' && !u.alive).length;
    const losses = battle.units.filter((u) => u.faction === 'xcom' && !u.alive).length;
    const report: BattleReport = {
      outcome: battle.outcome === 'win' ? 'win' : 'lose',
      missionName: battle.missionName,
      kills,
      losses,
      turns: battle.turn,
      salvage: battleSalvage(battle),
      loot: battleLoot(battle),
      countryId: battle.countryId,
      capturedAliens:
        battle.outcome === 'win'
          ? battle.units
              .filter((u) => u.faction === 'alien' && u.alive && (u.stunTurns ?? 0) > 0)
              .map((u) => u.alienId ?? 'grey')
          : []
    };
    report.personnel = missionPersonnel(geo, report);
    const campaignWon = campaignComplete(battle);
    if (campaignWon) report.campaignWon = true;

    const killMap: Record<string, number> = {};
    for (const unit of battle.units) {
      if (unit.faction === 'xcom') killMap[unit.id] = unit.kills;
    }

    const wounded = battle.units.filter((u) => u.faction === 'xcom' && u.medevaced).map((u) => u.id);
    report.wounded = wounded;
    const deadIds = new Set(battle.units.filter((u) => u.faction === 'xcom' && !u.alive).map((u) => u.id));
    const nextGeo: GeoState = {
      ...applyBattleReport(geo, report, killMap),
      soldiers: geo.soldiers.map((soldier) => (deadIds.has(soldier.id) ? { ...soldier, alive: false } : soldier)),
      campaignWon: geo.campaignWon || campaignWon
    };

    set({ geo: nextGeo, battle, report, screen: 'result' });
    const staff = report.personnel;
    if (campaignWon) {
      get().pushToast('Королева улья уничтожена. Вторжение остановлено: кампания завершена.', 'good');
    }
    if (staff && staff.scientists + staff.engineers > 0) {
      get().pushToast(`Штаб прислал подкрепление: учёных +${staff.scientists}, инженеров +${staff.engineers}.`, 'good');
    }
    saveGame(nextGeo, null);
  },

  saveNow: () => {
    const { geo, battle, screen } = get();
    if (saveGame(geo, screen === 'battle' ? battle : null)) set({ savedAt: Date.now() });
  }
}));

export const selectSoldier = (geo: GeoState, id: string | null): Soldier | undefined =>
  geo.soldiers.find((s) => s.id === id);

export const currentReachable = () => {
  const { battle } = useGame.getState();
  if (!battle || !battle.selectedId) return null;
  return reachableFor(battle, battle.selectedId);
};
