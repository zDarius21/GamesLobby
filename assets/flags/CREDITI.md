# Crediti delle bandiere

Immagini PNG larghe 640 px scaricate da [flagcdn.com](https://flagcdn.com) (`https://flagcdn.com/w640/<codice>.png`).
Le bandiere nazionali sono di pubblico dominio.

Le coordinate indicative di ogni stato (usate per distanza e direzione) vengono dalla tabella
[countries.csv](https://developers.google.com/public-data/docs/canonical/countries_csv) di Google
(licenza CC BY 4.0); per il Sud Sudan, che non c'è, sono state aggiunte a mano.

`src/features/flags/countries.ts` è generato da queste immagini: per ogni bandiera contiene le dimensioni
e il colore prevalente di ogni casella della griglia 8×5, usato per scoprire le caselle dello stesso colore.
