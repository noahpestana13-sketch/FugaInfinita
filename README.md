# Fuga Infinita

**Fuga Infinita** è un arcade di guida 3D in Three.js: sfreccia per una città al neon, sfuggi a inseguimenti sempre più intensi, accumula denaro e prepara l’auto per la prossima fuga. È un gioco giocabile, non una schermata dimostrativa: guida, traffico, polizia, salti, progressione, garage e salvataggi sono collegati.

## Avvio e comandi di progetto

```bash
pnpm install
pnpm dev       # server di sviluppo Vite
pnpm build     # recupero asset, typecheck, build e budget
pnpm test      # test Vitest di regole, salvataggi, input e tuning
pnpm preview   # anteprima locale della build
pnpm smoke     # smoke test E2E in Chromium; eseguire dopo pnpm build
```

Il progetto usa TypeScript, Three.js e Vite; la build statica è in `dist/`. Per eseguire lo smoke test serve Chromium/Chrome e WebGL software abilitato. I progressi di gioco restano nel browser dell’utente (`localStorage`, chiave `fugainfinita.save.v2`); non è richiesto un account o un servizio online.

## Come si gioca

- **WASD / frecce:** accelera, frena e sterza.
- **Spazio:** freno a mano e derapata.
- **Shift sinistro/destro oppure E:** nitro.
- **R:** rimetti l’auto sulla strada.
- **Esc oppure P:** pausa.
- **Gamepad:** stick sinistro per guidare, stick destro per guardare, A freno a mano, X/RB/grilletto destro nitro, Start pausa.
- **Touch:** joystick flottante sul lato sinistro; trascina sul destro per ruotare la visuale; pulsanti DRIFT e NITRO sul lato destro.

Sopravvivi per far salire il livello di ricercato fino a cinque stelle. A ogni livello crescono il numero e l’aggressività delle pattuglie e aumenta la ricompensa al secondo. Per seminare gli agenti puoi guadagnare distanza o entrare nelle zone nascoste segnalate dal radar. Un fermo della polizia conclude la fuga e accredita il denaro maturato. Le rampe, i salti lunghi, i giri in aria e i tappeti turbo aggiungono bonus.

Dal menu principale apri il **Garage**: acquista e seleziona auto, cambia colore e finitura della vernice, cerchi, spoiler e accessori. Le modifiche sono applicate al modello in anteprima e in gara; denaro, auto, modifiche, record e statistiche restano salvati localmente.

## Struttura

| Percorso | Responsabilità |
| --- | --- |
| `src/main.ts` | Avvio, caricamento, loop, collegamento input/UI/salvataggi |
| `src/engine/` | Loop a 60 Hz, input tastiera/gamepad/touch, audio, i18n, storage locale e renderer |
| `src/game/config.ts` | Auto, prezzi, città, progressione e tuning di base |
| `src/game/rules.ts` | Regole pure per stelle, economia, salti, evasione e arresto |
| `src/game/vehicle.ts` | Fisica arcade, collisioni, sterzo, derapate, nitro e salti |
| `src/game/world.ts` | Città, strade, edifici, traffico scenico, parchi e stunt park |
| `src/game/police.ts`, `traffic.ts` | Inseguimento della polizia e traffico cittadino |
| `src/game/carVisual.ts`, `garage.ts` | Modelli, livree, accessori e showroom |
| `src/ui/`, `src/styles/main.css` | Menu, garage, HUD, modali e controlli touch |
| `src/i18n/it.json` | Tutti i testi mostrati al giocatore, in italiano |
| `assets.lock.json` | Registro degli asset gestiti dal progetto |
| `assets/share/`, `game-sharing.json` | Copertina OG, icona e metadati di condivisione |

## Asset e crediti

Le quattro auto giocabili usano modelli GLB generati per questo progetto. Gli effetti audio e la colonna sonora sono asset dedicati; Three.js e i font ManusCC0 sono distribuiti secondo le rispettive licenze. Consulta `public/fonts/ManusCC0-LICENSE.txt` per i font.

La generazione separata di modelli 3D per auto della polizia e traffico non è riuscita per crediti insufficienti: servivano altri 124 crediti rispetto ai 120 disponibili. Il gioco riutilizza quindi i modelli di auto generati con livrea e lampeggianti personalizzati per le volanti e varianti cromatiche per il traffico; la logica di inseguimento e i veicoli sono presenti e giocabili.

La copertina OG è artwork promozionale generato con riferimenti alle schermate effettive del gioco; l’icona è una favicon PNG dedicata a Fuga Infinita. I file registrati nel manifest vengono ripristinati dal comando di build tramite gli script gestiti del progetto.
