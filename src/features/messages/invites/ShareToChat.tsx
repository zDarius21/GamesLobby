/**
 * Sezione «Invita in una chat» delle sale d'attesa: le chat dell'utente (prima i gruppi, poi le 1 a 1) con un tasto
 * «Invia» che manda l'invito alla stanza; si vedono le 5 più recenti, le altre con «Mostra tutte (N)». Se c'è un
 * invito in sospeso (dal tasto «Gioca» di una chat) per questo gioco e l'utente ha creato la stanza, parte da solo.
 * Non si mostra senza utente, senza la migrazione sul server o senza chat.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { Avatar } from '@/ui/Avatar';
import { AppText } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { GroupAvatar } from '../components/ChatHeader';
import { useChat } from '../store';
import { inviteErrorText, sendGameInvite } from './api';
import type { InviteKind } from './games';
import { usePendingShare } from './pendingShare';
import { shareRows } from './shareList';
import { isChatMissingOnServer } from '../api';

type Notice = { ok: boolean; text: string };

export function ShareToChat({
  kind,
  roomId,
  game,
  isHost,
}: {
  kind: InviteKind;
  roomId: string;
  /** Id del gioco della stanza: gioco di carte, 'chess', 'sudoku' o gioco del giorno. */
  game: string;
  /** L'utente ha creato la stanza: solo allora parte l'invito in sospeso. */
  isHost: boolean;
}) {
  const { user, configured } = useAuth();
  const { colors } = useTheme();
  const list = useChat((s) => s.list);
  const serverMissing = useChat((s) => s.serverMissing);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [hidden, setHidden] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const signedIn = configured && !!user;

  // lista non ancora caricata (es. sala d'attesa aperta da un link): si chiede
  useEffect(() => {
    if (signedIn && useChat.getState().list === null) void useChat.getState().refresh();
  }, [signedIn]);

  // invito in sospeso dal tasto «Gioca» di una chat: si manda da solo, una volta, solo se è per questo gioco e
  // l'utente ha creato la stanza (altrimenti resta in sospeso finché non scade)
  useEffect(() => {
    if (!signedIn) return;
    const p = usePendingShare.getState().takeFor({ kind, game, isHost });
    if (!p) return;
    // niente controllo "ancora montato": con lo StrictMode l'effetto riparte, ma l'invito è già stato preso
    // e lo stato del componente resta lo stesso
    setBusy((b) => new Set(b).add(p.conversationId));
    sendGameInvite(p.conversationId, kind, roomId)
      .then(() => {
        setSent((s) => new Set(s).add(p.conversationId));
        setNotice({ ok: true, text: `Invito inviato in ${p.conversationName}` });
      })
      .catch((e) => {
        if (isChatMissingOnServer(e)) setHidden(true);
        else setNotice({ ok: false, text: `Invito non inviato in ${p.conversationName}: ${inviteErrorText(e)}` });
      })
      .finally(() => setBusy((b) => withoutId(b, p.conversationId)));
  }, [signedIn, kind, game, isHost, roomId]);

  const send = async (conversationId: string) => {
    if (busy.has(conversationId) || sent.has(conversationId)) return;
    setBusy((b) => new Set(b).add(conversationId));
    setErrors((x) => {
      const next = { ...x };
      delete next[conversationId];
      return next;
    });
    try {
      await sendGameInvite(conversationId, kind, roomId);
      setSent((s) => new Set(s).add(conversationId));
    } catch (e) {
      if (isChatMissingOnServer(e)) setHidden(true);
      else setErrors((x) => ({ ...x, [conversationId]: inviteErrorText(e) }));
    } finally {
      setBusy((b) => withoutId(b, conversationId));
    }
  };

  if (!signedIn || serverMissing || hidden || !list || list.length === 0) return null;

  // le 5 più recenti (o tutte), prima i gruppi e poi le 1 a 1
  const { rows: chats, total, hasMore } = shareRows(list, showAll);

  return (
    <View className="mt-4 gap-2">
      <AppText variant="heading">Invita in una chat</AppText>
      {notice && (
        <View className="flex-row items-center gap-2 px-1">
          <Ionicons
            name={notice.ok ? 'checkmark-circle' : 'alert-circle-outline'}
            size={18}
            color={notice.ok ? '#16a34a' : colors.danger}
          />
          <AppText variant="caption" className={notice.ok ? 'flex-1 font-semibold' : 'flex-1 text-red-600 dark:text-red-400'}>
            {notice.text}
          </AppText>
        </View>
      )}
      {chats.map((c) => {
        const isSent = sent.has(c.id);
        const isBusy = busy.has(c.id);
        return (
          <View key={c.id} className="min-h-14 gap-1 rounded-2xl bg-slate-100 px-3 py-2 dark:bg-neutral-900">
            <View className="flex-row items-center gap-3">
              {c.kind === 'group' ? (
                <GroupAvatar size={36} />
              ) : (
                <Avatar url={c.avatarUrl} name={c.title.replace(/^@/, '')} size={36} />
              )}
              <View className="flex-1">
                <AppText className="font-semibold" numberOfLines={1}>
                  {c.title}
                </AppText>
                {c.kind === 'group' && <AppText variant="caption">{c.memberCount} membri</AppText>}
              </View>
              {isSent ? (
                <View className="flex-row items-center gap-1">
                  <Ionicons name="checkmark" size={18} color={colors.muted} />
                  <AppText variant="caption">Inviato</AppText>
                </View>
              ) : isBusy ? (
                <ActivityIndicator color={colors.accent} />
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Invia l'invito in ${c.title}`}
                  onPress={() => void send(c.id)}
                  className="min-h-11 justify-center rounded-xl bg-indigo-600 px-4 active:opacity-70 dark:bg-blue-600"
                >
                  <AppText className="font-semibold text-white">Invia</AppText>
                </Pressable>
              )}
            </View>
            {errors[c.id] && (
              <AppText variant="caption" className="text-red-600 dark:text-red-400">
                {errors[c.id]}
              </AppText>
            )}
          </View>
        );
      })}
      {hasMore && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Mostra tutte le chat (${total})`}
          onPress={() => setShowAll(true)}
          className="min-h-11 flex-row items-center justify-center gap-1 rounded-xl active:opacity-60"
        >
          <AppText className="font-semibold text-indigo-600 dark:text-sky-400">Mostra tutte ({total})</AppText>
          <Ionicons name="chevron-down" size={16} color={colors.accent} />
        </Pressable>
      )}
    </View>
  );
}

function withoutId(set: Set<string>, id: string): Set<string> {
  const next = new Set(set);
  next.delete(id);
  return next;
}
