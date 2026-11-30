/** Giocatore automatico per Scala 40. */
import { Rng } from '@/features/game/engine/rng';
import { AiLevel } from './deck';
import { FCard, FRANK_LABELS, fRank, fSuit, isJoker, FSUIT_NAMES } from './french';
import {
  analyzeMeld,
  attachCard,
  discardCard,
  drawCard,
  layMeld,
  OPEN_POINTS,
  openWith,
  penaltyValue,
  Scala40State,
} from './scala40';

interface Candidate {
  cards: FCard[];
  value: number;
}

/** Tutte le combinazioni possibili con le carte in mano. */
function candidates(hand: FCard[]): Candidate[] {
  const jokers = hand.filter(isJoker);
  const nat = hand.filter((c) => !isJoker(c));
  const out: Candidate[] = [];
  const add = (cards: FCard[]) => {
    const info = analyzeMeld(cards);
    if (info) out.push({ cards, value: info.value });
  };

  // Tris e poker (una carta per seme).
  for (let r = 1; r <= 13; r++) {
    const bySuit = new Map<string, FCard>();
    for (const c of nat) if (fRank(c) === r && !bySuit.has(fSuit(c))) bySuit.set(fSuit(c), c);
    const cs = [...bySuit.values()];
    const subsets = (k: number) => combos(cs, k);
    for (const sub of [...subsets(3), ...subsets(4)]) add(sub);
    for (const j of jokers.slice(0, 2)) for (const sub of [...subsets(2), ...subsets(3)]) add([...sub, j]);
  }

  // Scale (l'asso può stare in fondo, posizione 14).
  for (const suit of ['H', 'D', 'C', 'S']) {
    const byPos = new Map<number, FCard>();
    for (const c of nat) {
      if (fSuit(c) !== suit) continue;
      if (!byPos.has(fRank(c))) byPos.set(fRank(c), c);
      if (fRank(c) === 1 && !byPos.has(14)) byPos.set(14, c);
    }
    for (let start = 1; start <= 12; start++) {
      for (let end = start + 2; end <= 14; end++) {
        const missing: number[] = [];
        const cards: FCard[] = [];
        for (let p = start; p <= end; p++) {
          const c = byPos.get(p);
          if (c && !cards.includes(c)) cards.push(c);
          else missing.push(p);
        }
        if (missing.length > 1) break;
        if (missing.length === 0) add(cards);
        else for (const j of jokers.slice(0, 2)) add([...cards, j]);
      }
    }
  }
  return out;
}

function combos<T>(arr: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const [first, ...rest] = arr;
  return [...combos(rest, k - 1).map((c) => [first, ...c]), ...combos(rest, k)];
}

/** Insieme di combinazioni disgiunte di valore massimo, lasciando almeno `keep` carte in mano. */
export function bestMelds(hand: FCard[], keep = 1, mustInclude: FCard | null = null): { groups: FCard[][]; value: number } {
  const cands = candidates(hand).sort((a, b) => b.value - a.value);
  let best: { groups: FCard[][]; value: number } = { groups: [], value: 0 };
  const maxUse = hand.length - keep;
  let nodes = 0;
  const used = new Set<FCard>();
  const chosen: Candidate[] = [];
  const dfs = (i: number, value: number) => {
    if (++nodes > 20000) return;
    const valid = !mustInclude || used.has(mustInclude);
    if (valid && value > best.value) best = { groups: chosen.map((c) => c.cards), value };
    for (let k = i; k < cands.length; k++) {
      const c = cands[k];
      if (used.size + c.cards.length > maxUse || c.cards.some((x) => used.has(x))) continue;
      c.cards.forEach((x) => used.add(x));
      chosen.push(c);
      dfs(k + 1, value + c.value);
      chosen.pop();
      c.cards.forEach((x) => used.delete(x));
    }
  };
  dfs(0, 0);
  return best;
}

const short = (c: FCard) => (isJoker(c) ? 'jolly' : `${FRANK_LABELS[fRank(c)]} di ${FSUIT_NAMES[fSuit(c)]}`);

export function scala40AiDraw(s: Scala40State, p: number, level: AiLevel): Scala40State {
  if (level !== 'easy' && s.discard.length) {
    const t = drawCard(s, p, 'discard');
    if (playTurn(t, p, level, () => 0.5)) {
      return { ...t, lastAction: `Il computer prende ${short(t.mustUse!)} dagli scarti` };
    }
  }
  return { ...drawCard(s, p, 'stock'), lastAction: 'Il computer pesca dal mazzo' };
}

export function scala40AiPlay(s: Scala40State, p: number, level: AiLevel, rng: Rng): Scala40State {
  const r = playTurn(s, p, level, rng);
  if (r) return r;
  // Non dovrebbe succedere: rimette la carta e pesca dal mazzo, poi scarta.
  const back: Scala40State = {
    ...s,
    hands: s.hands.map((h, i) => (i === p ? h.filter((c) => c !== s.mustUse) : h)),
    discard: s.mustUse ? [...s.discard, s.mustUse] : s.discard,
    phase: 'draw',
    mustUse: null,
  };
  return playTurn(drawCard(back, p, 'stock'), p, level, rng)!;
}

/** Cala, attacca e scarta. Restituisce null se la carta presa dagli scarti non si può usare. */
function playTurn(s: Scala40State, p: number, level: AiLevel, rng: Rng): Scala40State | null {
  let st = s;
  let melded = 0;
  let attached = 0;
  try {
    if (!st.opened[p]) {
      const best = bestMelds(st.hands[p], 1, st.mustUse);
      if (best.value >= OPEN_POINTS) {
        st = openWith(st, p, best.groups);
        melded += best.groups.length;
      }
    }
    if (st.opened[p]) {
      const more = bestMelds(st.hands[p], 1, null);
      for (const g of more.groups) {
        st = layMeld(st, p, g);
        melded++;
      }
      // Attacca finché possibile (tenendo una carta da scartare).
      let changed = true;
      let guard = 0;
      while (changed && guard++ < 30) {
        changed = false;
        for (const c of st.hands[p]) {
          if (st.hands[p].length <= 1) break;
          for (const m of st.melds) {
            try {
              st = attachCard(st, p, c, m.id);
              attached++;
              changed = true;
              break;
            } catch {
              // non si attacca qui
            }
          }
          if (changed) break;
        }
      }
    }
  } catch {
    return null;
  }
  if (st.mustUse && st.hands[p].includes(st.mustUse)) return null;

  const card = chooseDiscard(st, p, level, rng);
  const parts: string[] = [];
  if (melded && !s.opened[p]) parts.push('apre');
  else if (melded) parts.push(`cala ${melded} ${melded === 1 ? 'combinazione' : 'combinazioni'}`);
  if (attached) parts.push(`attacca ${attached} ${attached === 1 ? 'carta' : 'carte'}`);
  parts.push(`scarta ${short(card)}`);
  const after = discardCard(st, p, card);
  return { ...after, lastAction: `Il computer ${parts.join(', ')}` };
}

function chooseDiscard(s: Scala40State, p: number, level: AiLevel, rng: Rng): FCard {
  const hand = s.hands[p];
  if (hand.length === 1) return hand[0];
  const opp = (p + 1) % s.numPlayers;
  const keepScore = (c: FCard) => {
    if (isJoker(c)) return 1000;
    let score = -penaltyValue(c);
    for (const o of hand) {
      if (o === c || isJoker(o)) continue;
      if (fRank(o) === fRank(c) && fSuit(o) !== fSuit(c)) score += 12;
      if (fSuit(o) === fSuit(c)) {
        const d = Math.abs(fRank(o) - fRank(c));
        if (d === 1) score += 14;
        else if (d === 2) score += 8;
      }
    }
    // Non regalare all'avversario una carta che può attaccare.
    if (level !== 'easy' && s.opened[opp] && s.melds.some((m) => analyzeMeld([...m.cards, c]))) score += 20;
    return score;
  };
  const score = level === 'hard' ? hardKeepScore(s, p) : keepScore;
  const ranked = hand.slice().sort((a, b) => score(a) - score(b));
  if (level === 'easy') return ranked[Math.floor(rng() * Math.min(3, ranked.length - 1))];
  return ranked[0];
}

/**
 * Livello difficile: quanto conviene tenere una carta. Conta le carte ancora in gioco che
 * completerebbero coppie e scale (quelle già scartate o calate non servono più), protegge le
 * combinazioni già pronte e, se l'avversario sta per chiudere, scarica le carte che pesano di più.
 */
function hardKeepScore(s: Scala40State, p: number): (c: FCard) => number {
  const hand = s.hands[p];
  const opp = (p + 1) % s.numPlayers;
  // carte che non possono più arrivare: in mano, calate o negli scarti
  const gone = new Map<string, number>();
  const id = (c: FCard) => c.slice(0, -1); // valore+seme, senza la copia
  for (const c of [...hand, ...s.melds.flatMap((m) => m.cards), ...s.discard]) {
    if (!isJoker(c)) gone.set(id(c), (gone.get(id(c)) ?? 0) + 1);
  }
  const live = (r: number, su: string) => {
    if (r < 1 || r > 14) return 0;
    const rr = r === 14 ? 1 : r;
    return Math.max(0, 2 - (gone.get(`${rr}${su}`) ?? 0));
  };
  const ready = new Set(bestMelds(hand, 0).groups.flat());
  const oppCards = s.hands[opp].length;
  // Prima di aprire servono 40 punti: le carte alte nelle combinazioni in costruzione valgono oro.
  // Dopo, conta liberarsi in fretta di ciò che pesa (soprattutto se l'avversario sta per chiudere).
  const opened = s.opened[p];
  const penaltyWeight = !opened
    ? -0.3
    : oppCards <= 3
      ? 2.5
      : oppCards <= 6
        ? 1.5
        : 1;

  return (c: FCard) => {
    if (isJoker(c)) return 1000;
    let score = -penaltyValue(c) * penaltyWeight;
    if (ready.has(c)) score += 45;
    const r = fRank(c);
    const su = fSuit(c);
    for (const o of hand) {
      if (o === c || isJoker(o)) continue;
      if (fRank(o) === r && fSuit(o) !== su) {
        // coppia per un tris: servono altri semi ancora in gioco
        const outs = ['H', 'D', 'C', 'S'].filter((x) => x !== su && x !== fSuit(o)).reduce((a, x) => a + live(r, x), 0);
        score += 5 + 3 * Math.min(outs, 4);
      }
      if (fSuit(o) === su && o !== c) {
        const ro = fRank(o);
        for (const [a, b] of [
          [r, ro],
          [r === 1 ? 14 : r, ro === 1 ? 14 : ro],
        ]) {
          const d = Math.abs(a - b);
          if (d === 1) {
            const lo = Math.min(a, b);
            const outs = live(lo - 1, su) + live(lo + 2, su);
            score += 6 + 3 * Math.min(outs, 4);
            break;
          }
          if (d === 2) {
            const outs = live(Math.min(a, b) + 1, su);
            score += 2 + 4 * outs;
            break;
          }
        }
      }
    }
    // Non regalare all'avversario una carta che può attaccare.
    if (s.opened[opp] && s.melds.some((m) => analyzeMeld([...m.cards, c]))) score += 30;
    return score;
  };
}
