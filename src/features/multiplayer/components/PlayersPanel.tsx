import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { AppText } from '@/ui/components';
import { raceRanking } from '../logic';
import { Lives } from './Lives';
import type { Player, RoomMode } from '../types';

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <View className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-neutral-800">
      <View className="h-full rounded-full" style={{ width: `${value}%`, backgroundColor: color }} />
    </View>
  );
}

/**
 * Gara: avanzamento di ogni giocatore (solo percentuale, mai i numeri).
 * Cooperativa: avanzamento comune e colore di ciascuno.
 */
export function PlayersPanel({
  mode,
  players,
  me,
  coopProgress,
  counts,
}: {
  mode: RoomMode;
  players: Player[];
  me: string;
  coopProgress?: number;
  counts?: Record<string, number>;
}) {
  if (mode === 'coop') {
    return (
      <View className="gap-2 rounded-2xl bg-slate-100 px-3 py-2.5 dark:bg-neutral-900">
        <View className="flex-row items-center gap-3">
          <Bar value={coopProgress ?? 0} color="#6366f1" />
          <AppText className="w-10 text-right text-sm font-semibold tabular-nums">{coopProgress ?? 0}%</AppText>
        </View>
        <View className="flex-row flex-wrap gap-x-4 gap-y-1">
          {players.map((p) => (
            <View key={p.user_id} className="flex-row items-center gap-1.5">
              <View className="h-3 w-3 rounded-full" style={{ backgroundColor: p.color }} />
              <AppText variant="caption" className="font-medium">
                {p.user_id === me ? 'Tu' : `@${p.username}`} · {counts?.[p.user_id] ?? 0}
              </AppText>
            </View>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View className="gap-1.5 rounded-2xl bg-slate-100 px-3 py-2.5 dark:bg-neutral-900">
      {raceRanking(players).map((p) => (
        <View key={p.user_id} className="flex-row items-center gap-2" style={{ opacity: p.out_at ? 0.5 : 1 }}>
          <View className="h-3 w-3 rounded-full" style={{ backgroundColor: p.color }} />
          <AppText variant="caption" className="w-20 font-medium" numberOfLines={1}>
            {p.user_id === me ? 'Tu' : `@${p.username}`}
          </AppText>
          <Lives mistakes={p.mistakes} size={11} />
          {p.out_at ? (
            <AppText variant="caption" className="flex-1 text-right font-semibold text-red-600 dark:text-red-400">
              {p.out_reason === 'surrender' ? 'Si è arreso' : 'Eliminato'}
            </AppText>
          ) : (
            <>
              <Bar value={p.progress} color={p.color} />
              {p.finished_at ? (
                <Ionicons name="checkmark-circle" size={16} color={p.color} />
              ) : (
                <AppText variant="caption" className="w-9 text-right tabular-nums">
                  {p.progress}%
                </AppText>
              )}
            </>
          )}
        </View>
      ))}
    </View>
  );
}
