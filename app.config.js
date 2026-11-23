// Estende app.json: aggiunge il plugin con le correzioni per la build Android su Windows.
module.exports = ({ config }) => ({
  ...config,
  plugins: [...(config.plugins ?? []), './plugins/withWindowsBuildFixes'],
});
