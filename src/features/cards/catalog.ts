import type { ComponentProps } from 'react';
import type MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { AiLevel, CardGameId } from './engine/deck';
import { fmtPokerChips, START_CHIPS } from './engine/poker';

type McIcon = ComponentProps<typeof MaterialCommunityIcons>['name'];

export interface CardGameInfo {
  id: CardGameId;
  name: string;
  tagline: string;
  players: string;
  /** Giochi che si possono fare con un numero diverso di giocatori: descrizione per ciascuno. */
  playersBy?: Record<number, string>;
  icon: McIcon;
  /** Mazzo usato (per raggruppare i giochi nella lobby): `colori` per i giochi con un mazzo proprio. */
  deck: 'italiane' | 'francesi' | 'colori';
  /** Colore del riquadro nella lobby. */
  color: string;
  levels: Record<AiLevel, string>;
  rules: { title: string; body: string }[];
}

const POINTS_TRESETTE =
  'Asso 1 punto; Tre, Due, Re, Cavallo e Fante 1/3 di punto; le altre carte non valgono nulla. ' +
  "Chi fa l'ultima presa guadagna 1 punto. I terzi si arrotondano per difetto: in tutto si fanno 11 punti a smazzata.";

export const CARD_GAMES: Record<CardGameId, CardGameInfo> = {
  briscola: {
    id: 'briscola',
    name: 'Briscola',
    tagline: 'Il classico, in due o a coppie: 120 punti in palio',
    players: 'Tu contro il computer',
    playersBy: { 2: 'Tu contro il computer', 4: 'Tu e il tuo compagno contro due avversari' },
    icon: 'cards-playing',
    deck: 'italiane',
    color: '#ea580c',
    levels: {
      easy: 'Il computer gioca un po\' a caso',
      medium: 'Sa quando caricare e quando strozzare',
      hard: 'Conta le carte e a fine mazzo non sbaglia',
    },
    rules: [
      {
        title: 'Scopo',
        body: 'Fare più di 60 dei 120 punti in palio. Con 60 a testa la partita è pari. Si gioca in due oppure in quattro a coppie (il compagno è quello di fronte): in coppia si sommano i punti delle prese di entrambi.',
      },
      {
        title: 'Svolgimento',
        body: 'Si ricevono 3 carte; la carta successiva, scoperta sotto il mazzo, indica il seme di briscola. A turno si gioca una carta: non c\'è obbligo di rispondere al seme. Chi prende pesca per primo, poi gli altri in ordine di gioco, finché il mazzo non finisce.',
      },
      {
        title: 'Chi prende',
        body: 'Vince la presa la briscola più alta; se non ci sono briscole, la carta più alta del seme giocato per primo. Ordine: Asso, Tre, Re, Cavallo, Fante, 7, 6, 5, 4, 2.',
      },
      { title: 'Punti', body: 'Asso 11, Tre 10, Re 4, Cavallo 3, Fante 2. Le altre carte (lisci) valgono 0.' },
      {
        title: 'Partita',
        body: 'Si sceglie prima di iniziare: secca (una smazzata), 2 su 3 o 3 su 5. Nelle partite lunghe vince chi si aggiudica per primo 2 (o 3) smazzate; una smazzata finita 60 a 60 non conta.',
      },
    ],
  },
  centocinquantuno: {
    id: 'centocinquantuno',
    name: '151',
    tagline: 'Briscola a 5 carte con le accuse Re+Cavallo',
    players: 'Tu contro il computer · vince chi arriva a 151',
    icon: 'crown',
    deck: 'italiane',
    color: '#b45309',
    levels: {
      easy: "Il computer gioca un po' a caso",
      medium: 'Si tiene le coppie da accusare',
      hard: 'Conta le carte e a fine mazzo non sbaglia',
    },
    rules: [
      {
        title: 'Svolgimento',
        body: "Come la Briscola, ma si tengono 5 carte in mano. La carta scoperta sotto il mazzo indica la briscola; chi prende pesca per primo. Finché c'è mazzo non c'è obbligo di rispondere al seme.",
      },
      {
        title: 'Scambio del 7',
        body: "Chi ha il 7 di briscola, nel suo turno e prima di giocare, può scambiarlo con la briscola scoperta sotto il mazzo. Non si può più fare all'ultima pescata.",
      },
      {
        title: 'Mazzo finito',
        body: 'Quando le carte del mazzo sono finite bisogna rispondere al seme giocato per primo; se non lo si ha, bisogna giocare briscola. Solo senza seme e senza briscole si può giocare qualsiasi carta.',
      },
      {
        title: 'Accuse',
        body: "Appena un giocatore ha in mano Re e Cavallo dello stesso seme (già nella distribuzione, dopo una pescata o dopo lo scambio del 7) li accusa: 20 punti, 40 se sono di briscola. Ogni seme si accusa una volta sola per smazzata; le accuse sono automatiche e le carte restano in mano.",
      },
      {
        title: 'Punti',
        body: "Asso 11, Tre 10, Re 4, Cavallo 3, Fante 2 (120 per smazzata), più le accuse. Si giocano più smazzate: il punteggio si conta a fine smazzata e vince chi arriva a 151 punti, con più punti dell'avversario (in parità si gioca un'altra smazzata).",
      },
    ],
  },
  scopa: {
    id: 'scopa',
    name: 'Scopa',
    tagline: 'Prendi le carte in tavola e fai scopa',
    players: 'Tu contro il computer · ai 11 punti',
    icon: 'broom',
    deck: 'italiane',
    color: '#16a34a',
    levels: {
      easy: 'Prende quando può, senza pensarci troppo',
      medium: 'Evita di lasciarti scope facili',
      hard: 'Tiene il conto delle carte uscite',
    },
    rules: [
      {
        title: 'Svolgimento',
        body: '3 carte a testa e 4 scoperte in tavola (se escono tre re si rimescola). Quando le mani finiscono se ne distribuiscono altre 3, fino alla fine del mazzo.',
      },
      {
        title: 'Prese',
        body: 'Giocando una carta si prende la carta in tavola di pari valore oppure più carte la cui somma è uguale. Se c\'è una carta di pari valore bisogna prendere quella. Se non si può prendere, la carta resta in tavola. Fante vale 8, Cavallo 9, Re 10.',
      },
      {
        title: 'Scopa',
        body: 'Chi svuota la tavola fa scopa (1 punto). L\'ultima presa della smazzata non vale scopa. Le carte rimaste a fine smazzata vanno a chi ha preso per ultimo.',
      },
      {
        title: 'Punti a fine smazzata',
        body: '1 punto ciascuno per: più carte, più denari, il settebello (7 di denari), la primiera. Primiera: si somma la carta migliore di ogni seme (7 = 21, 6 = 18, Asso = 16, 5 = 15, 4 = 14, 3 = 13, 2 = 12, figure = 10). Vince chi arriva a 11.',
      },
    ],
  },
  'scopa-accusa': {
    id: 'scopa-accusa',
    name: 'Scopa accusa',
    tagline: "Accusi da 3 punti e l'asso piglia tutto",
    players: 'Tu contro il computer · ai 21 punti',
    icon: 'bullhorn',
    deck: 'italiane',
    color: '#ca8a04',
    levels: {
      easy: 'Prende quando può, senza pensarci troppo',
      medium: "Tiene d'occhio scope e assi",
      hard: 'Conta le carte e gli assi usciti',
    },
    rules: [
      {
        title: 'Accusi',
        body: "Ogni volta che si ricevono le carte si accusano le coppie: due assi, due due, due tre, oppure asso-due, asso-tre o due-tre dello stesso seme. Ogni accuso vale 3 punti e sono cumulabili nella stessa mano (es. asso, due e tre di denari = 3 accusi = 9 punti). Gli accusi sono dichiarati in automatico e si annunciano senza dire quali carte sono: si sente solo accusa, accusa doppia o accusa tripla. I punti valgono solo se chi accusa fa almeno una presa in quella mano: se finisce le 3 carte senza prendere niente, l'accusa non conta.",
      },
      {
        title: "L'asso piglia tutto",
        body: "Giocando un asso si prendono tutte le carte in tavola, tranne quando in tavola c'è già un asso: in quel caso l'asso prende solo l'asso. La presa di tutta la tavola con l'asso non vale come scopa.",
      },
      {
        title: 'Il resto',
        body: '3 carte a testa e 4 in tavola, prese per valore o per somma come nella Scopa. A fine smazzata: carte, denari, settebello, primiera e scope, più gli accusi. Vince chi arriva a 21.',
      },
    ],
  },
  scopone: {
    id: 'scopone',
    name: 'Scopone scientifico',
    tagline: 'In coppia col computer, 10 carte a testa',
    players: 'Tu e il tuo compagno contro due avversari',
    icon: 'account-group',
    deck: 'italiane',
    color: '#0d9488',
    levels: {
      easy: 'Avversari distratti',
      medium: 'Avversari attenti alle scope',
      hard: 'Contano le carte uscite',
    },
    rules: [
      {
        title: 'Squadre',
        body: 'Si gioca in quattro, a coppie: il tuo compagno è seduto di fronte. Si gioca in senso antiorario.',
      },
      {
        title: 'Svolgimento',
        body: 'Tutte le 40 carte vengono distribuite (10 a testa) e la tavola parte vuota. Le prese funzionano come nella Scopa: carta di pari valore obbligatoria, altrimenti somma.',
      },
      {
        title: 'Punti',
        body: 'Come nella Scopa: scope, carte, denari, settebello e primiera. Le prese del compagno contano per la tua squadra. Vince la prima coppia che arriva a 11.',
      },
    ],
  },
  tresette: {
    id: 'tresette',
    name: 'Tresette',
    tagline: 'Il gioco di coppia più ragionato',
    players: 'Tu e il tuo compagno contro due avversari',
    playersBy: {
      4: 'Tu e il tuo compagno contro due avversari',
      2: 'Tu contro il computer, pescando dal mazzo',
    },
    icon: 'numeric-3-box-multiple',
    deck: 'italiane',
    color: '#2563eb',
    levels: {
      easy: 'Giocano la prima carta valida',
      medium: 'Rispondono e caricano al compagno',
      hard: 'Contano le carte e giocano le "franche"',
    },
    rules: [
      { title: 'Squadre', body: 'Quattro giocatori a coppie, 10 carte a testa. Non ci sono briscole.' },
      {
        title: 'In due',
        body: "Si ricevono 10 carte a testa e le altre 20 formano il mazzo: dopo ogni presa chi ha preso pesca per primo, poi l'altro, e ognuno mostra per un momento all'avversario la carta pescata. Bisogna rispondere al seme anche finché c'è mazzo.",
      },
      {
        title: 'Prese',
        body: 'Chi è di mano gioca una carta qualsiasi; gli altri devono rispondere al seme se possono. Prende la carta più alta del seme giocato per primo. Ordine: Tre, Due, Asso, Re, Cavallo, Fante, 7, 6, 5, 4.',
      },
      { title: 'Punti', body: POINTS_TRESETTE },
      {
        title: 'Accusi',
        body: 'Alla distribuzione si accusano in automatico: il napoli (Asso, Due e Tre dello stesso seme) vale 3 punti; il buongioco (tre Assi, tre Due o tre Tre) vale 3 punti, quattro ne valgono 4. I punti vanno alla coppia (in due, al giocatore) e si sommano a fine smazzata. Gli accusi di tutti si scoprono alla seconda mano; il tasto Accusi in alto a destra li mostra in ogni momento.',
      },
      {
        title: 'Busso, striscio e volo (in quattro)',
        body: "Chi apre la presa può dare un segnale al compagno, una volta, scegliendolo prima di giocare la carta: busso se ha ancora il Tre o il Due di quel seme (prendi e torna a quel seme), striscio se ne ha ancora ma solo dal Re in giù (niente Asso, Due o Tre di quel seme, neanche la carta giocata), volo se era l'ultima carta di quel seme. I tasti si accendono solo se le carte in mano lo permettono e il segnale compare a tutti. Non si può alla prima mano della smazzata, quella degli accusi. Anche il computer segnala quando apre.",
      },
      {
        title: 'Ammonto (in due)',
        body: "Se nelle 10 carte ricevute hai al massimo 1 punto e ⅓ (contando Assi, Due, Tre e figure), prima di giocare la tua prima carta puoi ammontare: le carte si rimischiano e si ridanno. Il mazziere e i punteggi restano gli stessi. Il computer fa lo stesso quando ha una mano scarsa.",
      },
      {
        title: 'Fine partita',
        body: 'Si gioca ai 21 o ai 31, a scelta prima di iniziare: vince la prima coppia (in due, il primo giocatore) che arriva al punteggio a fine smazzata.',
      },
    ],
  },
  'tresette-perdere': {
    id: 'tresette-perdere',
    name: 'Tresette a perdere',
    tagline: 'Ognuno per sé: vince chi fa meno punti',
    players: 'Tu contro tre avversari',
    playersBy: { 4: 'Tu contro tre avversari', 2: 'Tu contro il computer, pescando dal mazzo' },
    icon: 'arrow-down-bold-circle',
    deck: 'italiane',
    color: '#9333ea',
    levels: {
      easy: 'Avversari ingenui',
      medium: 'Avversari che si liberano delle carte alte',
      hard: 'Contano le carte uscite',
    },
    rules: [
      {
        title: 'Scopo',
        body: "Si gioca ognuno per sé, in quattro o in due (detto anche Rovescino o Ciapanò). Bisogna evitare di prendere punti. In due si ricevono 10 carte a testa e dopo ogni presa si pesca dal mazzo: chi ha preso pesca per primo, e la carta pescata si mostra all'avversario.",
      },
      {
        title: 'Prese',
        body: 'Come nel Tresette: obbligo di rispondere al seme, prende la carta più alta del seme giocato per primo (Tre, Due, Asso, Re, Cavallo, Fante, 7, 6, 5, 4).',
      },
      {
        title: 'Punti',
        body: "L'asso di bastoni vale 11 punti! Gli altri assi 1 punto; Tre, Due, Re, Cavallo e Fante 1/3 di punto; le altre carte nulla. Chi fa l'ultima presa prende 1 punto. I terzi si arrotondano per difetto: in tutto si fanno 21 punti a smazzata.",
      },
      {
        title: 'Cappotto',
        body: 'Chi riesce a prendere tutte le carte che valgono punti non prende nulla, e gli altri prendono 21 punti ciascuno.',
      },
      {
        title: 'Fine partita',
        body: 'Si gioca ai 21 o ai 31, a scelta prima di iniziare: quando a fine smazzata qualcuno arriva al punteggio la partita finisce e vince chi ne ha di meno.',
      },
    ],
  },
  scala40: {
    id: 'scala40',
    name: 'Scala 40',
    tagline: 'Cala tris e scale, apri con 40 punti',
    players: 'Tu contro il computer · si perde a 101',
    icon: 'cards',
    deck: 'francesi',
    color: '#be123c',
    levels: {
      easy: 'Non prende mai dagli scarti',
      medium: 'Prende dagli scarti quando gli servono',
      hard: 'Non ti scarta carte che puoi attaccare',
    },
    rules: [
      {
        title: 'Il mazzo',
        body: 'Due mazzi francesi con 4 jolly (108 carte). Si ricevono 13 carte; una carta va scoperta negli scarti.',
      },
      {
        title: 'Il turno',
        body: "Si pesca una carta dal mazzo oppure l'ultima degli scarti (in questo caso va usata subito in una combinazione), poi si possono calare combinazioni e attaccare carte, e infine si scarta una carta.",
      },
      {
        title: 'Combinazioni',
        body: "Tris o poker: 3 o 4 carte dello stesso valore e di semi diversi. Scala: almeno 3 carte consecutive dello stesso seme (l'asso può stare prima del 2 o dopo il K). Il jolly sostituisce una carta qualsiasi (al massimo uno per combinazione) e chi ha la carta vera può prenderlo attaccandola al suo posto.",
      },
      {
        title: 'Apertura',
        body: 'La prima volta bisogna calare combinazioni per almeno 40 punti nello stesso turno: asso 11 (1 nella scala A-2-3), figure 10, le altre il loro valore. Solo dopo aver aperto si può attaccare alle combinazioni in tavola.',
      },
      {
        title: 'Chiusura e punti',
        body: "Chi scarta l'ultima carta chiude la smazzata. Gli altri prendono i punti delle carte rimaste in mano (jolly 25, asso 11, figure 10), oppure 100 se non avevano aperto. Chi arriva a 101 punti perde. Se il mazzo finisce per la terza volta la smazzata si chiude senza vincitore e tutti contano le carte in mano.",
      },
    ],
  },
  burraco: {
    id: 'burraco',
    name: 'Burraco',
    tagline: 'Scale, tris, pozzetto e burraco: in due o a coppie',
    players: 'Tu contro il computer',
    playersBy: { 2: 'Tu contro il computer', 4: 'Tu e il tuo compagno contro due avversari' },
    icon: 'cards-playing-heart-multiple',
    deck: 'francesi',
    color: '#c2410c',
    levels: {
      easy: 'Prende gli scarti di rado e scarta un po\' a caso',
      medium: 'Prende gli scarti quando gli servono',
      hard: 'Cerca il burraco pulito e non ti passa carte utili',
    },
    rules: [
      {
        title: 'Il mazzo',
        body: 'Due mazzi francesi con 4 jolly (108 carte). Si gioca in due oppure in quattro a coppie, col compagno di fronte. Ognuno riceve 11 carte; altre due mani da 11 carte coperte sono i pozzetti, uno per squadra. Una carta scoperta inizia gli scarti.',
      },
      {
        title: 'Il turno',
        body: "Si pesca una carta dal mazzo oppure si prendono tutti gli scarti insieme. Poi si possono calare combinazioni e attaccare carte a quelle della propria squadra, e infine si scarta una carta.",
      },
      {
        title: 'Combinazioni',
        body: "Scala: almeno 3 carte consecutive dello stesso seme (l'asso può stare prima del 2 o dopo il re). Tris: almeno 3 carte dello stesso valore, di semi qualsiasi. Jolly e pinelle (i 2) sono matte e sostituiscono qualsiasi carta, ma al massimo una per combinazione; un 2 nella scala del suo seme, al suo posto, è una carta normale. Se si attacca la carta che la matta sostituisce, la matta si sposta in fondo alla scala.",
      },
      {
        title: 'Burraco',
        body: 'Una combinazione di 7 carte o più è un burraco: pulito se non ha matte (200 punti), sporco se ne ha una (100 punti).',
      },
      {
        title: 'Pozzetto e chiusura',
        body: "Chi finisce le carte prende il pozzetto della sua squadra: se le ha finite calando lo gioca subito, se le ha finite scartando lo gioca al turno dopo. Per chiudere la squadra deve aver preso il pozzetto e avere almeno un burraco: si chiude scartando l'ultima carta. Dopo il pozzetto, finché non c'è un burraco, bisogna tenere almeno due carte.",
      },
      {
        title: 'Punti',
        body: "Carte calate: jolly 30, pinella 20, asso 15, dall'8 al re 10, dal 3 al 7 5. Si aggiungono i burraco e 100 punti a chi chiude; si tolgono le carte rimaste in mano (stessi valori) e 100 punti a chi non ha preso il pozzetto. La smazzata finisce anche quando nel mazzo restano 2 carte, senza i punti della chiusura.",
      },
      {
        title: 'Fine partita',
        body: 'Si gioca a 2005, 1505 o 1005 punti, a scelta prima di iniziare: vince la squadra che a fine smazzata arriva al punteggio con più punti dell\'altra (a pari punti si gioca un\'altra smazzata).',
      },
    ],
  },
  arcobaleno: {
    id: 'arcobaleno',
    name: 'Arcobaleno',
    tagline: 'Abbina colori e numeri, liberati di tutte le carte e grida «Ultima!»',
    players: 'Tu contro tre avversari',
    playersBy: { 4: 'Tu contro tre avversari', 3: 'Tu contro due avversari', 2: 'Tu contro il computer' },
    icon: 'palette',
    deck: 'colori',
    color: '#7c3aed',
    levels: {
      easy: 'Gioca a caso e spesso si dimentica di dire «Ultima!»',
      medium: 'Tiene i jolly per quando servono',
      hard: 'Ti attacca quando stai per chiudere e non perdona una dimenticanza',
    },
    rules: [
      {
        title: 'Scopo',
        body: "Restare senza carte per primo. Si gioca in 2, 3 o 4, ognuno per sé. Chi chiude la smazzata prende i punti delle carte rimaste in mano agli altri; vince la partita chi arriva per primo a 500, 300 o 150 punti, a scelta prima di iniziare.",
      },
      {
        title: 'Il mazzo',
        body: '108 carte in quattro colori (rosso, giallo, verde e blu): per ogni colore uno 0, due carte dall\'1 al 9 e due di ogni carta azione (Salta, Inverti, +2). In più 4 Jolly e 4 Jolly +4, senza colore. Si ricevono 7 carte; la prima carta scoperta è sempre un numero.',
      },
      {
        title: 'Il turno',
        body: "Si gioca una carta dello stesso colore o dello stesso numero (o simbolo) di quella in cima agli scarti, oppure un Jolly. Se non si può o non si vuole giocare si pesca una carta: se si può giocare la si tira subito, altrimenti si passa. Si gira nel verso indicato al centro del tavolo.",
      },
      {
        title: 'Carte azione',
        body: "Salta: il giocatore successivo perde il turno. Inverti: cambia il verso del giro (in due fa saltare il turno all'altro). +2: il successivo pesca 2 carte e salta il turno. Jolly: chi lo gioca sceglie il colore. Jolly +4: sceglie il colore e il successivo pesca 4 carte e salta il turno; si può giocare solo se non si hanno carte del colore richiesto.",
      },
      {
        title: 'Ultima!',
        body: "Quando stai per restare con una sola carta tocca «Ultima!» prima di giocare la penultima (o subito dopo, se te ne sei dimenticato). Se non lo dici, finché il giocatore successivo non ha mosso gli altri possono toccare «Beccato!» e tu peschi 2 carte. Anche il computer a volte se ne dimentica: tienilo d'occhio!",
      },
      {
        title: 'Punti',
        body: "Chi chiude prende la somma delle carte rimaste agli altri: i numeri valgono il loro valore, Salta, Inverti e +2 valgono 20, i Jolly 50. Se l'ultima carta è un +2 o un +4 il giocatore successivo pesca comunque, e quelle carte contano.",
      },
    ],
  },
  texas: {
    id: 'texas',
    name: "Texas Hold'em",
    tagline: 'Poker No Limit contro tre avversari',
    players: 'Tu contro 3 giocatori',
    icon: 'poker-chip',
    deck: 'francesi',
    color: '#0f766e',
    levels: {
      easy: 'Avversari che vedono troppo spesso',
      medium: 'Avversari che calcolano le probabilità',
      hard: 'Calcoli più precisi e qualche bluff',
    },
    rules: [
      {
        title: 'Scopo',
        body: "Vincere tutte le fiches degli avversari. Se resti senza fiches hai perso. Prima di iniziare scegli con quante fiches parte ciascuno (500, 1.000, 2.500, 5.000 o 10.000) e come vanno i bui: quelli iniziali (di solito l'1% delle fiches, cioè 10/20 con 1.000), di quanto salgono a ogni livello (fissi, +25%, +50% o raddoppiano) e ogni quante mani (3, 6, 10 o 15). Di solito salgono del 50% ogni 6 mani.",
      },
      {
        title: 'La mano',
        body: 'Ognuno riceve 2 carte coperte. Si punta prima del flop (3 carte comuni), dopo il flop, dopo il turn (4ª carta) e dopo il river (5ª carta). Vince chi ha il punto migliore con 5 carte scelte tra le sue 2 e le 5 comuni, oppure chi resta da solo.',
      },
      {
        title: 'Azioni',
        body: "Passa (se non c'è da mettere nulla), Vedi (pareggi la puntata), Rilancia (almeno quanto l'ultimo rilancio), All-in (tutte le fiches), Lascia (abbandoni la mano).",
      },
      {
        title: 'Punti (dal più basso)',
        body: 'Carta alta, Coppia, Doppia coppia, Tris, Scala, Colore, Full, Poker, Scala colore, Scala reale.',
      },
    ],
  },
  blackjack: {
    id: 'blackjack',
    name: 'Blackjack',
    tagline: 'Batti il banco senza superare 21',
    players: 'Tu contro il banco · online da 2 a 4 posti',
    icon: 'cards-playing-spade-multiple',
    deck: 'francesi',
    color: '#0f766e',
    levels: {
      easy: 'Ti suggerisce la mossa migliore · 6 mazzi, il banco sta su tutti i 17',
      medium: 'Nessun aiuto · 6 mazzi, il banco sta su tutti i 17',
      hard: 'Nessun aiuto · 8 mazzi, il banco chiede sul 17 soft',
    },
    rules: [
      {
        title: 'Scopo',
        body: "Fare un punteggio più alto del banco senza superare 21. Prima di iniziare scegli le fiches iniziali (da 100 a 50.000, di solito 1000) e l'obiettivo (fino a 150.000, di solito due volte e mezzo le fiches iniziali) oppure nessun obiettivo. La partita finisce quando arrivi all'obiettivo, quando resti senza fiches o quando lasci il tavolo: vinci se hai più fiches di quante ne avevi all'inizio.",
      },
      {
        title: 'Valori',
        body: "Le carte dal 2 al 10 valgono il loro numero, J, Q e K valgono 10, l'asso vale 11 oppure 1 se con 11 si supera 21. Una mano con un asso contato 11 si dice \"soft\". Asso più una carta da 10 come prime due carte è un blackjack.",
      },
      {
        title: 'La mano',
        body: 'Punti (a multipli di 10, tra la puntata minima e massima del tavolo: da 10 a 500 con 1000 fiches e obiettivo 2500; con più fiches o un obiettivo più lontano i limiti salgono) e ricevi due carte scoperte; il banco ne ha una scoperta e una coperta. Puoi chiedere carta, stare, raddoppiare (una sola carta in più e puntata doppia), dividere una coppia o arrenderti. Poi il banco scopre la carta e pesca finché ha meno di 17.',
      },
      {
        title: 'Pagamenti',
        body: "Il blackjack paga 3 a 2, le altre vincite 1 a 1; a pari punteggio la puntata ti viene restituita. Se superi 21 perdi subito, anche se poi sballa il banco.",
      },
      {
        title: 'Banco',
        body: "Il banco sta su tutti i 17 (al livello Difficile chiede carta sul 17 soft). Se ha scoperto un asso o un 10 controlla subito la carta coperta: se ha blackjack la mano finisce e perdi solo la puntata iniziale.",
      },
      {
        title: 'Assicurazione',
        body: "Quando il banco mostra un asso puoi assicurarti con metà della puntata: se il banco ha blackjack l'assicurazione paga 2 a 1. Secondo la strategia di base non conviene.",
      },
      {
        title: 'Dividere e raddoppiare',
        body: "Due carte dello stesso valore (anche J e K) si possono dividere in due mani, fino a 4 mani, con una puntata uguale per ognuna. Gli assi divisi ricevono una sola carta e non si dividono ancora; 21 dopo una divisione non è blackjack. Si può raddoppiare su qualsiasi coppia di carte, anche dopo aver diviso.",
      },
      {
        title: 'Resa',
        body: 'Sulle prime due carte, prima di qualsiasi altra mossa e dopo il controllo del banco, puoi arrenderti: recuperi metà della puntata.',
      },
      {
        title: 'Sabot',
        body: 'Si gioca con 6 mazzi (8 al livello Difficile) mescolati insieme; quando ne resta un quarto il sabot viene rimescolato.',
      },
      {
        title: 'Online',
        body: "Un tavolo da 2 a 4 posti contro lo stesso banco: i posti liberi li occupa il computer, che gioca con la strategia di base. A ogni mano tutti puntano, poi si gioca un posto alla volta e infine pesca il banco; ognuno vince o perde contro il banco. Si parte con 1000 fiches: vince chi arriva per primo all'obiettivo scelto (2500, 5000 o 10000) oppure, dopo 30 mani o se restano tutti senza fiches, chi ne ha di più. Online non c'è l'assicurazione e il computer non dà consigli.",
      },
    ],
  },
};

export const CARD_GAME_IDS = Object.keys(CARD_GAMES) as CardGameId[];

export function isCardGameId(v: unknown): v is CardGameId {
  return typeof v === 'string' && v in CARD_GAMES;
}

/** Giocatori predefiniti per gioco (alcuni giochi si possono fare anche in 2 o in 4). */
function defaultPlayers(id: CardGameId): number {
  return ['scopone', 'tresette', 'tresette-perdere', 'texas', 'arcobaleno'].includes(id) ? 4 : 2;
}

/** Nomi dei posti a tavola (0 = tu). */
export function seatNames(id: CardGameId, players = defaultPlayers(id)): string[] {
  if (id === 'blackjack') return ['Tu', 'Banco'];
  if (players === 2) return ['Tu', 'Computer'];
  if (id === 'arcobaleno') {
    if (players === 3) return ['Tu', 'Destra', 'Sinistra'];
    if (players === 4) return ['Tu', 'Destra', 'Fronte', 'Sinistra'];
    // online si arriva a 8: lì i nomi veri arrivano dal server
    return ['Tu', 'Anna', 'Bruno', 'Carla', 'Dario', 'Elena', 'Franco', 'Giulia'].slice(0, players);
  }
  if (id === 'texas') return ['Tu', 'Anna', 'Bruno', 'Carla'];
  if (id === 'tresette-perdere') return ['Tu', 'Destra', 'Fronte', 'Sinistra'];
  return ['Tu', 'Avv. dx', 'Compagno', 'Avv. sx'];
}

/** Nomi delle squadre/giocatori nel punteggio. */
export function teamNames(id: CardGameId, players = defaultPlayers(id)): string[] {
  if (id === 'blackjack') return ['Fiches'];
  if (players === 2) return ['Tu', 'Computer'];
  if (id === 'tresette-perdere' || id === 'texas' || id === 'arcobaleno') return seatNames(id, players);
  return ['Noi', 'Loro'];
}

/** Descrizione della lunghezza di partita scelta (vedi `goalOptions`). */
export function goalCaption(game: CardGameId, goal?: number): string {
  if (game === 'briscola') return !goal || goal <= 1 ? 'partita secca' : `vince chi fa prima ${goal} smazzate su ${goal * 2 - 1}`;
  if (game === 'tresette') return `vince chi arriva a ${goal ?? 21}`;
  if (game === 'tresette-perdere') return `si perde a ${goal ?? 21}: vince chi ha meno punti`;
  if (game === 'texas') return `${fmtPokerChips(goal ?? START_CHIPS)} fiches a testa`;
  if (game === 'burraco') return `vince chi arriva prima a ${goal ?? 2005}`;
  if (game === 'arcobaleno') return `vince chi arriva prima a ${goal ?? 500} punti`;
  if (game === 'blackjack') return `si parte da 1000 fiches: vince chi arriva a ${goal ?? 2500} (o chi ne ha di più dopo 30 mani)`;
  return '';
}
