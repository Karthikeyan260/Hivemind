/**
 * Raja Rani (Raja Rani Chor Police, "Kings & Thieves"): the Indian chit game.
 *
 * Every round the chits are shuffled and each player secretly gets one: Raja 1000, Rani 900, Mantri 800,
 * Senapati 700, Police 500, Thief 0 (4 players: Raja, Mantri, Police, Thief; 5 adds Rani; 6 adds Senapati).
 * Only the Police shows themselves; everyone else stays hidden and the Police must find the Thief among
 * them. Right: all keep their chit's points (the Thief gets nothing). Wrong: the Police and the Thief swap:
 * the Thief walks off with the Police's 500 and the Police gets nothing. After the set number of rounds,
 * the top score wins.
 *
 * Pure: shuffles come from the caller (the host's browser), so tests are repeatable. The host's browser
 * runs these rules and sends each player only their own chit (plus who the Police is) until a round ends.
 */
export type RajaColor = "red" | "blue" | "green" | "yellow" | "purple" | "orange";
export const RAJA_COLORS: RajaColor[] = ["red", "blue", "green", "yellow", "purple", "orange"];
export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 6;
export const ROUND_CHOICES = [5, 10, 15] as const;

export type Role = "raja" | "rani" | "mantri" | "senapati" | "police" | "thief";
export const ROLES: Record<Role, { label: string; points: number; emoji: string }> = {
  raja: { label: "Raja", points: 1000, emoji: "👑" },
  rani: { label: "Rani", points: 900, emoji: "👸" },
  mantri: { label: "Mantri", points: 800, emoji: "📜" },
  senapati: { label: "Senapati", points: 700, emoji: "⚔️" },
  police: { label: "Police", points: 500, emoji: "👮" },
  thief: { label: "Thief", points: 0, emoji: "🦹" },
};
/** The chits for a table of n players. */
export function chitsFor(n: number): Role[] {
  const base: Role[] = ["raja", "mantri", "police", "thief"];
  if (n >= 5) base.splice(1, 0, "rani");
  if (n >= 6) base.splice(3, 0, "senapati");
  return base;
}

export type RajaSeat = { id: string; name: string; color: RajaColor; bot: boolean };
/** guess: the Police is finding the Thief · scored: a round's result · over: the game. */
export type RajaPhase = "guess" | "scored" | "over";
export type RajaState = {
  seats: RajaSeat[];
  phase: RajaPhase;
  rounds: number;
  round: number;
  /** Seat → chit. In a player's copy: their own plus the Police's, until the round is scored. */
  roles: Record<string, Role>;
  /** Who the Police accused, and whether it was right (once scored). */
  accused: string | null;
  caught: boolean | null;
  gained: Record<string, number>;
  scores: Record<string, number>;
  winners: string[];
  log: string[];
  seq: number;
};
export type RajaAction = { type: "accuse"; who: string };

export function shuffle<T>(list: T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const note = (s: RajaState, line: string): RajaState => ({ ...s, log: [...s.log.slice(-19), line] });
const nameOf = (s: RajaState, id: string) => s.seats.find((x) => x.id === id)?.name ?? "?";
/** Who holds a given chit. */
export const holder = (s: RajaState, role: Role) => s.seats.find((x) => s.roles[x.id] === role)?.id ?? null;
/** Who the Police may accuse: everyone but the Police. */
export const suspects = (s: RajaState) => s.seats.filter((x) => s.roles[x.id] !== "police").map((x) => x.id);

export function newRaja(players: { id: string; name: string; bot?: boolean }[], opts: { rounds?: number } = {}, rand: () => number = Math.random): RajaState {
  const seats = players.slice(0, MAX_PLAYERS).map((p, i) => ({ id: p.id, name: p.name, color: RAJA_COLORS[i], bot: !!p.bot }));
  const rounds = ROUND_CHOICES.includes(opts.rounds as 5) ? (opts.rounds as number) : 10;
  const s: RajaState = { seats, phase: "guess", rounds, round: 0, roles: {}, accused: null, caught: null, gained: {}, scores: Object.fromEntries(seats.map((x) => [x.id, 0])), winners: [], log: [], seq: 0 };
  return deal(s, rand);
}

/** Shuffle the chits and hand one to each player; only the Police shows themselves. */
export function deal(s: RajaState, rand: () => number = Math.random): RajaState {
  const chits = shuffle(chitsFor(s.seats.length), rand);
  const roles = Object.fromEntries(s.seats.map((x, i) => [x.id, chits[i]]));
  const round = s.round + 1;
  const n: RajaState = { ...s, phase: "guess", round, roles, accused: null, caught: null, gained: {}, seq: s.seq + 1 };
  return note(n, `Round ${round} of ${s.rounds}. 👮 ${nameOf(n, holder(n, "police")!)} is the Police: find the Thief!`);
}

/** The Police's accusation: right, everyone keeps their points; wrong, the Police and the Thief swap. */
export function rajaAct(s: RajaState, id: string, a: RajaAction): RajaState {
  if (!a || typeof a !== "object" || a.type !== "accuse" || s.phase !== "guess") return s;
  if (s.roles[id] !== "police") return s;
  const who = String(a.who ?? "");
  if (!suspects(s).includes(who)) return s;
  const thief = holder(s, "thief")!;
  const caught = who === thief;
  const gained = Object.fromEntries(s.seats.map((x) => [x.id, ROLES[s.roles[x.id]].points]));
  if (!caught) {
    // The swap: the Thief walks off with the Police's points.
    gained[thief] = ROLES.police.points;
    gained[id] = 0;
  }
  const scores = Object.fromEntries(s.seats.map((x) => [x.id, (s.scores[x.id] ?? 0) + gained[x.id]]));
  let n: RajaState = { ...s, phase: "scored", accused: who, caught, gained, scores, seq: s.seq + 1 };
  n = note(n, caught ? `👮 ${nameOf(s, id)} caught the Thief: ${nameOf(s, who)}! 🎉` : `👮 ${nameOf(s, id)} accused ${nameOf(s, who)}, but the Thief was ${nameOf(s, thief)}! They swap: the Thief takes 500.`);
  if (s.round >= s.rounds) {
    const top = Math.max(...s.seats.map((x) => scores[x.id]));
    const winners = s.seats.filter((x) => scores[x.id] === top).map((x) => x.id);
    n = note({ ...n, phase: "over", winners }, `${winners.map((w) => nameOf(s, w)).join(" and ")} ${winners.length > 1 ? "share the win" : "wins"} with ${top} points! 👑`);
  }
  return n;
}

/** The host: the next round after a scored one. */
export const nextRound = (s: RajaState, rand: () => number = Math.random): RajaState => (s.phase === "scored" ? deal(s, rand) : s);

/** HIVEMIND as the Police (or anyone too slow): a guess among the suspects. */
export function botAccuse(s: RajaState, rand: () => number = Math.random): string | null {
  const list = suspects(s);
  return list.length ? list[Math.floor(rand() * list.length)] : null;
}

/** What one player may see during a round: their own chit and who the Police is; everything once it's scored. */
export function viewFor(s: RajaState, id: string): RajaState {
  if (s.phase !== "guess") return s;
  return { ...s, roles: Object.fromEntries(Object.entries(s.roles).filter(([k, r]) => k === id || r === "police")) };
}
