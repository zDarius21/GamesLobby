import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, Switch, View } from 'react-native';
import { BADGES } from '@/features/badges/catalog';
import { myBadges } from '@/features/daily/api';
import { useAuth } from '@/features/auth/AuthProvider';
import { pickAndUploadAvatar } from '@/features/auth/profileApi';
import { DeckPicker } from '@/features/cards/components/DeckPicker';
import { TablePicker } from '@/features/cards/components/TablePicker';
import { TURN_SECONDS, useTurnTimerPrefs } from '@/features/cards/components/TurnTimer';
import { useCardPrefs } from '@/features/cards/prefs';
import { ChessStylePicker } from '@/features/chess/components/ChessStylePicker';
import { useJumpscarePrefs } from '@/features/game/jumpscare';
import { closeInProgress, listInProgress, useInProgressPrefs } from '@/features/inProgress/inProgress';
import { AutoDownloadRow } from '@/features/updates/AutoDownloadRow';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button, Card, IconButton, IconName, Screen, SegmentedControl } from '@/ui/components';
import { ThemePreference, useTheme } from '@/ui/theme';
import { ANIM_SPEED_LABELS, ANIM_SPEEDS, AnimSpeed, useAnimSpeedStore } from '@/ui/animationSpeed';

/** Profilo dell'account (condiviso da tutti i giochi). `showBack`: aperto dalla lobby. */
export function ProfileScreen({ showBack }: { showBack?: boolean }) {
  const { configured, user, profile, refreshProfile, signOut, loading } = useAuth();
  const { preference, setPreference, colors } = useTheme();
  const animSpeed = useAnimSpeedStore((s) => s.speed);
  const setAnimSpeed = useAnimSpeedStore((s) => s.setSpeed);
  const [uploading, setUploading] = useState(false);
  const [badgeCount, setBadgeCount] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (user) myBadges().then((b) => setBadgeCount(b.length)).catch(() => setBadgeCount(null));
    }, [user]),
  );


  const changeAvatar = async () => {
    if (!user) return;
    setUploading(true);
    try {
      const url = await pickAndUploadAvatar(user.id);
      if (url) await refreshProfile();
    } catch (e: any) {
      Alert.alert('Impossibile aggiornare la foto', e?.message ?? String(e));
    } finally {
      setUploading(false);
    }
  };

  const confirmSignOut = () =>
    Alert.alert('Esci', 'Vuoi uscire dal tuo account?', [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Esci', style: 'destructive', onPress: signOut },
    ]);

  return (
    <Screen scroll>
      {showBack && (
        <IconButton
          icon="chevron-back"
          label="Indietro"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          className="-ml-3 mt-2"
        />
      )}
      <View className={showBack ? 'pb-4 pt-2' : 'pb-4 pt-8'}>
        <AppText variant="title">Profilo</AppText>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.accent} />
      ) : user ? (
        <Card className="items-center gap-3 py-6">
          <Pressable
            onPress={changeAvatar}
            accessibilityRole="button"
            accessibilityLabel="Cambia immagine del profilo"
            disabled={uploading}
          >
            <Avatar url={profile?.avatar_url} name={profile?.username ?? user.email} />
            <View className="absolute bottom-0 right-0 h-8 w-8 items-center justify-center rounded-full bg-indigo-600">
              {uploading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="camera" size={16} color="#fff" />
              )}
            </View>
          </Pressable>
          <View className="items-center">
            <AppText variant="heading">@{profile?.username ?? '…'}</AppText>
            <AppText variant="caption">{user.email}</AppText>
          </View>
          <Button
            title="Modifica username"
            variant="ghost"
            icon="create-outline"
            onPress={() => router.push('/setup-profile')}
          />
        </Card>
      ) : (
        <Card className="gap-3">
          <AppText variant="heading">Gioca come ospite</AppText>
          <AppText variant="muted">
            {configured
              ? 'Accedi per salvare le partite nel cloud, ritrovare le statistiche su ogni dispositivo e sfidare gli amici.'
              : 'Supabase non è ancora configurato: le partite vengono salvate solo su questo telefono. Segui il README per attivare gli account.'}
          </AppText>
          {configured && (
            <View className="gap-2 pt-1">
              <Button title="Accedi" icon="log-in-outline" onPress={() => router.push('/login')} />
              <Button title="Crea un account" variant="secondary" onPress={() => router.push('/register')} />
            </View>
          )}
        </Card>
      )}

      {user && (
        <View className="mt-8 gap-2">
          <AppText variant="heading" className="mb-1">
            Traguardi
          </AppText>
          <ProfileRow
            icon="ribbon-outline"
            label="Badge"
            value={badgeCount !== null ? `${badgeCount}/${BADGES.length}` : undefined}
            onPress={() => router.push('/badges')}
          />
          <ProfileRow icon="podium-outline" label="Classifiche" onPress={() => router.push('/leaderboard')} />
        </View>
      )}


      <AppText variant="heading" className="mb-3 mt-8">
        Aspetto
      </AppText>
      <SegmentedControl<ThemePreference>
        options={[
          { value: 'system', label: 'Sistema' },
          { value: 'light', label: 'Chiaro' },
          { value: 'dark', label: 'Scuro' },
        ]}
        value={preference}
        onChange={setPreference}
      />

      <AppText variant="heading" className="mb-1 mt-8">
        Velocità delle animazioni
      </AppText>
      <AppText variant="caption" className="mb-3 text-sm">
        {ANIM_SPEED_LABELS[animSpeed]} · carte, scacchi e pause tra le mosse del computer (1 = più lenta, 5 = più veloce)
      </AppText>
      <SegmentedControl<string>
        options={ANIM_SPEEDS.map((v) => ({ value: String(v), label: String(v) }))}
        value={String(animSpeed)}
        onChange={(v) => setAnimSpeed(Number(v) as AnimSpeed)}
      />

      <AppText variant="heading" className="mb-3 mt-8">
        Partite
      </AppText>
      <KeepGamesRow />

      {Platform.OS === 'android' && (
        <>
          <AppText variant="heading" className="mb-3 mt-8">
            Aggiornamenti
          </AppText>
          <AutoDownloadRow />
        </>
      )}

      <AppText variant="heading" className="mb-3 mt-8">
        Sudoku
      </AppText>
      <JumpscareRow />

      <AppText variant="heading" className="mb-3 mt-8">
        Carte italiane
      </AppText>
      <DeckPicker />
      <View className="mt-3">
        <TurnTimerRow />
      </View>
      <View className="mt-3">
        <ScopaOrderRow />
      </View>

      <AppText variant="heading" className="mb-3 mt-8">
        Tavolo da gioco
      </AppText>
      <TablePicker />

      <AppText variant="heading" className="mb-3 mt-8">
        Scacchi
      </AppText>
      <ChessStylePicker />

      {user && (
        <Button title="Esci" variant="danger" icon="log-out-outline" onPress={confirmSignOut} className="mt-8" />
      )}
    </Screen>
  );
}

/** Tempo per tirare una carta nei giochi a prese e nella Scopa. */
function TurnTimerRow() {
  const enabled = useTurnTimerPrefs((p) => p.enabled);
  const setEnabled = useTurnTimerPrefs((p) => p.setEnabled);
  return (
    <View className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 py-3 dark:bg-neutral-900">
      <Ionicons name="timer-outline" size={22} color="#ef4444" />
      <View className="flex-1">
        <AppText className="font-semibold">Tempo per tirare: {TURN_SECONDS} secondi</AppText>
        <AppText variant="caption" className="text-sm">
          Briscola, 151, Tresette e Scopa: allo scadere si tira una carta a caso
        </AppText>
      </View>
      <Switch value={enabled} onValueChange={setEnabled} accessibilityLabel={`Tempo per tirare una carta: ${TURN_SECONDS} secondi`} />
    </View>
  );
}

/** Scopa e Scopone: carte in mano in fila per numero invece che raggruppate per seme. */
function ScopaOrderRow() {
  const byRank = useCardPrefs((p) => p.scopaHandOrder === 'rank');
  const setOrder = useCardPrefs((p) => p.setScopaHandOrder);
  return (
    <View className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 py-3 dark:bg-neutral-900">
      <Ionicons name="swap-horizontal" size={22} color="#10b981" />
      <View className="flex-1">
        <AppText className="font-semibold">Scopa: carte in ordine di numero</AppText>
        <AppText variant="caption" className="text-sm">
          {byRank ? 'Dall’asso al re, senza guardare il seme' : 'Spento: raggruppate per seme'}. Si cambia anche al tavolo
        </AppText>
      </View>
      <Switch
        value={byRank}
        onValueChange={(v) => setOrder(v ? 'rank' : 'suit')}
        accessibilityLabel="Scopa: carte in mano in ordine di numero"
      />
    </View>
  );
}

/** "Salva le partite in corso": spento, uscendo da una partita la si chiude (e non resta "In corso"). */
function KeepGamesRow() {
  const keep = useInProgressPrefs((p) => p.keep);
  const setKeep = useInProgressPrefs((p) => p.setKeep);
  const toggle = (value: boolean) => {
    if (value) return setKeep(true);
    const open = listInProgress().filter((g) => !g.daily);
    if (open.length === 0) return setKeep(false);
    Alert.alert(
      open.length === 1 ? 'Chiudere la partita in corso?' : `Chiudere le ${open.length} partite in corso?`,
      `${open.map((g) => `• ${g.name}`).join('\n')}\n\nNon contano nelle statistiche.`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Chiudi e disattiva',
          style: 'destructive',
          onPress: () => {
            setKeep(false);
            closeInProgress({ daily: false });
          },
        },
      ],
    );
  };
  return (
    <View className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 py-3 dark:bg-neutral-900">
      <Ionicons name="time-outline" size={22} color="#6366f1" />
      <View className="flex-1">
        <AppText className="font-semibold">Salva le partite in corso</AppText>
        <AppText variant="caption" className="text-sm">
          {keep
            ? 'Se esci da una partita la ritrovi dopo, segnata «In corso»'
            : 'Uscendo da una partita (Sudoku, scacchi, carte, allenamenti) la chiudi e la prossima volta ricominci da capo. Le sfide del giorno restano finché non le finisci'}
        </AppText>
      </View>
      <Switch value={keep} onValueChange={toggle} accessibilityLabel="Salva le partite in corso" />
    </View>
  );
}

/** Interruttore dei suoni del Sudoku: voce che esulta quando vinci, neonato che piange quando perdi (Gara online). */
function JumpscareRow() {
  const enabled = useJumpscarePrefs((p) => p.enabled);
  const setEnabled = useJumpscarePrefs((p) => p.setEnabled);
  return (
    <View className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 py-3 dark:bg-neutral-900">
      <Ionicons name="volume-high-outline" size={22} color="#f59e0b" />
      <View className="flex-1">
        <AppText className="font-semibold">Suoni quando vinci o perdi</AppText>
        <AppText variant="caption" className="text-sm">
          «Bravo Luca!» se vinci, un neonato che piange se perdi in Gara. A tutto volume, anche col telefono in
          silenzioso (iPhone)
        </AppText>
      </View>
      <Switch value={enabled} onValueChange={setEnabled} accessibilityLabel="Suoni quando vinci o perdi a Sudoku" />
    </View>
  );
}

function ProfileRow({ icon, label, value, onPress }: { icon: IconName; label: string; value?: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 active:opacity-70 dark:bg-neutral-900"
    >
      <Ionicons name={icon} size={22} color={colors.text} />
      <AppText className="flex-1 font-semibold">{label}</AppText>
      {value && <AppText variant="muted">{value}</AppText>}
      <Ionicons name="chevron-forward" size={20} color={colors.muted} />
    </Pressable>
  );
}
