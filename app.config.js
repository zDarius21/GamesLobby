// Estende app.json: aggiunge il plugin con le correzioni per la build Android su Windows.
//
// IOS_FREE_SIGNING=1 (build locale con Xcode e Apple ID gratuito, vedi IOS.md):
// - toglie l'accesso con Apple, che gli account gratuiti non possono firmare;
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
        const text = fs.readFileSync(file, 'utf8').replace(
          /\s*<key>com\.apple\.developer\.applesignin<\/key>\s*<array>[\s\S]*?<\/array>/,
          '',
        );
        fs.writeFileSync(file, text);
      }
      return cfg;
    },
  ]);

module.exports = ({ config }) => ({
  ...config,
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
    ...(freeSigning ? [withoutAppleSignIn] : []),
  ],
});
