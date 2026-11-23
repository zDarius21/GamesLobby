import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { joinRoom, mpErrorMessage } from '@/features/multiplayer/api';
import { normalizeRoomCode } from '@/features/multiplayer/logic';
import { AppText, Button, Screen } from '@/ui/components';

/** Apertura da link "sudokuplus://join/ABC123" o da una notifica di invito. */
export default function JoinScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { user, loading } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading || !user) return;
    const c = normalizeRoomCode(code ?? '');
    if (!c) {
      setError('Codice stanza non valido');
      return;
    }
    joinRoom(c)
      .then((id) => router.replace({ pathname: '/room/[id]', params: { id: id } }))
      .catch((e) => setError(mpErrorMessage(e)));
  }, [code, user, loading]);

  if (!loading && !user) return <Redirect href="/login" />;

  return (
    <Screen className="items-center justify-center gap-4">
      {error ? (
        <>
          <AppText variant="heading" className="text-center">
            {error}
          </AppText>
          <Button title="Vai all'Online" onPress={() => router.navigate('/sudoku/online')} className="self-stretch" />
        </>
      ) : (
        <View className="items-center gap-3">
          <ActivityIndicator />
          <AppText variant="muted">Entro nella stanza…</AppText>
        </View>
      )}
    </Screen>
  );
}
