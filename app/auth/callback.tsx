import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { supabase } from '@/lib/supabase';

/** Destinazione dei link di conferma email e del ritorno da Google. */
export default function AuthCallback() {
  const { code } = useLocalSearchParams<{ code?: string }>();

  useEffect(() => {
    (async () => {
      if (supabase && code) {
        const { data } = await supabase.auth.getSession();
        if (!data.session) await supabase.auth.exchangeCodeForSession(code).catch(() => {});
      }
      router.replace('/');
    })();
  }, [code]);

  return (
    <View className="flex-1 items-center justify-center bg-white dark:bg-black">
      <ActivityIndicator />
    </View>
  );
}
