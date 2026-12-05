/** Giocatore automatico per il Burraco. */
import { Rng } from '@/features/game/engine/rng';
import { AiLevel } from './deck';
import { FCard, FRENCH_SUITS, fRank, fSuit, isJoker } from './french';
import {
  analyzeBurracoMeld,
  burracoAttach,
  burracoDiscard,
  burracoDraw,
  burracoMeld,
  BurracoState,
  burracoTeam,
  burracoValue,
  isBurraco,
  isWild,
  teamHasBurraco,
} from './burraco';

const attempt = (f: () => BurracoState): BurracoState | null => {
  try {
    return f();
  } catch {
    return null;
  }
};

/** Combinazioni senza matte che si possono calare con le carte in mano (le più lunghe possibili). */
export function naturalMelds(hand: FCard[]): FCard[][] {
  const out: FCard[][] = [];
  const nat = hand.filter((c) => !isWild(c));
  // stesso valore (anche due carte dello stesso seme: ci sono due mazzi)
  const byRank = new Map<number, FCard[]>();
  for (const c of nat) byRank.set(fRank(c), [...(byRank.get(fRank(c)) ?? []), c]);
  for (const cs of byRank.values()) if (cs.length >= 3) out.push(cs);
  // scale: tratti consecutivi dello stesso seme (il 2 del seme al suo posto, l'asso prima del 2 o dopo il re)
  for (const suit of FRENCH_SUITS) {
    const byPos = new Map<number, FCard[]>();
    for (const c of hand) {
      if (isJoker(c) || fSuit(c) !== suit) continue;
      const r = fRank(c);
      byPos.set(r, [...(byPos.get(r) ?? []), c]);
      if (r === 1) byPos.set(14, [...(byPos.get(14) ?? []), c]);
    }
    const used = new Set<FCard>();
    let seg: FCard[] = [];
    const close = () => {
      if (seg.length >= 3) {
        out.push(seg);
        seg.forEach((c) => used.add(c));
      }
      seg = [];
    };
    for (let p = 1; p <= 15; p++) {
      const c = p <= 14 ? (byPos.get(p) ?? []).find((x) => !used.has(x) && !seg.includes(x)) : undefined;
      if (c) seg.push(c);
      else close();
    }
  }
  return out;
}

/** Combinazioni da tre carte con una matta: una coppia dello stesso valore o due carte vicine dello stesso seme. */
function wildMelds(hand: FCard[]): FCard[][] {
  const wilds = hand.filter(isWild);
  if (!wilds.length) return [];
  // prima il jolly (vale di più e in mano pesa di più), poi le pinelle
  const wild = wilds.find(isJoker) ?? wilds[0];
  const nat = hand.filter((c) => !isWild(c));
  const out: FCard[][] = [];
  for (let i = 0; i < nat.length; i++) {
    for (let j = i + 1; j < nat.length; j++) {
      const g = [nat[i], nat[j], wild];
      if (analyzeBurracoMeld(g)) out.push(g);
    }
  }
  // prima le combinazioni con le carte più alte (valgono di più)
  return out.sort((a, b) => burracoValue(b[0]) + burracoValue(b[1]) - burracoValue(a[0]) - burracoValue(a[1]));
}

/** Attacca una carta (che soddisfa `which`) a una combinazione della squadra. Preferisce quelle che fanno burraco. */
function attachOne(s: BurracoState, p: number, which: (c: FCard, meldLen: number, meldClean: boolean) => boolean): BurracoState | null {
  const t = burracoTeam(p);
  const melds = s.melds.filter((m) => m.team === t).sort((a, b) => b.cards.length - a.cards.length);
  for (const c of s.hands[p]) {
    for (const m of melds) {
      const clean = analyzeBurracoMeld(m.cards, m.kind)?.wild === null;
      if (!which(c, m.cards.length, clean)) continue;
      if (!analyzeBurracoMeld([...m.cards, c], m.kind)) continue;
      const r = attempt(() => burracoAttach(s, p, [c], m.id));
      if (r) return r;
    }
  }
  return null;
}

/**
 * Cala e attacca tutto quello che conviene (combinazioni naturali, carte naturali, poi le matte), senza scartare.
 * Con la mano vuota si prende il pozzetto e si continua.
 */
function meldAll(s: BurracoState, p: number, level: AiLevel): { state: BurracoState; melded: number; attached: number } {
  let st = s;
  let melded = 0;
  let attached = 0;
  for (let guard = 0; guard < 80 && st.phase === 'play' && st.turn === p; guard++) {
    // 1. combinazioni naturali, le più lunghe prima
    const nat = naturalMelds(st.hands[p]).sort((a, b) => b.length - a.length);
    const laid = nat.map((g) => attempt(() => burracoMeld(st, p, g))).find(Boolean);
    if (laid) {
      st = laid;
      melded++;
      continue;
    }
    // 2. carte naturali attaccate alle combinazioni della squadra
    const nAtt = attachOne(st, p, (c) => !isWild(c));
    if (nAtt) {
      st = nAtt;
      attached++;
      continue;
    }
    // 3. le matte
    const w = playWild(st, p, level);
    if (w) {
      st = w.state;
      if (w.kind === 'meld') melded++;
      else attached++;
      continue;
    }
    break;
  }
  return { state: st, melded, attached };
}

/**
 * Prendere gli scarti? Solo se servono davvero: provando il turno con gli scarti in mano si riesce a calare o
 * attaccare qualcosa (così a fine smazzata due computer non si passano all'infinito la stessa carta).
 * Una matta in cima conviene quasi sempre; i livelli alti prendono anche gli scarti numerosi.
 */
function shouldTakePile(s: BurracoState, p: number, level: AiLevel): boolean {
  if (!s.discard.length) return false;
  const top = s.discard[s.discard.length - 1];
  if (isWild(top) && s.discard.length <= 6) return true;
  if (level === 'easy' && s.discard.length > 3) return false;
  const taken = attempt(() => burracoDraw(s, p, 'discard'));
  if (!taken) return false;
  const tried = meldAll(taken, p, level);
  if (tried.melded + tried.attached > 0) return true;
  if (level === 'easy') return false;
  return s.discard.length >= (level === 'hard' ? 4 : 6);
}

export function burracoAiDraw(s: BurracoState, p: number, level: AiLevel): BurracoState {
  return burracoDraw(s, p, shouldTakePile(s, p, level) ? 'discard' : 'stock');
}

/** Cala, attacca, usa le matte e scarta (chiudendo se può). */
export function burracoAiPlay(s: BurracoState, p: number, level: AiLevel, rng: Rng): BurracoState {
  const t = burracoTeam(p);
  const burracoBefore = s.melds.filter((m) => m.team === t && isBurraco(m)).length;
  const pozzettoBefore = s.pozzettoBy[t];
  const { state: st, melded, attached } = meldAll(s, p, level);

  const card = chooseDiscard(st, p, level, rng);
  const order = [card, ...sortForDiscard(st, p)];
  let after: BurracoState | null = null;
  for (const c of order) {
    after = attempt(() => burracoDiscard(st, p, c));
    if (after) break;
  }
  if (!after) throw new Error('Il computer non riesce a scartare');

  const parts: string[] = [];
  if (pozzettoBefore < 0 && st.pozzettoBy[t] === p) parts.push('prende il pozzetto al volo');
  if (melded) parts.push(`cala ${melded} ${melded === 1 ? 'combinazione' : 'combinazioni'}`);
  if (attached) parts.push(`attacca ${attached} ${attached === 1 ? 'carta' : 'carte'}`);
  const made = st.melds.filter((m) => m.team === t && isBurraco(m)).length - burracoBefore;
  if (made > 0) parts.push(made === 1 ? 'fa un burraco' : `fa ${made} burraco`);
  parts.push(after.lastAction?.text ?? 'scarta');
  return { ...after, lastAction: { player: p, text: parts.join(', ') } };
}

/** Usa una matta, se conviene: per fare un burraco, per una nuova combinazione o per liberarsene a fine mano. */
function playWild(s: BurracoState, p: number, level: AiLevel): { state: BurracoState; kind: 'meld' | 'attach' } | null {
  const hand = s.hands[p];
  if (!hand.some(isWild)) return null;
  const t = burracoTeam(p);
  const needBurraco = s.pozzettoBy[t] >= 0 && !teamHasBurraco(s, t);
  const late = s.stock.length < 15 || hand.length <= 4;

  // a) un burraco sporco con una combinazione da 6 carte (il Difficile aspetta il pulito finché può)
  if (needBurraco || late || level !== 'hard') {
    const r = attachOne(s, p, (c, len) => isWild(c) && len === 6);
    if (r) return { state: r, kind: 'attach' };
  }
  // b) una nuova combinazione con una coppia o due carte vicine
  const wilds = hand.filter(isWild).length;
  if (level !== 'hard' || hand.length >= 7 || wilds >= 2 || late) {
    for (const g of wildMelds(hand)) {
      const r = attempt(() => burracoMeld(s, p, g));
      if (r) return { state: r, kind: 'meld' };
    }
  }
  // c) a fine mano le matte in mano pesano: si attaccano dove si può
  if (hand.length <= 3 || needBurraco) {
    const r = attachOne(s, p, (c, _len, clean) => isWild(c) && (clean || needBurraco));
    if (r) return { state: r, kind: 'attach' };
  }
  return null;
}

/** Quanto conviene tenere una carta (le meno utili si scartano). */
function keepScore(s: BurracoState, p: number, level: AiLevel): (c: FCard) => number {
  const hand = s.hands[p];
  const opp = 1 - burracoTeam(p);
  const oppMelds = s.melds.filter((m) => m.team === opp);
  const pos = (c: FCard) => (fRank(c) === 1 ? [1, 14] : [fRank(c)]);
  return (c: FCard) => {
    if (isWild(c)) return 1000;
    let v = -burracoValue(c) * 0.3;
    for (const o of hand) {
      if (o === c || isWild(o)) continue;
      if (fRank(o) === fRank(c)) v += 12;
      else if (fSuit(o) === fSuit(c)) {
        const d = Math.min(...pos(c).flatMap((a) => pos(o).map((b) => Math.abs(a - b))));
        if (d === 1) v += 10;
        else if (d === 2) v += 6;
      }
    }
    // non regalare agli avversari una carta che possono attaccare (o prendere con tutti gli scarti)
    if (level !== 'easy' && oppMelds.some((m) => analyzeBurracoMeld([...m.cards, c], m.kind))) v += 40;
    if (level === 'hard') {
      // carte uguali a quelle già negli scarti: chi li prende avrebbe subito una coppia
      if (s.discard.some((d) => fRank(d) === fRank(c))) v += 6;
    }
    return v;
  };
}

function sortForDiscard(s: BurracoState, p: number, level: AiLevel = 'medium'): FCard[] {
  const score = keepScore(s, p, level);
  return s.hands[p].slice().sort((a, b) => score(a) - score(b));
}

function chooseDiscard(s: BurracoState, p: number, level: AiLevel, rng: Rng): FCard {
  const hand = s.hands[p];
  if (hand.length === 1) return hand[0];
  const ranked = sortForDiscard(s, p, level);
  if (level === 'easy') return ranked[Math.floor(rng() * Math.min(3, ranked.length - 1))];
  return ranked[0];
}
