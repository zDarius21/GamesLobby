import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import {
  authErrorMessage,
  isAppleAvailable,
  resetPassword,
  signInWithApple,
  signInWithEmail,
  signInWithGoogle,
} from '@/features/auth/authActions';
import { AppText, Button, Input, Screen } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'email' | 'google' | 'apple' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [apple, setApple] = useState(false);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const { isDark } = useTheme();

  useEffect(() => {
    if (Platform.OS === 'ios') isAppleAvailable().then(setApple);
  }, []);

  const run = async (kind: 'email' | 'google' | 'apple', fn: () => Promise<unknown>) => {
    setBusy(kind);
    setError(null);
    try {
      const ok = await fn();
      if (ok !== false) {
        if (router.canGoBack()) router.back();
        else router.replace('/');
      }
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const forgot = async () => {
    if (!email.includes('@')) {
      setError("Scrivi prima la tua email, poi tocca 'Password dimenticata'");
      return;
    }
    try {
      await resetPassword(email);
      Alert.alert('Email inviata', 'Controlla la posta per reimpostare la password.');
    } catch (e) {
      setError(authErrorMessage(e));
    }
  };

  return (
    <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll edges={['bottom', 'left', 'right']}>
        <View className="gap-1 pb-6 pt-2">
          <AppText variant="title">Bentornato</AppText>
          <AppText variant="muted">Accedi per sincronizzare partite e statistiche.</AppText>
        </View>

        <View className="gap-3">
          <Input
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            placeholder="nome@esempio.it"
          />
          <Input
            ref={passwordRef}
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={() => run('email', () => signInWithEmail(email, password))}
            placeholder="••••••••"
          />
          {error && <AppText className="text-red-600 dark:text-red-400">{error}</AppText>}
          <Button
            title="Accedi"
            loading={busy === 'email'}
            disabled={!email || !password || busy !== null}
            onPress={() => run('email', () => signInWithEmail(email, password))}
          />
          <Button title="Password dimenticata?" variant="ghost" onPress={forgot} />
        </View>

        <View className="my-6 flex-row items-center gap-3">
          <View className="h-px flex-1 bg-slate-200 dark:bg-neutral-800" />
          <AppText variant="caption">oppure</AppText>
          <View className="h-px flex-1 bg-slate-200 dark:bg-neutral-800" />
        </View>

        <View className="gap-3">
          <Button
            title="Continua con Google"
            icon="logo-google"
            variant="secondary"
            loading={busy === 'google'}
            disabled={busy !== null}
            onPress={() => run('google', signInWithGoogle)}
          />
          {apple && (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={
                isDark
                  ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                  : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
              }
              cornerRadius={16}
              style={{ height: 56 }}
              onPress={() => run('apple', signInWithApple)}
            />
          )}
        </View>

        <Button
          title="Non hai un account? Registrati"
          variant="ghost"
          className="mt-6"
          onPress={() => router.replace('/register')}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}
