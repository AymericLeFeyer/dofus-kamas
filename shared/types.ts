// Types partagés entre le serveur et l'interface.

export type Formula = 'community' | 'linear';

export interface TeamMember { name: string; pp: number }

export interface Settings {
  /** Ta team actuelle : sert de prospection par défaut aux nouvelles sessions. */
  team: TeamMember[];
  /** Team simulée : prospection de chaque personnage (1 à 8). */
  sim: { enabled: boolean; pps: number[] };
  formula: Formula;
  /** Part des ventes quotidiennes (ventes 30 j ÷ 30) que tu peux écouler chaque jour, de 0 à 1. */
  marketShare: number;
  server: string;
  /** Ressources masquées dans les tableaux des zones (toutes zones). */
  hidden: number[];
  /** Taxe de l'HDV à la vente, de 0 à 1. */
  hdvTax: number;
  /** Serveur de l'HDV communautaire Huzounet (id de serveur Dofus). */
  huzServer: number;
  /** Familiers : prix d'une Croquette enrichie sur ton serveur. */
  petCroquette: number;
  /** Familiers : budget maximum pour monter un familier du niveau 1 au niveau 100 (null : pas de plafond). */
  petBudget: number | null;
  /** Familiers : ressources favorites (par nom), affichées en premier. */
  /** Familiers : ressources cachées de la Nourriture (jamais rentables), par nom. */
  petHidden: string[];
  /** Ressources favorites (Nourriture) : en tête de liste, par nom. */
  petFavorites: string[];
  /** Team farm : ids des personnages (Mes personnages), dans l'ordre ; `team` en est recalculée. */
  farmTeam: number[];
}

export const DEFAULT_SETTINGS: Settings = {
  team: Array.from({ length: 8 }, (_, i) => ({ name: `Perso ${i + 1}`, pp: 100 })),
  sim: { enabled: false, pps: Array(8).fill(200) },
  formula: 'community',
  marketShare: 1,
  server: '',
  hidden: [],
  hdvTax: 0.02,
  huzServer: 292,
  petCroquette: 20000,
  petBudget: null,
  petHidden: [],
  petFavorites: [],
  farmTeam: [],
};

export interface ZoneSummary {
  id: number;
  name: string;
  areaId: number;
  areaName: string;
  level: number;
  monsterCount: number;
  dungeon: boolean;
  sessions: number;
  lastSession: string | null;
}

/** base : drop normal ; job : métier requis (viandes…) ; anomaly : anomalie temporelle ; global : tous les monstres (Éklâmes…). */
export type DropKind = 'base' | 'job' | 'anomaly' | 'global';

export interface MonsterDrop {
  itemId: number;
  rate: number;
  kind?: DropKind;
  jobId?: number;
  dungeon?: boolean;
  subarea?: number;
}

/** Comment un objet tombe dans une zone : type de drop et précision affichée (« Chasseur », « taux variable »…). */
export interface DropInfo { kind: DropKind; label?: string }
export interface Monster {
  id: number;
  name: string;
  img: string;
  levelMin: number;
  levelMax: number;
  boss: boolean;
  drops: MonsterDrop[];
}

export interface Item { id: number; name: string; img: string; level: number; typeName: string }

export interface Price {
  itemId: number; price: number | null; sales30: number | null; at: string;
  /** 'huzounet' : prix lu sur son HDV communautaire (null : saisi à la main). */
  source?: string | null;
  /** Date de l'observation chez Huzounet. */
  observedAt?: string | null;
}

export interface Session {
  id: number;
  subareaId: number;
  startedAt: string;
  durationMin: number;
  fights: number;
  /** Prospection de chaque personnage pendant la session. */
  team: number[];
  /** Kamas gagnés directement en combat. */
  kamas: number;
  note: string;
  drops: Record<number, number>;
}

export interface ZoneDetail {
  zone: ZoneSummary;
  monsters: Monster[];
  items: Item[];
  prices: Record<number, Price>;
  sessions: Session[];
  /** Type de drop de chaque objet de la zone (absent : drop normal). */
  info: Record<number, DropInfo>;
}

export interface Overview {
  zones: ZoneSummary[];
  /** Taux de base (%) de chaque objet, par zone : zoneId → itemId → taux des monstres qui le lâchent. */
  rates: Record<number, Record<number, number[]>>;
  items: Item[];
  prices: Record<number, Price>;
  sessions: Session[];
}

export interface Live {
  subareaId: number;
  startedAt: number;
  /** Temps cumulé avant la dernière reprise, en ms. */
  elapsedMs: number;
  /** Début de la course en cours (null si en pause). */
  runningSince: number | null;
  fights: number;
}

export interface Meta {
  settings: Settings;
  sync: { running: boolean; at: string | null; error: string | null; zones: number };
  live: Live | null;
}

export interface PriceRow extends Item { category: HdvCategory; price: number | null; sales30: number | null; at: string | null; source: string | null; observedAt: string | null; history: { price: number | null; sales30: number | null; at: string }[]; zones: string[] }

// --- équipements : brisage et craft + FM + revente ---

export interface Ingredient { itemId: number; qty: number }

export interface Gear {
  itemId: number;
  addedAt: string;
  /** Recette DofusDB (null : l'objet ne se crafte pas). */
  ingredients: Ingredient[] | null;
  job: string | null;
  /** Coût du craft saisi à la main ; remplace le calcul par les ressources. */
  craftManual: number | null;
  /** Coût de la FM (runes, orbes…) pour l'objet revendu. */
  fmCost: number | null;
  /** Prix de revente de l'objet après FM. */
  fmPrice: number | null;
  note: string;
}

/** Un brisage : le coefficient affiché par le briseur et la valeur estimée des runes, par objet. */
export interface Break {
  id: number;
  itemId: number;
  at: string;
  /** Coefficient de brisage, en % (100 = 100 %). */
  coef: number;
  /** Valeur estimée des runes obtenues, par objet. */
  runes: number;
  qty: number;
  /** Coût de revient d'un objet au moment du brisage. */
  cost: number | null;
  note: string;
}

export interface GearData { gear: Gear[]; items: Record<number, Item>; prices: Record<number, Price>; breaks: Break[] }

// --- familiers ---

/** XP donnée à un familier par une unité de ressource (tableau Jeuxonline), avec l'objet DofusDB s'il est trouvé. */
export interface PetFood { name: string; xp: number; item: Item | null }

export interface PetData {
  foods: PetFood[];
  prices: Record<number, Price>;
  state: { at: string | null; error: string | null; running: boolean; source: string; sourceName: string };
}

/** Familier candidat à la revente au niveau 100. */
export interface PetCandidate {
  itemId: number;
  addedAt: string;
  price1: number | null;
  price100: number | null;
  /** Nombre vendu sur 30 jours à l'HDV (saisi), pour juger de la demande. */
  sales30: number | null;
  /** Obtention : ressource à échanger (souvent 100 unités) ; son prix vient de l'HDV. */
  obtainItem: number | null;
  obtainQty: number;
  /** Coût d'obtention saisi à la main (remplace ressource × quantité). */
  obtainManual: number | null;
  /** Coût d'acquisition par défaut : l'obtention (une seule fois par compte) au lieu de l'achat niveau 1. */
  useObtain: boolean;
  /** Succès requis, remarques. */
  note: string;
  /** Personnages qui ont déjà obtenu ce familier (ids). */
  obtainedBy: number[];
  /** D'où vient le familier selon DofusDB (null : pas encore lu). */
  sources: PetSource[] | null;
}

/** Une façon d'obtenir un familier d'après DofusDB : succès, quête ou monstre qui le donne. */
export interface PetSource { kind: 'succes' | 'quete' | 'monstre'; id: number; name: string; detail?: string }

export interface PetCandidates { candidates: PetCandidate[]; items: Record<number, Item>; prices: Record<number, Price> }

/** Serveurs de l'HDV communautaire Huzounet. */
export const HUZ_SERVERS: Record<number, string> = {
  351: 'Brial', 353: 'Dakal', 295: 'Draconiros', 294: 'Hell Mina', 291: 'Imagiro', 355: 'Kourial',
  354: 'Mikhal', 50: 'Ombre', 292: 'Orukam', 350: 'Rafal', 352: 'Salar', 290: 'Tal Kasha', 293: 'Tylezia',
};

/** `kept` : prix Huzounet ignorés parce que ton relevé est plus récent. */
export interface HuzResult { updated: number; missing: number; stale: number; kept: number }

/** Les hôtels des ventes du jeu, tels qu'on les distingue ici. */
export type HdvCategory = 'ressources' | 'consommables' | 'equipements' | 'animaux';

/** Une ligne mise en vente : `count` lots de `lot` unités, à `price` kamas le lot. */
/** Une ligne à l'HDV : `count` lots de `lot` à `price` le lot ; `cost` = montant engagé pour obtenir un lot (null = pas renseigné). */
export interface Listing {
  id: number; itemId: number; lot: number; count: number; price: number;
  listedAt: string; soldAt: string | null; note: string; cost: number | null;
}

export interface ListingItem extends Item { category: HdvCategory }

export interface Listings { listings: Listing[]; items: Record<number, ListingItem>; prices: Record<number, Price> }

/** Classes jouables. */
export const BREEDS = ['Crâ', 'Ecaflip', 'Eliotrope', 'Eniripsa', 'Enutrof', 'Féca', 'Forgelance', 'Huppermage', 'Iop', 'Osamodas',
  'Ouginak', 'Pandawa', 'Roublard', 'Sacrieur', 'Sadida', 'Sram', 'Steamer', 'Xélor', 'Zobal'] as const;

/** Un de mes personnages. `skin` : image (data URL ou adresse) ; `skinLink` : lien Barbofus, ouvert au clic. */
export interface Character { id: number; name: string; breed: string; level: number; pp: number; skin: string | null; skinLink: string | null }

export interface Characters { characters: Character[]; farmTeam: number[] }
