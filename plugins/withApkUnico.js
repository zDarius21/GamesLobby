/**
 * Un solo APK (GamesLobby.apk) per i telefoni e per l'emulatore, compilato come "debugOptimized":
 * - codice nativo ottimizzato come nella release;
 * - il JavaScript è dentro l'APK (versione di produzione, compilata da Hermes): senza Metro l'app funziona
 *   da sola come quella normale;
 * - se trova Metro prende il JavaScript da lì, con il ricaricamento a caldo. React Native lo cerca da solo:
 *   nell'emulatore sul PC (10.0.2.2:8081), sul telefono su localhost:8081 (cioè il PC solo se collegato via USB
 *   con adb reverse tcp:8081 tcp:8081; altrimenti non c'è e l'app usa il suo, senza attese).
 * Per tenerlo piccolo: Java/Kotlin ridotti da R8 come nella release e librerie native compresse nell'APK.
 */
const { withAppBuildGradle, withGradleProperties } = require('expo/config-plugins');

const MARKER = '// gameslobby: apk unico';

function setProperty(props, key, value) {
  const rest = props.filter((p) => !(p.type === 'property' && p.key === key));
  rest.push({ type: 'property', key, value });
  return rest;
}

module.exports = function withApkUnico(config) {
  config = withGradleProperties(config, (cfg) => {
    // librerie native compresse: APK molto più piccolo (si estraggono all'installazione)
    cfg.modResults = setProperty(cfg.modResults, 'expo.useLegacyPackaging', 'true');
    // Indirizzo proposto dal menu di sviluppo ("Change bundle location"): localhost invece dell'IP del PC
    // che ha compilato, così l'APK che si distribuisce non si porta dietro l'indirizzo della rete di casa
    cfg.modResults = setProperty(cfg.modResults, 'reactNativeDevServerIp', 'localhost');
    return cfg;
  });

  config = withAppBuildGradle(config, (cfg) => {
    let text = cfg.modResults.contents;
    if (text.includes(MARKER)) return cfg;
    // solo "debug" resta senza JavaScript dentro: debugOptimized lo include
    text = text.replace(/\nreact \{\n/, `\nreact {\n    ${MARKER}\n    debuggableVariants = ["debug"]\n`);
    // debugOptimized nasce da "debug" (lo crea React Native): qui prende R8 e la compressione delle immagini
    // della release. finalizeDsl gira dopo quello di React Native, che è registrato prima.
    text += `
${MARKER}
androidComponents {
    finalizeDsl { ext ->
        def tipo = ext.buildTypes.findByName("debugOptimized")
        if (tipo != null) {
            tipo.minifyEnabled = true
            tipo.proguardFiles(android.getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            tipo.crunchPngs = true
        }
    }
}
`;
    cfg.modResults.contents = text;
    return cfg;
  });
  return config;
};
