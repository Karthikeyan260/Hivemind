"use client";

import { Bot, Crown, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cx } from "@/components/ui";
import { useVoiceActions } from "@/components/voice/provider";
import { type Party, usePartyGame } from "@/lib/games/party";
import { here, seatsFor } from "@/lib/games/party-rules";
import { usePeerGame } from "@/lib/games/peer-game";
import { botAccuse, holder, MAX_PLAYERS, MIN_PLAYERS, newRaja, nextRound, rajaAct, ROLES, ROUND_CHOICES, suspects, viewFor, type RajaAction, type RajaColor, type RajaState } from "@/lib/games/raja";
import { gameKey, recordResult } from "@/lib/games/record";
import { sfx } from "@/lib/sfx";

/**
 * Raja Rani (Raja Rani Chor Police): everyone draws a secret chit; only the Police is shown, and must find
 * the Thief. Right: all keep their points. Wrong: the Police and the Thief swap. Against HIVEMIND's bots on
 * this device, or with everyone at game night. The owner's browser runs the rules; each player is sent only
 * their own chit (and who the Police is) until the round ends.
 */
const COLOR: Record<RajaColor, string> = { red: "#e5484d", blue: "#2f7fe8", green: "#2fa34a", yellow: "#f5b400", purple: "#8e4ec6", orange: "#f76b15" };
const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const okState = (s: unknown): s is RajaState => {
  const x = s as RajaState;
  return !!x && Array.isArray(x.seats) && x.seats.length >= MIN_PLAYERS && x.seats.length <= MAX_PLAYERS && typeof x.roles === "object" && typeof x.scores === "object" && typeof x.gained === "object" && Array.isArray(x.log) && ["guess", "scored", "over"].includes(x.phase);
};
const BOT_GUESS_MS = () => 3500 + Math.random() * 3000;
const SLOW_GUESS_MS = 30000;
const NEXT_ROUND_MS = 5000;

export function RajaGame({ myName, party = null }: { myName: string; /** Game night: everyone in the lobby plays (up to 6). */ party?: Party | null }) {
  const isHost = party ? party.role === "host" : true;
  const me = party ? party.me : "host";
  const sRef = useRef<RajaState | null>(null);
  const publishRef = useRef<(s: RajaState) => void>(() => {});
  const apply = useCallback((fn: (s: RajaState) => RajaState) => {
    const cur = sRef.current;
    if (!cur) return;
    const next = fn(cur);
    if (next !== cur) {
      sRef.current = next;
      publishRef.current(next);
    }
  }, []);
  const onSeat = (seat: string, a: RajaAction) => apply((s) => (a && typeof a === "object" ? rajaAct(s, seat, a) : s));
  const solo = usePeerGame<RajaState, RajaAction>({ role: "host", kind: "raja", room: "solo", myName, hostName: myName, accept: okState, onAction: () => {}, solo: true, off: !!party });
  const partyNet = usePartyGame<RajaState, RajaAction>(party, "raja", { accept: okState, viewFor, onAction: (from, a) => onSeat(from, a) });
  const net = partyNet ?? solo;
  const { state: s, publish, act, connected } = net;
  useEffect(() => {
    sRef.current = s;
    publishRef.current = publish;
  });

  /* ── setup (the host) ── */
  const people = party ? here(party.players).length : 1;
  const [bots, setBots] = useState(4);
  const [rounds, setRounds] = useState<number>(10);
  function start(n = bots) {
    const seated = party ? seatsFor(party.players, MAX_PLAYERS) : [{ id: "host", name: myName }];
    const fill = Math.min(MAX_PLAYERS - seated.length, Math.max(n, MIN_PLAYERS - seated.length));
    const game = newRaja([...seated, ...Array.from({ length: fill }, (_, i) => ({ id: `bot${i + 1}`, name: i ? `HIVEMIND ${i + 1}` : "HIVEMIND", bot: true }))], { rounds }, rnd);
    if (game.seats.length < MIN_PLAYERS) return;
    sRef.current = game;
    publish(game);
    sfx.boot();
  }

  /* ── the host keeps it moving: a bot Police guesses, a slow or absent Police is helped, the next round deals ── */
  const phase = s?.phase;
  const seq = s?.seq ?? -1;
  // The host's own copy has every chit, so it knows who the Police is.
  const policeId = s ? holder(s, "police") : null;
  const policeSeat = s?.seats.find((x) => x.id === policeId) ?? null;
  const policeAway = !!party && !!policeSeat && !policeSeat.bot && policeSeat.id !== "host" && !party.players.find((p) => p.id === policeSeat.id)?.online;
  useEffect(() => {
    if (!isHost || phase !== "guess" || !policeId || !connected) return;
    const t = setTimeout(
      () => apply((cur) => (cur.phase === "guess" && cur.seq === seq ? rajaAct(cur, policeId, { type: "accuse", who: botAccuse(cur, rnd)! }) : cur)),
      policeSeat?.bot ? BOT_GUESS_MS() : policeAway ? 3000 : SLOW_GUESS_MS,
    );
    return () => clearTimeout(t);
  }, [isHost, phase, seq, policeId, policeSeat?.bot, policeAway, connected, apply]);
  useEffect(() => {
    if (!isHost || phase !== "scored") return;
    const t = setTimeout(() => apply((cur) => nextRound(cur, rnd)), NEXT_ROUND_MS);
    return () => clearTimeout(t);
  }, [isHost, phase, seq, apply]);

  // The owner's record.
  useEffect(() => {
    if (!isHost || !s || s.phase !== "over" || !s.winners.length) return;
    const humans = s.seats.filter((x) => !x.bot && x.id !== "host");
    recordResult(`raja-${party ? "party" : "solo"}-${gameKey(s.seq, s.winners.join("+"), ...s.seats.map((x) => x.id))}`, {
      game: "raja",
      mode: humans.length ? "friend" : "bot",
      outcome: s.winners.includes("host") ? "win" : "loss",
      vs: humans.length ? humans.map((x) => x.name).join(", ") : "HIVEMIND",
      detail: `${s.scores.host ?? 0} points · ${s.rounds} rounds${s.winners.length > 1 ? " · tie" : ""}`,
    });
  }, [isHost, s, party]);

  // Sounds: a fanfare for a catch, the end.
  useEffect(() => {
    if (phase === "scored" || phase === "over") sfx.done();
  }, [phase, seq]);

  /* ── me ── */
  const mySeat = s?.seats.find((x) => x.id === me) ?? null;
  const myRole = s?.roles[me] ?? null;
  const iAmPolice = myRole === "police" && s?.phase === "guess";
  const send = (a: RajaAction) => (isHost ? apply((cur) => rajaAct(cur, me, a)) : act(a));
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new round: nothing picked
    setPick(null);
  }, [seq]);
  // The Police (shown to all, as everyone's copy carries it).
  const shownPolice = s ? s.seats.find((x) => s.roles[x.id] === "police") : null;
  // What this screen may show. The host's browser runs the game and holds every chit; the table must
  // still show the host only what any player sees (their own chit and the Police) until the round ends.
  const seen = s ? viewFor(s, me).roles : {};

  useVoiceActions({
    raja_start: {
      description: "Raja Rani page: start a game (the owner only). input: how many HIVEMIND bots (3–5) and optionally rounds (5, 10, 15).",
      run: ({ input }) => {
        if (!isHost) return { error: "Only the host starts the game." };
        const t = String(input ?? "");
        const r = ROUND_CHOICES.find((x) => new RegExp(`\\b${x}\\b`).test(t));
        if (r) setRounds(r);
        const n = Number(t.match(/\b([1-5])\b/)?.[1]);
        start(Number.isInteger(n) ? n : bots);
        return { started: true };
      },
    },
    raja_accuse: {
      description: "Raja Rani page: as the Police, accuse a player of being the Thief. input: their name.",
      run: ({ input }) => {
        if (!s || !iAmPolice) return { error: "Only the Police accuses, during a round." };
        const q = String(input ?? "").toLowerCase();
        const who = s.seats.find((x) => suspects(s).includes(x.id) && x.name.toLowerCase().includes(q));
        if (!who) return { error: `No suspect like "${input}".`, suspects: suspects(s).map((id) => s.seats.find((x) => x.id === id)?.name) };
        send({ type: "accuse", who: who.id });
        return { accused: who.name };
      },
    },
    raja_status: {
      description: "Raja Rani page: the owner's chit this round, who the Police is, the round and the scores.",
      run: () =>
        s
          ? { round: `${s.round} of ${s.rounds}`, your_chit: myRole ? ROLES[myRole].label : null, police: shownPolice?.name, scores: Object.fromEntries(s.seats.map((x) => [x.id === me ? "you" : x.name, s.scores[x.id]])) }
          : { error: "No game yet." },
    },
  });

  return (
    <div data-playing={s ? "" : undefined} className="mx-auto flex w-full max-w-4xl flex-col gap-3">
      {!s && !isHost && <p className="text-sm text-soft">Connected! {party?.hostName} is setting up Raja Rani.</p>}

      {isHost && (!s || s.phase === "over") && (
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-3 text-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="w-full text-soft sm:mr-1 sm:w-auto">Rounds:</span>
            {ROUND_CHOICES.map((r) => (
              <button key={r} type="button" onClick={() => setRounds(r)} aria-pressed={rounds === r} className={cx("min-h-9 min-w-10 rounded-full border px-3.5 py-1.5 text-[13px] transition-colors pointer-coarse:min-h-10", rounds === r ? "border-core bg-core/15 text-core" : "border-line text-soft hover:text-fg")}>
                {r}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="w-full text-soft sm:mr-1 sm:w-auto">HIVEMIND bots:</span>
            {[0, 1, 2, 3, 4, 5]
              .filter((n) => n + people <= MAX_PLAYERS && n + people >= MIN_PLAYERS)
              .map((n) => (
                <button key={n} type="button" onClick={() => setBots(n)} aria-pressed={bots === n} className={cx("min-h-9 min-w-10 rounded-full border px-3.5 py-1.5 text-[13px] transition-colors pointer-coarse:min-h-10", bots === n ? "border-core bg-core/15 text-core" : "border-line text-soft hover:text-fg")}>
                  {n === 0 ? "None" : n}
                </button>
              ))}
          </div>
          <p className="text-xs text-faint">👑 Everyone draws a secret chit: Raja 1000, Rani 900, Mantri 800, Senapati 700, Police 500, Thief 0. Only the Police is shown. The Police must find the Thief: right, everyone keeps their points; wrong, the Police and the Thief swap. 4 to 6 players.</p>
          <button type="button" onClick={() => start()} disabled={people + Math.max(bots, MIN_PLAYERS - people) < MIN_PLAYERS} className="inline-flex items-center gap-1.5 self-start rounded-full bg-core px-5 py-2 text-sm font-semibold text-core-ink disabled:opacity-50">
            {s?.phase === "over" ? <RotateCcw size={14} /> : null} {s?.phase === "over" ? "Play again" : "Start Raja Rani"}
          </button>
        </div>
      )}

      {s && (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="flex min-w-0 flex-col gap-3">
            <p className="text-right text-xs text-faint">Round {s.round} of {s.rounds}</p>

            {/* my chit */}
            {mySeat && myRole && (
              <Chit role={myRole} hidden={false} big caption={s.phase === "guess" ? (myRole === "police" ? "You're the Police! Find the Thief." : myRole === "thief" ? "You're the Thief 🤫 Don't get caught!" : "Your chit (secret)") : "Your chit"} />
            )}
            {!mySeat && <p className="rounded-xl border border-dashed border-line p-3 text-center text-sm text-soft">You joined after this game began: you&apos;re watching. You&apos;ll play the next one.</p>}

            {/* the table */}
            <div className="rounded-2xl border border-line bg-panel p-3">
              <p className="mb-2 text-sm">
                {s.phase === "guess" ? (
                  iAmPolice ? (
                    <b className="text-core">Who&apos;s the Thief? Tap a player, then Accuse.</b>
                  ) : (
                    <span className="text-soft">
                      👮 <b className="text-fg">{shownPolice?.id === me ? "You" : shownPolice?.name}</b> is the Police and is looking for the Thief…
                    </span>
                  )
                ) : (
                  <Verdict s={s} me={me} />
                )}
              </p>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {s.seats.map((x) => {
                  const role = seen[x.id];
                  const canPick = iAmPolice && x.id !== me;
                  const accused = s.phase !== "guess" && s.accused === x.id;
                  return (
                    <li key={x.id}>
                      <button
                        type="button"
                        disabled={!canPick}
                        onClick={() => setPick(pick === x.id ? null : x.id)}
                        aria-pressed={pick === x.id}
                        className={cx(
                          "flex w-full flex-col items-center gap-1 rounded-xl border-2 p-2.5 text-center transition-colors",
                          pick === x.id ? "border-alert bg-alert/10" : accused ? (s.caught ? "border-ok bg-ok/10" : "border-alert/60 bg-alert/5") : "border-line",
                          canPick ? "cursor-pointer hover:border-alert/60" : "cursor-default",
                        )}
                      >
                        <span className="flex max-w-full items-center gap-1 text-sm font-medium">
                          <span className="size-2.5 shrink-0 rounded-full" style={{ background: COLOR[x.color] }} />
                          {x.bot && <Bot size={12} className="shrink-0 text-data" />}
                          <span className="truncate">{x.id === me ? "You" : x.name}</span>
                        </span>
                        <span className="text-2xl leading-none" aria-hidden>
                          {role ? ROLES[role].emoji : "❔"}
                        </span>
                        <span className="text-xs text-soft">{role ? ROLES[role].label : "hidden"}</span>
                        {s.phase !== "guess" && <span className={cx("text-xs font-semibold tabular-nums", (s.gained[x.id] ?? 0) > 0 ? "text-ok" : "text-faint")}>+{s.gained[x.id] ?? 0}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {iAmPolice && (
                <button type="button" onClick={() => pick && send({ type: "accuse", who: pick })} disabled={!pick || !connected} className="mt-3 flex min-h-12 w-full items-center justify-center rounded-2xl bg-alert text-base font-bold text-white transition-transform active:scale-95 disabled:opacity-40">
                  {pick ? `Accuse ${s.seats.find((x) => x.id === pick)?.name}` : "Tap who you think is the Thief"}
                </button>
              )}
              {s.phase === "scored" && <p className="mt-2 text-xs text-faint">Next round in a moment…</p>}
            </div>

            {s.phase === "over" && <Final s={s} me={me} />}
          </div>

          <div className="flex flex-col gap-3">
            <Scores s={s} me={me} />
            <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-line bg-panel p-3 text-sm">
              {[...s.log].reverse().map((l, i) => (
                <p key={i} className={cx(i === 0 ? "text-fg" : "text-soft")}>
                  {l}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** A chit: the role and its points. */
function Chit({ role, big, caption }: { role: keyof typeof ROLES; hidden: boolean; big?: boolean; caption: string }) {
  const r = ROLES[role];
  return (
    <div className={cx("flex items-center gap-4 rounded-2xl border-2 p-4", role === "police" ? "border-data/60 bg-data/10" : role === "thief" ? "border-alert/50 bg-alert/10" : "border-core/50 bg-core/10")}>
      <span className={cx("leading-none", big ? "text-5xl" : "text-3xl")} aria-hidden>
        {r.emoji}
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-soft">{caption}</span>
        <span className="block text-2xl font-bold">{r.label}</span>
        <span className="block text-sm text-soft tabular-nums">{r.points} points</span>
      </span>
    </div>
  );
}

function Verdict({ s, me }: { s: RajaState; me: string }) {
  const police = s.seats.find((x) => s.roles[x.id] === "police");
  const thief = s.seats.find((x) => s.roles[x.id] === "thief");
  const accused = s.seats.find((x) => x.id === s.accused);
  const name = (id?: string) => (id === me ? "You" : s.seats.find((x) => x.id === id)?.name);
  return s.caught ? (
    <b className="text-ok">
      🎉 {name(police?.id)} caught the Thief: {name(thief?.id)}!
    </b>
  ) : (
    <b className="text-alert">
      😱 {name(police?.id)} accused {name(accused?.id)}, but the Thief was {name(thief?.id)}! They swap: the Thief takes 500.
    </b>
  );
}

function Scores({ s, me }: { s: RajaState; me: string }) {
  const rows = [...s.seats].sort((a, b) => (s.scores[b.id] ?? 0) - (s.scores[a.id] ?? 0));
  return (
    <div className="rounded-xl border border-line bg-panel p-3 text-sm">
      <p className="mb-2 text-xs font-medium text-faint">Scores</p>
      <ol className="space-y-1">
        {rows.map((x, i) => (
          <li key={x.id} className="flex items-center gap-2">
            <span className="w-4 text-xs text-faint tabular-nums">{i + 1}</span>
            <span className="size-2.5 rounded-full" style={{ background: COLOR[x.color] }} />
            <span className="flex-1 truncate">{x.id === me ? "You" : x.name}</span>
            <span className="font-mono tabular-nums">{s.scores[x.id] ?? 0}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Final({ s, me }: { s: RajaState; me: string }) {
  const won = s.winners.includes(me);
  const names = s.winners.map((w) => (w === me ? "You" : s.seats.find((x) => x.id === w)?.name));
  return (
    <div className={cx("rounded-2xl border-2 p-4 text-center", won ? "border-ok/60 bg-ok/10" : "border-line bg-panel")}>
      <Crown className={cx("mx-auto mb-1", won ? "text-ok" : "text-core")} size={26} />
      <p className="text-lg font-bold">{won ? (s.winners.length > 1 ? "You share the crown! 👑" : "You win! 👑") : `${names.join(" and ")} ${s.winners.length > 1 ? "share the win" : "wins"}!`}</p>
      <p className="text-sm text-soft">{Math.max(...s.seats.map((x) => s.scores[x.id] ?? 0))} points after {s.rounds} rounds</p>
    </div>
  );
}
