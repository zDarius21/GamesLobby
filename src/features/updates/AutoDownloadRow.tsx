import Ionicons from '@expo/vector-icons/Ionicons';
import { Switch, View } from 'react-native';
import { AppText } from '@/ui/components';
import { useUpdatePrefs } from './prefs';

/** Interruttore del profilo: la nuova versione si scarica da solo (in Wi‑Fi) oppure con il tasto nella lobby. */
export function AutoDownloadRow() {
  const auto = useUpdatePrefs((p) => p.autoDownload);
  const setAuto = useUpdatePrefs((p) => p.setAutoDownload);
  return (
    <View className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-slate-100 px-4 py-3 dark:bg-neutral-900">
      <Ionicons name="cloud-download-outline" size={22} color="#0ea5e9" />
      <View className="flex-1">
        <AppText className="font-semibold">Scarica gli aggiornamenti da solo</AppText>
        <AppText variant="caption" className="text-sm">
          {auto
            ? 'Quando esce una nuova versione si scarica da sola in Wi‑Fi; poi basta toccare Installa'
            : 'Quando esce una nuova versione, nella lobby tocchi Scarica e poi Installa'}
        </AppText>
      </View>
      <Switch value={auto} onValueChange={setAuto} accessibilityLabel="Scarica gli aggiornamenti da solo" />
    </View>
  );
}
