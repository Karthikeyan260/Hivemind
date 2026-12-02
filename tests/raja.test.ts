import { describe, expect, it } from "vitest";
import { botAccuse, chitsFor, holder, newRaja, nextRound, rajaAct, ROLES, suspects, viewFor, type RajaState } from "@/lib/games/raja";

const seeded = (n: number) => () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646;
const five = [{ id: "host", name: "Karthi" }, { id: "ann", name: "Ann" }, { id: "bob", name: "Bob" }, { id: "cat", name: "Cat" }, { id: "dan", name: "Dan" }];

describe("Raja Rani (Raja Rani Chor Police)", () => {
  it("has the right chits for 4, 5 and 6 players", () => {
    expect(chitsFor(4).sort()).toEqual(["mantri", "police", "raja", "thief"]);
    expect(chitsFor(5).sort()).toEqual(["mantri", "police", "raja", "rani", "thief"]);
    expect(chitsFor(6).sort()).toEqual(["mantri", "police", "raja", "rani", "senapati", "thief"]);
  });

  it("deals one chit each; only the Police is shown to the others", () => {
    const s = newRaja(five, { rounds: 5 }, seeded(3));
    expect(s.phase).toBe("guess");
    expect(Object.values(s.roles).sort()).toEqual(chitsFor(5).sort());
    const police = holder(s, "police")!;
    const someone = five.find((p) => p.id !== police)!.id;
    const v = viewFor(s, someone);
    // their own chit and the Police's, nothing else (the Raja stays hidden too)
    expect(Object.keys(v.roles).sort()).toEqual([someone, police].sort());
    expect(Object.values(v.roles)).toContain("police");
    // the Police's own view: just theirs
    expect(Object.keys(viewFor(s, police).roles)).toEqual([police]);
  });

  it("the Police can accuse anyone but themselves; nobody else can accuse", () => {
    const s = newRaja(five, {}, seeded(5));
    const police = holder(s, "police")!;
    expect(suspects(s)).toHaveLength(4);
    expect(suspects(s)).not.toContain(police);
    expect(suspects(s)).toContain(holder(s, "raja")); // the Raja is a suspect too
    const other = five.find((p) => p.id !== police)!.id;
    expect(rajaAct(s, other, { type: "accuse", who: holder(s, "thief")! })).toBe(s);
    expect(rajaAct(s, police, { type: "accuse", who: police })).toBe(s);
    expect(rajaAct(s, police, { type: "accuse", who: "nobody" })).toBe(s);
  });

  it("right guess: everyone keeps their chit's points, the Thief gets 0", () => {
    const s = newRaja(five, {}, seeded(7));
    const police = holder(s, "police")!;
    const thief = holder(s, "thief")!;
    const n = rajaAct(s, police, { type: "accuse", who: thief });
    expect(n.phase).toBe("scored");
    expect(n.caught).toBe(true);
    for (const p of five) expect(n.gained[p.id]).toBe(ROLES[s.roles[p.id]].points);
    expect(n.gained[thief]).toBe(0);
    expect(n.gained[police]).toBe(500);
  });

  it("wrong guess: the Police and the Thief swap", () => {
    const s = newRaja(five, {}, seeded(9));
    const police = holder(s, "police")!;
    const thief = holder(s, "thief")!;
    const innocent = suspects(s).find((x) => x !== thief)!;
    const n = rajaAct(s, police, { type: "accuse", who: innocent });
    expect(n.caught).toBe(false);
    expect(n.gained[thief]).toBe(500);
    expect(n.gained[police]).toBe(0);
    expect(n.gained[innocent]).toBe(ROLES[s.roles[innocent]].points);
  });

  it("plays the set number of rounds, re-dealing each time, then names the winner", () => {
    let s: RajaState = newRaja(five, { rounds: 5 }, seeded(11));
    for (let r = 1; r <= 5; r++) {
      expect(s.round).toBe(r);
      expect(s.phase).toBe("guess");
      const police = holder(s, "police")!;
      s = rajaAct(s, police, { type: "accuse", who: botAccuse(s, seeded(r))! });
      if (r < 5) s = nextRound(s, seeded(100 + r));
    }
    expect(s.phase).toBe("over");
    const top = Math.max(...five.map((p) => s.scores[p.id]));
    expect(s.winners.length).toBeGreaterThan(0);
    for (const w of s.winners) expect(s.scores[w]).toBe(top);
    expect(Object.keys(viewFor(s, "ann").roles)).toHaveLength(5); // all chits shown at the end
  });
});
