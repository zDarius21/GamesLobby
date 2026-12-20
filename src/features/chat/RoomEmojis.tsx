/**
 * Emoji rapide delle stanze online: chi ne tocca una la fa comparire per 2 secondi vicino al proprio posto,
 * sugli schermi di tutti. Passano da un canale "broadcast" di Supabase: niente database, niente cronologia
 * (chi entra dopo non le vede). Dopo averne mandata una si aspetta 2 secondi per la successiva.
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/ui/theme';
import type { ChatKind } from './api';

/**
 * Emoji che si possono mandare (e le sole che si mostrano quando arrivano). Solo emoji del 2018 o prima
 * (Unicode 11), che si vedono anche sui telefoni Android più vecchi. Le versioni dell'app che non ne conoscono
 * una nuova la ignorano.
 */
export const QUICK_EMOJIS = [
  // facce
  '😂', '🤣', '😍', '😎', '😏', '🤔', '🙄', '😮', '😱', '🤯', '😡', '😭', '😴', '🥳', '🤡', '😈', '🙈',
  // gesti e cose
  '👏', '💪', '🙏', '🐢', '🍀', '🎉', '🔥', '💩',
];
/** Quanto resta visibile un'emoji. */
export const EMOJI_SHOW_MS = 2000;
/** Attesa tra un'emoji e la successiva. */
export const EMOJI_COOLDOWN_MS = 2000;

type EmojiPayload = { user_id: string; emoji: string };
type Listener = (p: EmojiPayload) => void;

/**
 * Un solo canale per stanza in tutta l'app: il nome deve essere uguale per tutti i giocatori (è così che si
 * ricevono i messaggi), e aprirlo due volte con lo stesso nome darebbe errore. Si chiude con l'ultimo che lo usa.
 */
const hubs = new Map<string, { ch: RealtimeChannel; listeners: Set<Listener>; refs: number }>();

function joinHub(topic: string, listener: Listener) {
  if (!supabase) return { send: (_p: EmojiPayload) => {}, leave: () => {} };
  const sb = supabase;
  let hub = hubs.get(topic);
  if (!hub) {
    const listeners = new Set<Listener>();
    const ch = sb
      .channel(topic, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'emoji' }, ({ payload }) => listeners.forEach((l) => l(payload as EmojiPayload)))
      .subscribe();
    hub = { ch, listeners, refs: 0 };
    hubs.set(topic, hub);
  }
  hub.refs++;
  hub.listeners.add(listener);
  const h = hub;
  return {
    send: (p: EmojiPayload) => {
      h.ch.send({ type: 'broadcast', event: 'emoji', payload: p }).catch(() => {});
    },
    leave: () => {
      h.listeners.delete(listener);
      if (--h.refs === 0) {
        hubs.delete(topic);
        sb.removeChannel(h.ch).catch(() => {});
      }
    },
  };
}

export interface EmojiBurst {
  emoji: string;
  /** Cambia a ogni emoji (anche se è la stessa di prima): fa ripartire l'animazione. */
  id: number;
}

let burstSeq = 0;

/** Emoji della stanza: quelle visibili adesso (per giocatore) e la funzione per mandarne una. */
export function useRoomEmojis(kind: ChatKind, roomId: string, userId: string) {
  const [bursts, setBursts] = useState<Record<string, EmojiBurst>>({});
  const [coolUntil, setCoolUntil] = useState(0);
  const sendRef = useRef<(p: EmojiPayload) => void>(() => {});
  // ultimo arrivo per giocatore: chi ne manda troppe (app modificata) viene ignorato
  const lastFrom = useRef<Record<string, number>>({});

  const show = useCallback((user: string, emoji: string) => {
    const id = ++burstSeq;
    setBursts((b) => ({ ...b, [user]: { emoji, id } }));
    setTimeout(
      () =>
        setBursts((b) => {
          if (b[user]?.id !== id) return b;
          const next = { ...b };
          delete next[user];
          return next;
        }),
      EMOJI_SHOW_MS,
    );
  }, []);

  useEffect(() => {
    const hub = joinHub(`emoji:${kind}:${roomId}`, (p) => {
      if (!p || typeof p.user_id !== 'string' || !QUICK_EMOJIS.includes(p.emoji) || p.user_id === userId) return;
      const now = Date.now();
      if (now - (lastFrom.current[p.user_id] ?? 0) < EMOJI_COOLDOWN_MS * 0.75) return;
      lastFrom.current[p.user_id] = now;
      show(p.user_id, p.emoji);
    });
    sendRef.current = hub.send;
    return hub.leave;
  }, [kind, roomId, userId, show]);

  // quando finisce l'attesa il tasto torna attivo
  const cooling = coolUntil > Date.now();
  useEffect(() => {
    if (!cooling) return;
    const t = setTimeout(() => setCoolUntil(0), coolUntil - Date.now());
    return () => clearTimeout(t);
  }, [cooling, coolUntil]);

  const send = useCallback(
    (emoji: string) => {
      const now = Date.now();
      if (now < coolUntil) return;
      setCoolUntil(now + EMOJI_COOLDOWN_MS);
      show(userId, emoji);
      sendRef.current({ user_id: userId, emoji });
    },
    [coolUntil, show, userId],
  );

  return { bursts, send, cooling };
}

/** L'emoji che compare vicino a un giocatore (si mette dentro un contenitore con posizione). */
export function EmojiBubble({ burst, size = 52 }: { burst: EmojiBurst | undefined; size?: number }) {
  if (!burst) return null;
  return (
    <Animated.View
      key={burst.id}
      pointerEvents="none"
      entering={ZoomIn.springify().damping(11)}
      exiting={FadeOut.duration(200)}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.95)',
        borderWidth: 2,
        borderColor: 'rgba(0,0,0,0.08)',
        elevation: 6,
        shadowColor: '#000',
        shadowOpacity: 0.25,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      }}
    >
      <Text style={{ fontSize: size * 0.58 }}>{burst.emoji}</Text>
    </Animated.View>
  );
}

/**
 * Emoji intorno al tavolo delle carte, al posto di chi le ha mandate.
 * `seatUsers[r]`: chi siede `r` posti dopo di me (0 = io, in basso; poi destra, di fronte, sinistra).
 */
export function SeatEmojiLayer({ bursts, seatUsers }: { bursts: Record<string, EmojiBurst>; seatUsers: (string | null)[] }) {
  const n = seatUsers.length;
  const SIZE = 56;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50 }}>
      {seatUsers.map((user, r) => {
        const burst = user ? bursts[user] : undefined;
        if (!burst) return null;
        // in senso antiorario partendo dal basso, come i posti al tavolo
        const angle = Math.PI / 2 - (r * 2 * Math.PI) / n;
        const x = 50 + 40 * Math.cos(angle);
        const y = r === 0 ? 64 : 50 + 40 * Math.sin(angle);
        return (
          <View
            key={r}
            style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, width: SIZE, height: SIZE, marginLeft: -SIZE / 2, marginTop: -SIZE / 2 }}
          >
            <EmojiBubble burst={burst} size={SIZE} />
          </View>
        );
      })}
    </View>
  );
}

/**
 * Tasto delle emoji (da mettere nell'intestazione, accanto alla chat): apre la scelta; toccando un'emoji
 * la si manda e la finestra si chiude. Durante l'attesa il tasto è spento.
 */
export function EmojiButton({
  onSend,
  cooling,
  tone = 'screen',
}: {
  onSend: (emoji: string) => void;
  cooling: boolean;
  tone?: 'table' | 'screen';
}) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const onTable = tone === 'table';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Emoji rapide"
        accessibilityState={{ disabled: cooling }}
        disabled={cooling}
        onPress={() => setOpen(true)}
        hitSlop={8}
      >
        {({ pressed }) => (
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: onTable ? 'rgba(0,0,0,0.2)' : isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)',
              opacity: cooling ? 0.4 : pressed ? 0.6 : 1,
            }}
          >
            <Text style={{ fontSize: 20 }}>😊</Text>
          </View>
        )}
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Chiudi le emoji" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' }}>
          <View
            style={{
              marginTop: insets.top + 56,
              marginHorizontal: 16,
              alignSelf: 'center',
              maxWidth: 380,
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: 6,
              padding: 10,
              borderRadius: 24,
              backgroundColor: isDark ? '#171717' : '#ffffff',
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            {QUICK_EMOJIS.map((e) => (
              <Pressable
                key={e}
                accessibilityRole="button"
                accessibilityLabel={`Manda ${e}`}
                onPress={() => {
                  setOpen(false);
                  onSend(e);
                }}
              >
                {({ pressed }) => (
                  <View style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 16, opacity: pressed ? 0.5 : 1 }}>
                    <Text style={{ fontSize: 34 }}>{e}</Text>
                  </View>
                )}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
