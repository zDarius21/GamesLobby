import { Text, View } from 'react-native';
import { formatTry, ReflexTry } from './engine';

const GREEN = '#16a34a';
const RED = '#dc2626';

/** Un pallino per round: il tempo (verde) o la partenza anticipata (rosso). */
export function TryDots({ tries, rounds }: { tries: ReflexTry[]; rounds: number }) {
  return (
    <View className="flex-row justify-center gap-2">
      {Array.from({ length: rounds }, (_, i) => {
        const t = tries[i];
        const done = i < tries.length;
        return (
          <View
            key={i}
            style={{
              minWidth: 56,
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 999,
              alignItems: 'center',
              backgroundColor: !done ? 'rgba(148,163,184,0.2)' : t === null ? RED : GREEN,
            }}
          >
            <Text style={{ color: done ? '#fff' : '#94a3b8', fontSize: 12, fontWeight: '700' }}>{done ? formatTry(t) : `${i + 1}`}</Text>
          </View>
        );
      })}
    </View>
  );
}

