# Piano: pannelli sinistro e destro di `catasto-app.html`

Data: 28 dicembre 2026. Stato: **Fasi 1, 2 e 3 fatte** (branch `pannelli-fase2`; non unito al ramo principale). La tabella dei problemi descrive lo stato iniziale.

Base: critica in un solo contesto (senza sub-agent) e prove in Chrome headless a 1440×800, 1280×700, 1024×700 e 390×780, tema chiaro. Non provati: tema scuro, screen reader, prestazioni.

Voto euristiche di Nielsen: **25/40** (giudizio del revisore).

## Vincoli da rispettare

- Pannelli in toni caldi, icone colorate come il vecchio menù.
- Pulsante SISTER blu con Fg/P.
- La pagina gira anche in iframe (`prg_part_catastali.html`): contano le larghezze ridotte.
- `css/catasto.css` resta con fine riga LF.
- Nessuna nuova dipendenza.

## Problemi

| # | Gravità | Problema | Prova |
|---|---|---|---|
| 1 | P0 | "Civici entro 100 m" dipende dal livello acceso | F.131 P.1118: 0 con livello spento, 144 acceso |
| 2 | P1 | Quotazioni OMI assenti nella scheda predefinita, la guida le promette | Livello spento all'avvio, `onMapClick` usa `queryRenderedFeatures` (`js/card.js:156`) |
| 3 | P1 | "Non zonizzata 100%" insieme a "Strumento: PPE" | Il calcolo legge solo `zto` (`js/grafici.js:86-89`) |
| 4 | P1 | La scheda copre la particella cliccata a destra | `applyMapPadding` imposta solo `left` (`js/ui.js:211-214`) |
| 5 | P1 | A 1024px restano circa 80px di mappa utile | pannello 410 + barra + scheda 460 |
| 6 | P1 | Minimappa invisibile se il tab attivo non è Livelli | overlay 0×0 dentro `#layer-panel` nascosto |
| 7 | P2 | Mobile: azioni alte quanto il contenuto visibile | 177px di azioni, 178px di testo su 1186 |
| 8 | P2 | Desktop 800px: mappe di base sotto la piega | testata 158px |
| 9 | P2 | Tab principali senza frecce | nessun gestore in `js/ui.js` |
| 10 | P2 | Interruttore acceso poco contrastato | `#FF9900` su bianco circa 2,1:1, richiesto 3:1 |

Non riprodotto: con i livelli PRG spenti da URL (`?l=basemap,particelle`), F.147 P.A mostra ancora zone e vincoli corretti.

---

## Fase 1: dati corretti (fatta)

- Layer di servizio trasparenti `svc-particelle`, `svc-omi`, `svc-civici` (`js/layers.js`): la scheda interroga quelli (`js/card.js`), quindi non dipende dai livelli accesi.
- Zonizzazione spenta: la sezione ZTO non sparisce più (`Info ZTO` resta sempre attivo).
- Aree senza ZTO dentro il perimetro `cs`: "Disciplinata dal PPE" (`js/grafici.js`).
- Civici entro 100 m contati su `civici_index.json` (completo), non sulle tessere, che sono sfoltite: prima cambiavano con lo zoom (10, 23, 57, 144, 208). Il file (circa 1,3 MB compressi) si scarica al primo clic su una particella.
- Al clic compare solo il civico più vicino; la sezione "Particella catastale" non si ripete.
- Il calcolo di zone, vincoli e intorno aspetta le tessere (massimo 8 s), altrimenti scrive "Non calcolato".
- PDF: la particella è disegnata anche con il livello spento (`js/pdf.js`).
- `Zone_OMI_2025_II` è il nome del source-layer usato anche dalla mappa: il PDF trova le zone OMI. Nessun errore.

Verificato in Chrome headless, tema chiaro, F.131 P.1118:

- stessa scheda con livelli predefiniti, tutti spenti e tutti accesi (OMI B14, PPE);
- 359 civici da zoom 14 a 17 (354 a zoom 19);
- scheda funzionante dopo due cambi di tema e a 390×780;
- PDF generato con i livelli spenti.

Peso aggiuntivo a zoom 17: circa 120 KB di tessere civici e OMI, più l'indice civici.

Non provati: screen reader, telefono reale, clic con più civici sovrapposti.

---

## Fase 2: layout (fatta)

- Scheda: sintesi in cima (superficie, piano, vincoli, OMI), quattro sezioni richiudibili, PDF e SISTER su una riga. Tolto l'interruttore "Essenziale"; guida aggiornata nel testo.
- La ricerca foglio/particella apre la stessa scheda del clic.
- La mappa si sposta se la particella è coperta o lo zoom supera 17,5; le tessere spezzate vengono riunite. A zoom 19: 1596 m² e 209 particelle entro 100 m, come a zoom 17.
- Tra 900 e 1199px il pannello sinistro si chiude mentre la scheda è aperta.
- Minimappa fuori dal pannello, in basso a sinistra.
- Telefono: pulsante per tre altezze.
- La ricerca per via carica l'indice civici.
- Scelta diversa dal piano: nessun padding destro permanente, la mappa si muove solo quando serve.

Verificato in Chrome headless, tema chiaro: 1440, 1024 e 390px, ricerca, punto senza particella, PDF.

Da fare:
- controllare su un dispositivo reale il tempo del PDF (6-30 s in headless con rendering software, non confrontabili);
- non provati: tema scuro della nuova scheda, screen reader, telefono reale.

---

## Fase 3: rifinitura (fatta)

- Testata compatta; data del catasto nel piè di pannello. Pannello a 360px (`--panel-full`), nascosto anche alla tastiera.
- Mappe di base in cima, su una riga (Mappa, Aerea, CTC). Tolti i badge "Nuovo".
- Tecnica unita a Info. Guida lunga, note su PMTiles, PDF e novità in `guida.html` (galleria in `js/guida.js`).
- La guida si apre dentro l'app, in una finestra con `guida.html` in iframe (Esc chiude prima la galleria, poi la guida). Immagini rifatte.
- Foto aerea e minimappa: `maxzoom: 17`. Il SITR risponde con una scacchiera sotto circa 1 m per pixel (difetto precedente alla fase 3; limite del server forse recente: se torna la foto a risoluzione piena, togliere la riga in `js/layers.js` e `js/ui.js`).
- Frecce, Inizio e Fine sui tab e sulle mappe di base.
- Interruttore `#C26A00`; pulsanti a 44px; vetro di pannello e scheda all'82% (`--panel-vetro`).
- Schermi bassi (zoom 200%): la scheda usa tutta l'altezza.

Verificato in Chrome headless: 1440×800, 1280×700, 1024×700, 720×400 (equivale a zoom 200% su 1440×800), 390×780, 320×640; tema chiaro e scuro; tastiera sui tab e sulle basi; app in `prg_part_catastali.html`; nessun errore JavaScript.

- Scheda aperta da ricerca e da clic a 1440, 1280, 1024 (chiaro) e 1440 (scuro): non si sovrappone alla barra strumenti; a 1024 il pannello si chiude e poi si riapre.
- Foto aerea a zoom 19 vista sulla mappa principale: il pannello resta leggibile.
- Contrasto calcolato nel caso peggiore (nero o bianco sotto il vetro): testo secondario 4,5:1 (chiaro) e 4,6:1 (scuro); interruttore acceso 3,9 e 4,0, spento 4,1 e 3,6.
- Lighthouse, app: accessibilità 100, best practices 96 (404 delle tessere raster PPE senza dati, su `palermohub.github.io/PRG2004/ppe/`).

Da fare:
- non provati: screen reader, telefono reale, costo del blur (in headless il rendering è software), tempo del PDF su un dispositivo reale.

---

## Decisioni prese

| Domanda | Proposta |
|---|---|
| Da dove partire? | Fase 1, da sola e committata a parte |
| Unire Info e Tecnica? | Sì |
| Guida in pagina a parte? | Sì |
| Sostituire "Essenziale" con sezioni richiudibili? | Sì |
