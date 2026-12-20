/**
 * L'APK unico è "debugOptimized" (vedi plugins/withApkUnico.js), quindi React Native ci lascia gli strumenti di
 * sviluppo. Due di questi si vedono sul telefono di chi usa l'app e qui si spengono:
 *
 * - Menu di sviluppo scuotendo il telefono: si toglie solo lo scuotimento. Il menu resta raggiungibile da tastiera
 *   nell'emulatore (Ctrl+M) o con "adb shell input keyevent 82", e Metro continua a funzionare come prima.
 *
 * - Permesso "Dispositivi nelle vicinanze": su Android 17 React Native chiede ACCESS_LOCAL_NETWORK all'avvio, per
 *   raggiungere Metro su un indirizzo della rete locale. Togliendolo dal manifest la richiesta viene rifiutata
 *   in silenzio, senza finestra. Metro resta raggiungibile:
 *   - telefono via USB con adb reverse (localhost, che non ha bisogno del permesso);
 *   - emulatore del PC (10.0.2.2) con Android 16 o precedente, dove il permesso non esiste.
 *   Su un emulatore con Android 17 servirebbe invece "adb reverse tcp:8081 tcp:8081" e "localhost:8081" come
 *   indirizzo del bundle nel menu di sviluppo.
 */
const { AndroidConfig, withMainApplication } = require('expo/config-plugins');

const MARKER = '// gameslobby: niente menu scuotendo';

module.exports = function withSenzaStrumentiSviluppo(config) {
  config = AndroidConfig.Permissions.withBlockedPermissions(config, ['android.permission.ACCESS_LOCAL_NETWORK']);

  config = withMainApplication(config, (cfg) => {
    let text = cfg.modResults.contents;
    if (text.includes(MARKER)) return cfg;
    if (cfg.modResults.language !== 'kt') throw new Error('withSenzaStrumentiSviluppo: MainApplication non è in Kotlin');

    const anchor = 'ApplicationLifecycleDispatcher.onApplicationCreate(this)';
    if (!text.includes(anchor)) {
      throw new Error(`withSenzaStrumentiSviluppo: in MainApplication.kt non trovo "${anchor}" (è cambiato il modello di Expo?)`);
    }
    text = text
      .replace(/\nimport /, '\nimport com.facebook.react.devsupport.DevMenuConfiguration\nimport ')
      .replace(
        anchor,
        `${anchor}\n    ${MARKER}\n    reactHost.setDevMenuConfiguration(DevMenuConfiguration(shakeGestureEnabled = false))`,
      );
    cfg.modResults.contents = text;
    return cfg;
  });
  return config;
};
