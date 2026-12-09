import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  isUsernameAvailable,
  pickAndUploadAvatar,
  updateUsername,
  validateUsername,
} from '@/features/auth/profileApi';
import { Avatar } from '@/ui/Avatar';
import { AppText, Button, Input, Screen } from '@/ui/components';

export default function SetupProfileScreen() {
  const { user, profile, refreshProfile } = useAuth();
  const [username, setUsername] = useState(profile?.username ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile?.username) setUsername(profile.username);
  }, [profile?.username]);

  if (!user) return null;

  const save = async () => {
    const name = username.trim().toLowerCase();
    const invalid = validateUsername(name);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      if (!(await isUsernameAvailable(name, user.id))) {
        setError('Questo username è già in uso');
        return;
      }
      await updateUsername(user.id, name);
      await refreshProfile();
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const changeAvatar = async () => {
    try {
      if (await pickAndUploadAvatar(user.id)) await refreshProfile();
    } catch (e: any) {
      Alert.alert('Impossibile caricare la foto', e?.message ?? String(e));
    }
  };

  return (
    <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll edges={['bottom', 'left', 'right']}>
        <View className="gap-1 pb-6 pt-2">
          <AppText variant="title">Il tuo profilo</AppText>
          <AppText variant="muted">Gli amici ti troveranno con questo username.</AppText>
        </View>
        <Pressable onPress={changeAvatar} className="mb-6 items-center gap-2" accessibilityRole="button">
          <Avatar url={profile?.avatar_url} name={username || user.email} size={96} />
          <AppText className="font-semibold text-indigo-600 dark:text-sky-400">Scegli una foto</AppText>
        </Pressable>
        <View className="gap-3">
          <Input
            label="Username"
            value={username}
            onChangeText={(t) => setUsername(t.toLowerCase().replace(/\s/g, ''))}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={20}
            placeholder="es. mario_rossi"
            onSubmitEditing={save}
          />
          <AppText variant="caption">3–20 caratteri: lettere minuscole, numeri e _</AppText>
          {error && <AppText className="text-red-600 dark:text-red-400">{error}</AppText>}
          <Button title="Salva" loading={busy} onPress={save} />
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
