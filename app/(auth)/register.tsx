import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { authErrorMessage, signUpWithEmail } from '@/features/auth/authActions';
import { AppText, Button, Card, Input, Screen } from '@/ui/components';

export default function RegisterScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async () => {
    setError(null);
    if (password.length < 8) return setError('La password deve avere almeno 8 caratteri');
    if (password !== confirm) return setError('Le password non coincidono');
    setBusy(true);
    try {
      const needsConfirmation = await signUpWithEmail(email, password);
      if (needsConfirmation) setSent(true);
      else router.replace('/setup-profile');
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Screen edges={['bottom', 'left', 'right']} className="justify-center">
        <Card className="gap-3">
          <AppText variant="heading">Controlla la tua email</AppText>
          <AppText variant="muted">
            Ti abbiamo inviato un link di conferma a {email}. Aprilo da questo telefono, poi accedi.
          </AppText>
          <Button title="Vai all'accesso" onPress={() => router.replace('/login')} />
        </Card>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll edges={['bottom', 'left', 'right']}>
        <View className="gap-1 pb-6 pt-2">
          <AppText variant="title">Crea un account</AppText>
          <AppText variant="muted">Le partite giocate come ospite verranno associate al tuo account.</AppText>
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
            placeholder="nome@esempio.it"
          />
          <Input
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            placeholder="Almeno 8 caratteri"
          />
          <Input
            label="Conferma password"
            value={confirm}
            onChangeText={setConfirm}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            onSubmitEditing={submit}
          />
          {error && <AppText className="text-red-600 dark:text-red-400">{error}</AppText>}
          <Button title="Registrati" loading={busy} disabled={!email || !password} onPress={submit} />
          <Button title="Hai già un account? Accedi" variant="ghost" onPress={() => router.replace('/login')} />
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
