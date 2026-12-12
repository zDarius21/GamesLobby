/*
  Rigenera .expo/types/router.d.ts (i tipi delle route di expo-router, "typedRoutes" in app.json)
  senza avviare Metro: di solito lo fa solo `npx expo start`, quindi dopo aver aggiunto o tolto una
  pagina in app/ il controllo TypeScript fallisce finché non si riavvia il server.

  Uso: node scripts/generate-route-types.js
*/
const path = require('path');

const root = path.resolve(__dirname, '..');
// expo-router legge la cartella delle pagine da qui (nell'app lo sostituisce Metro, in Node va impostata a mano)
process.env.EXPO_ROUTER_APP_ROOT = path.join(root, 'app');

const typedRoutes = require(
  require.resolve('@expo/router-server/build/typed-routes', {
    paths: [path.dirname(require.resolve('@expo/cli/package.json', { paths: [root] }))],
  }),
);
typedRoutes.regenerateDeclarations(path.join(root, '.expo', 'types'));
console.log('Tipi delle route aggiornati in .expo/types/router.d.ts');
