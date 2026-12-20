// Estende app.json: aggiunge i plugin con le correzioni per la build Android su Windows e quello dell'APK unico
// (telefono ed emulatore, vedi plugins/withApkUnico.js) e quello che spegne il menu di sviluppo scuotendo il telefono
// e la richiesta del permesso "Dispositivi nelle vicinanze" (plugins/withSenzaStrumentiSviluppo.js).
//
// IOS_FREE_SIGNING=1 (build locale con Xcode e Apple ID gratuito, vedi IOS.md):
// - toglie l'accesso con Apple e le notifiche push, che gli account gratuiti non possono firmare;
// - usa un bundle id diverso (IOS_BUNDLE_ID, se impostato), perché com.sudokuplus.app
//   appartiene al team a pagamento.
const fs = require('fs');
const path = require('path');
const { withFinalizedMod } = require('expo/config-plugins');

const freeSigning = process.env.IOS_FREE_SIGNING === '1';

// Il plugin di expo-apple-authentication viene applicato in automatico: qui si toglie la sua chiave
// dagli entitlements dopo che tutti i file iOS sono stati scritti.
const withoutAppleSignIn = (config) =>
  withFinalizedMod(config, [
    'ios',
    (cfg) => {
      const root = cfg.modRequest.platformProjectRoot;
      for (const dir of fs.readdirSync(root)) {
        const file = path.join(root, dir, `${dir}.entitlements`);
        if (!fs.existsSync(file)) continue;
        const text = fs
          .readFileSync(file, 'utf8')
          .replace(/\s*<key>com\.apple\.developer\.applesignin<\/key>\s*<array>[\s\S]*?<\/array>/, '')
          // neanche le notifiche push si possono firmare con un account gratuito
          .replace(/\s*<key>aps-environment<\/key>\s*<string>[^<]*<\/string>/, '');
        fs.writeFileSync(file, text);
      }
      return cfg;
    },
  ]);

// Notifiche push: progetto EAS (projectId) e, su Android, Firebase. Se mancano l'app si compila lo stesso,
// solo senza notifiche (vedi README, "Notifiche push").
const easProjectId = process.env.EAS_PROJECT_ID || undefined;
const googleServices = fs.existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : undefined;

module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...config.extra,
    ...(easProjectId ? { eas: { ...config.extra?.eas, projectId: easProjectId } } : {}),
  },
  android: googleServices ? { ...config.android, googleServicesFile: googleServices } : config.android,
  ios: freeSigning
    ? {
        ...config.ios,
        usesAppleSignIn: false,
        bundleIdentifier: process.env.IOS_BUNDLE_ID || 'com.sudokuplus.app.local',
      }
    : config.ios,
  plugins: [
    ...(config.plugins ?? []),
    './plugins/withWindowsBuildFixes',
    './plugins/withApkUnico',
    './plugins/withSenzaStrumentiSviluppo',
    ...(freeSigning ? [withoutAppleSignIn] : []),
  ],
});
