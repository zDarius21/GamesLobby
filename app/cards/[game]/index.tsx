import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useCardGameId } from '@/features/cards/GameContext';
import { CARD_GAMES, goalCaption, isCardGameId, teamNames } from '@/features/cards/catalog';
import { defaultGoal, goalLabel, goalOptions, matchScores, playerOptions } from '@/features/cards/engine/auto';
import { AI_LEVEL_LABELS, AI_LEVELS, AiLevel, CardGameId } from '@/features/cards/engine/deck';
import { isInProgress, useCardStore } from '@/features/cards/store';
import { AppText, Button, Card, Screen, SegmentedControl } from '@/ui/components';
import { DeckPicker } from '@/features/cards/components/DeckPicker';
import { BlackjackSetup } from '@/features/cards/components/BlackjackSetup';
import { pokerOptionsFor, PokerSetup } from '@/features/cards/components/PokerSetup';
import { useCardPrefs } from '@/features/cards/prefs';
import { GameHeader } from '@/ui/GameHeader';
import { useTheme } from '@/ui/theme';

const DOTS: Record<AiLevel, number> = { easy: 1, medium: 2, hard: 3 };

export default function CardGameHome() {
  const game = useCardGameId();
  if (!isCardGameId(game)) return null;
  return <Home game={game} />;
}

function Home({ game }: { game: CardGameId }) {
  const info = CARD_GAMES[game];
  const session = useCardStore((s) => s.sessions[game]);
  const newGame = useCardStore((s) => s.newGame);
  const abandon = useCardStore((s) => s.abandon);
  const cancel = useCardStore((s) => s.cancel);
  const { colors } = useTheme();
  const inProgress = isInProgress(session) ? session : null;
  const options = playerOptions(game);
  const [players, setPlayers] = useState(inProgress?.state.numPlayers ?? options[0]);
  const goals = goalOptions(game);
  const [goal, setGoal] = useState(defaultGoal(goals, game));

  const play = () => router.push({ pathname: '/play/[game]', params: { game } });

  const start = (level: AiLevel) => {
    const go = () => {
      // Blackjack: fiches iniziali e obiettivo scelti qui sotto
      const { bjStartChips, bjTarget } = useCardPrefs.getState();
      newGame(
        game,
        level,
        players,
        goal,
        game === 'blackjack' ? { startChips: bjStartChips, target: bjTarget } : undefined,
        // Poker: bui scelti qui sotto
        game === 'texas' && goal ? pokerOptionsFor(goal) : undefined,
      );
      play();
    };
    if (inProgress) {
      Alert.alert('Nuova partita?', 'La partita in corso verrà conteggiata come persa.', [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Nuova partita',
          style: 'destructive',
          onPress: () => {
            abandon(game);
            go();
          },
        },
      ]);
    } else {
      go();
    }
  };

  const s = inProgress?.state;
  const names = teamNames(game, s?.numPlayers);
  const match = s ? goalLabel(s) : null;
  const scoreLine =
    s && (!(s.kind === 'trick' && s.game === 'briscola') || match)
      ? matchScores(s).map((v, i) => `${names[i]} ${v}`).join(' · ')
      : s
        ? `${s.hands[0].length} carte in mano`
        : '';

  return (
    <Screen scroll>
      <GameHeader title={info.name} subtitle={info.tagline} />

      {inProgress && s && (
        <Card className="mb-6 gap-3 bg-indigo-50 dark:bg-neutral-900">
          <View className="flex-row items-center justify-between">
            <View className="flex-1">
              <AppText variant="caption" className="font-semibold uppercase tracking-wide">
                Partita in corso
              </AppText>
              <AppText variant="heading">{AI_LEVEL_LABELS[inProgress.level]}</AppText>
            </View>
            <View className="items-end">
              <AppText className="font-semibold">Smazzata {s.handNo}</AppText>
              <AppText variant="caption">{scoreLine}</AppText>
            </View>
          </View>
          <View className="flex-row gap-2">
            <Button title="Riprendi" icon="play" onPress={play} className="flex-1" />
            <Button
              title="Annulla"
              icon="trash-outline"
              variant="danger"
              onPress={() =>
                Alert.alert('Annullare la partita?', 'La partita verrà eliminata e non conterà nelle statistiche.', [
                  { text: 'No', style: 'cancel' },
                  { text: 'Annulla partita', style: 'destructive', onPress: () => cancel(game) },
                ])
              }
            />
          </View>
        </Card>
      )}

      <AppText variant="heading" className="mb-1">
        Nuova partita
      </AppText>
      {options.length > 1 && (
        <View className="mb-2">
          <SegmentedControl
            options={options.map((n) => ({
              value: String(n),
              label: n === 2 ? 'In 2' : n === 3 ? 'In 3' : game === 'tresette-perdere' || game === 'arcobaleno' ? 'In 4' : 'In 4 a coppie',
            }))}
            value={String(players)}
            onChange={(v) => setPlayers(Number(v))}
          />
        </View>
      )}
      {game === 'blackjack' && <BlackjackSetup />}
      {goals.length > 0 && (
        <View className="mb-2">
          <SegmentedControl
            options={goals.map((g) => ({ value: String(g.value), label: g.label }))}
            value={String(goal)}
            onChange={(v) => setGoal(Number(v))}
          />
        </View>
      )}
      <AppText variant="caption" className="mb-3 text-sm">
        {info.playersBy?.[players] ?? info.players}
        {goals.length > 0 ? ` · ${goalCaption(game, goal)}` : ''}
      </AppText>
      {game === 'texas' && goal && <PokerSetup startChips={goal} />}
      <View className="gap-3">
        {AI_LEVELS.map((l) => (
          <Pressable
            key={l}
            accessibilityRole="button"
            accessibilityLabel={`Nuova partita ${AI_LEVEL_LABELS[l]}`}
            onPress={() => start(l)}
            className="min-h-20 flex-row items-center gap-4 rounded-3xl bg-slate-100 px-5 py-4 active:opacity-70 dark:bg-neutral-900"
          >
            <View className="w-10 flex-row flex-wrap gap-1">
              {[1, 2, 3].map((n) => (
                <View
                  key={n}
                  className={`h-3.5 w-3.5 rounded-full ${
                    n <= DOTS[l] ? 'bg-indigo-600 dark:bg-sky-400' : 'bg-slate-300 dark:bg-neutral-700'
                  }`}
                />
              ))}
            </View>
            <View className="flex-1">
              <AppText variant="heading">{AI_LEVEL_LABELS[l]}</AppText>
              <AppText variant="caption" className="text-sm">
                {info.levels[l]}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.muted} />
          </Pressable>
        ))}
      </View>

      {info.deck === 'italiane' && (
        <>
          <AppText variant="heading" className="mb-3 mt-8">
            Carte
          </AppText>
          <DeckPicker />
        </>
      )}
    </Screen>
  );
}
