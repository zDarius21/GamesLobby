# Crediti di pezzi e scacchiere

## Pezzi disegnati

Gli SVG originali sono in `pieces-src/`, presi dal repository di lichess
([lichess-org/lila](https://github.com/lichess-org/lila), cartella `public/piece/<set>/`), che ne riporta autore e
licenza nel suo `COPYING.md`. Le immagini PNG da 192 px in `pieces/` sono ricavate da quegli SVG con
`scripts/build-chess-pieces.js`, senza altre modifiche.

| Nell'app | Set originale | Autore | Licenza |
|---|---|---|---|
| Eleganti | celtic | Maurizio Monge | MIT |
| Fantasia | fantasy | Maurizio Monge | MIT |
| Intagliati | rhosgfx | RhosGFX | CC0 1.0 (pubblico dominio) |

Licenza MIT dei set "celtic" e "fantasy":

```
Copyright (c) Maurizio Monge

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

I set Classici, Moderni e Antichi sono disegnati con le icone di Font Awesome e Material Design Icons
(incluse in `@expo/vector-icons`).

## Scacchiere e tavoli

Le texture delle scacchiere (`boards/`: noce, marmo, pietra) e dei tavoli da gioco (`assets/tables/`: feltro, noce,
pelle) sono disegnate da `scripts/build-textures.js` con rumore procedurale: nessuna immagine esterna.
