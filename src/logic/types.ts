/** Общие типы игровых данных: карта, юниты, бой, геоскейп. */

export type GroundKind = 'grass' | 'dirt' | 'road' | 'floor' | 'metal' | 'sand' | 'snow' | 'concrete';

/** Биом боя: от него зависят рельеф, палитра, погода и плотность объектов. */
export type Biome = 'forest' | 'desert' | 'city' | 'arctic' | 'port' | 'ufo';

/** Погода влияет на видимость и на то, что видит игрок в брифинге. */
export type Weather = 'clear' | 'fog' | 'rain' | 'snow' | 'dust';

export type ObjectKind = 'tree' | 'rock' | 'crate' | 'barrel' | 'wall' | 'ufo-wall' | 'debris';

export interface Tile {
  ground: GroundKind;
  /** Высота поверхности в условных единицах (0 — базовая). */
  height: number;
  object: ObjectKind | null;
  /** Прочность объекта: 0 — неразрушимый. */
  objHp: number;
  /** Бонус укрытия 0..40. */
  cover: number;
}

export interface GameMap {
  w: number;
  h: number;
  tiles: Tile[];
  /** Точки высадки отряда и зона появления пришельцев. */
  spawn: { x: number; y: number }[];
  alienSpawn: { x: number; y: number }[];
  missionName: string;
  /** Биом карты: лес, пустыня, город, арктика, порт или интерьер НЛО. */
  biome?: Biome;
  /** Погода боя: туман, дождь, снег или пыльная буря. */
  weather?: Weather;
  /** Артефакты, разбросанные у места падения. */
  pickups: { x: number; y: number; kind: PickupKind }[];
}

export type PickupKind = 'stim' | 'adrenaline' | 'focus' | 'alloy' | 'elerium' | 'medkit';

export interface Pickup {
  id: string;
  x: number;
  y: number;
  kind: PickupKind;
  taken: boolean;
}

export type Faction = 'xcom' | 'alien';

export interface UnitStats {
  hp: number;
  tu: number;
  energy: number;
  aim: number;
  reaction: number;
  strength: number;
}

export interface BattleUnit {
  id: string;
  name: string;
  faction: Faction;
  alienId?: string;
  /** Класс бойца переносится в бой: от него зависят пассивные бонусы. */
  classId?: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  tu: number;
  maxTu: number;
  energy: number;
  maxEnergy: number;
  morale: number;
  aim: number;
  reaction: number;
  armor: number;
  weaponId: string;
  ammo: number;
  ammoReserve: number;
  grenades: number;
  /** Зажигательные гранаты: огонь по площади вместо осколков. */
  incendiaries?: number;
  medkits: number;
  /** Ракеты к ракетнице: у тяжёлого оружия их две сверх рюкзака. */
  rockets?: number;
  stance: 'stand' | 'crouch';
  /** Тяжело ранен и ждёт реанимации: не действует, но ещё не погиб. */
  downed?: boolean;
  /** Сколько ходов осталось до смерти без реанимации. */
  bleedOut?: number;
  /** Бойца вынесли с поля боя: после миссии он уходит в госпиталь. */
  medevaced?: boolean;
  /** Боец в режиме наблюдения: стреляет по движущимся пришельцам в их ход. */
  overwatch?: boolean;
  /** Сколько ходов пришелец оглушён стан-лучом: пропускает ходы и не стреляет. */
  stunTurns?: number;
  alive: boolean;
  /** Последняя известная позиция для ИИ пришельцев. */
  lastKnown?: { x: number; y: number };
  /** Бонус к меткости от приказа надзирателя: живёт один ход пришельцев. */
  aimBonus?: number;
  /** Перезарядка способности командира в ходах пришельцев. */
  abilityCooldown?: number;
  kills: number;
  shots: number;
  hits: number;
}

export interface ShotResult {
  hit: boolean;
  damage: number;
  chance: number;
  killed: boolean;
  log: string;
}

export type BattleEvent =
  | { type: 'shot'; from: { x: number; y: number }; to: { x: number; y: number }; hit: boolean; faction: Faction }
  | { type: 'explosion'; x: number; y: number; radius: number }
  | { type: 'move'; id: string; path: { x: number; y: number }[] }
  | { type: 'death'; id: string; x: number; y: number; faction: Faction }
  | { type: 'down'; id: string; x: number; y: number }
  | { type: 'revive'; x: number; y: number }
  | { type: 'heal'; x: number; y: number }
  | { type: 'psionic'; from: { x: number; y: number }; to: { x: number; y: number } }
  | { type: 'stun'; from: { x: number; y: number }; to: { x: number; y: number }; hit: boolean }
  | { type: 'pickup'; x: number; y: number; kind: PickupKind };

export type MissionType =
  | 'eliminate'
  | 'recover'
  | 'capture'
  | 'defend'
  | 'hack'
  | 'rescue'
  | 'escort'
  | 'boss';

/** Цель операции: считается по состоянию боя, а не отдельным счётчиком в UI. */
export interface MissionObjective {
  type: MissionType;
  title: string;
  desc: string;
  goal: number;
  progress: number;
  /** Для обороны: сколько ходов осталось продержаться. */
  turnsLeft?: number;
  /** Точка интереса: терминал, пилот или зона эвакуации. */
  point?: { x: number; y: number; r: number };
  /** Зона, куда должен вернуться отряд (эскорт). */
  zone?: { x: number; y: number; r: number };
  /** Пришелец-цель для миссии с командиром. */
  targetId?: string;
}

export interface BattleState {
  map: GameMap;
  units: BattleUnit[];
  selectedId: string | null;
  turn: number;
  phase: 'player' | 'alien';
  visible: boolean[];
  explored: boolean[];
  log: string[];
  missionName: string;
  outcome: 'ongoing' | 'win' | 'lose';
  seed: number;
  /** Огневые очаги: клетки, которые горят. */
  fires: { x: number; y: number; turns: number }[];
  /** События последнего действия — 3D-сцена проигрывает по ним эффекты. */
  events: BattleEvent[];
  /** Какой по счёту пришелец уже сходил в текущей фазе ИИ. */
  alienCursor?: number;
  /** Артефакты на карте. */
  pickups: Pickup[];
  /** Добыча, собранная за бой. */
  loot: Record<string, number>;
  /** Есть ли визуальный контакт с пришельцами (до него идёт свободный поиск). */
  contact: boolean;
  /** Страна, чьё задание выполняется. */
  countryId?: string;
  /** Уровень угрозы, с которым собрана миссия: влияет на меткость и собранность пришельцев. */
  threat?: number;
  /** Сколько HP восстанавливает аптечка: растёт после «Ксенобиологии». */
  medkitHeal?: number;
  /** Изучена пси-защита: пси-удары Серых бьют по морали вдвое слабее. */
  psiShield?: boolean;
  /** Дальность стан-луча в клетках: 5 по штату, 7 после «Резонатора». */
  stunRange?: number;
  /** Прибавка к шансу стан-луча в процентных пунктах. */
  stunChanceBonus?: number;
  /** На сколько ходов выключается пришелец. */
  stunTurns?: number;
  /** Цель операции: зачистка, сбор, захват, оборона, взлом, спасение, эскорт или командир. */
  objective?: MissionObjective;
}

export interface Soldier {
  id: string;
  name: string;
  rank: string;
  /** Идентификатор звания в таблице `RANKS` (для бонусов и прогресса). */
  rankId?: string;
  /** Минуты в госпитале: пока > 0, боец не летает на задания. */
  injury?: number;
  stats: UnitStats;
  missions: number;
  kills: number;
  weaponId: string;
  armorId: string;
  /** Класс бойца: штурмовик, снайпер, пулемётчик, медик, инженер или псионик. */
  classId?: string;
  items: { itemId: string; count: number }[];
  alive: boolean;
}

export interface BaseBuilding {
  id: string;
  name: string;
  level: number;
}

export interface ResearchNode {
  id: string;
  name: string;
  cost: number;
  requires: string[];
  unlocks: string[];
  dossier: string;
  /** Стоимость открытия темы в долларах. */
  price?: number;
  /** Трофеи, которые списываются со склада при старте исследования. */
  requiresItems?: Record<string, number>;
}

export interface Aircraft {
  id: string;
  modelId: string;
  name: string;
  ready: boolean;
  fuel: number;
  hp: number;
}

export interface Satellite {
  id: string;
  region: string;
}

export interface Country {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Паника 0..100: растёт от нападений, падает от успешных операций. */
  panic: number;
  /** Суточное финансирование страны. */
  funding: number;
  missions: number;
  saved: number;
}

export interface UfoContact {
  id: string;
  lat: number;
  lon: number;
  hp: number;
  detected: boolean;
  crashed: boolean;
  target: 'base' | 'city';
}

export interface GeoState {
  time: number;
  money: number;
  scientists: number;
  engineers: number;
  base: { name: string; lat: number; lon: number; buildings: BaseBuilding[] };
  soldiers: Soldier[];
  completedResearch: string[];
  research: { id: string; progress: number } | null;
  production: { itemId: string; progress: number } | null;
  storage: Record<string, number>;
  ufo: UfoContact | null;
  /** Флагман: зеркало первого исправного борта, используется интерфейсом. */
  interceptor: { ready: boolean; fuel: number; hp: number };
  aircraft: Aircraft[];
  satellites: Satellite[];
  /** Страны-спонсоры и их задания. */
  countries: Country[];
  /** Купленные улучшения техники. */
  upgrades: string[];
  stats: { missions: number; wins: number; losses: number; kills: number; ufosDown: number };
  log: string[];
  difficulty: 'норма' | 'сложно';
  /** Бойцы, выбранные на вылет. Пусто — штаб берёт первых готовых. */
  squadIds?: string[];
  /** Пленные пришельцы на «Содержании»: id вида → количество. */
  captives?: Record<string, number>;
  /** Королева уничтожена: кампания пройдена. */
  campaignWon?: boolean;
}

export type Screen = 'menu' | 'geo' | 'battle' | 'result';

export interface BattleReport {
  outcome: 'win' | 'lose';
  missionName: string;
  kills: number;
  losses: number;
  turns: number;
  salvage: number;
  /** Трофеи, добытые в бою: идут на склад. */
  loot?: Record<string, number>;
  /** Задание какой страны выполнялось. */
  countryId?: string;
  /** Бойцы, вынесенные с поля боя ранеными: уходят в госпиталь. */
  wounded?: string[];
  /** Подкрепление из штаба за операцию: учёные ускоряют исследования, инженеры — мастерскую. */
  personnel?: { scientists: number; engineers: number };
  /** Пленные, доставленные в «Содержание»: вид → количество. */
  captured?: Record<string, number>;
  /** Виды пришельцев, вынесенных с поля живыми: их оглушили и не добили. */
  capturedAliens?: string[];
  /** Победа над королевой: кампания завершена. */
  campaignWon?: boolean;
}
