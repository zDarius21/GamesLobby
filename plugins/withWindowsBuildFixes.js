/**
 * Correzioni per compilare Android su Windows (vedi README → "Build locale su Windows").
 * - CMake accorcia da solo i percorsi oggetto troppo lunghi (limite di 260 caratteri).
 * - Usa l'NDK indicato in ANDROID_NDK_VERSION, se impostato (evita di scaricarne un altro).
 */
const { withGradleProperties, withProjectBuildGradle } = require('expo/config-plugins');

module.exports = function withWindowsBuildFixes(config) {
  config = withGradleProperties(config, (cfg) => {
    const props = cfg.modResults.filter((p) => !(p.type === 'property' && p.key === 'expo.android.cmakeObjectPathMax'));
    props.push({ type: 'property', key: 'expo.android.cmakeObjectPathMax', value: '0' });
    cfg.modResults = props;
    return cfg;
  });

  const ndk = process.env.ANDROID_NDK_VERSION;
  if (ndk) {
    config = withProjectBuildGradle(config, (cfg) => {
      const marker = '// sudoku+: ndkVersion';
      if (!cfg.modResults.contents.includes(marker)) {
        cfg.modResults.contents = cfg.modResults.contents.replace(
          'apply plugin: "expo-root-project"',
          `${marker}\next.ndkVersion = "${ndk}"\n\napply plugin: "expo-root-project"`,
        );
      }
      return cfg;
    });
  }
  return config;
};
