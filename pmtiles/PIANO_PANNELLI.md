# Piano: pannelli sinistro e destro di `catasto-app.html`

Data: 28 dicembre 2026. Stato: **Fase 1 fatta** (branch `pannelli-fase1`, non pubblicata); Fasi 2 e 3 da fare. La tabella dei problemi descrive lo stato prima della Fase 1.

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
- Sotto zoom 14 i civici entro 100 m mostrano "avvicinati (zoom 14)" invece di 0.
- PDF: la particella è disegnata anche con il livello spento (`js/pdf.js`).
- `Zone_OMI_2025_II` è il nome del source-layer usato anche dalla mappa: il PDF trova le zone OMI. Nessun errore.

Verificato in Chrome headless: F.131 P.1118 dà la stessa scheda con livelli predefiniti, tutti spenti e tutti accesi (144 civici, OMI B14, PPE). Peso aggiuntivo a zoom 17: circa 120 KB di tessere civici e OMI. Non provati: mobile, tema scuro.

Rimasto: a zoom basso, con più particelle sotto il punto, la scheda ripete la sezione "Particella catastale" (codice non toccato).

---

## Fase 2: layout

### 2.1 Pannello destro (scheda)

```
┌ F.131 · P.1118                    ✕ ┐
│ 1596 m²  · PPE Centro Storico       │  sintesi sempre visibile
│ ● Nessun vincolo                    │
│ OMI Bxx  min–max €/m²               │
├─────────────────────────────────────┤
│ ▸ Piano e vincoli                   │  richiudibili
│ ▸ Quotazioni OMI                    │
│ ▸ Forma e dimensione                │
│ ▸ Intorno · Territorio              │
├─────────────────────────────────────┤
│ [ PDF ]  [ SISTER Fg.131 P.1118 ]   │  una riga
│ Palermo Digital Twin ↗              │  link
└─────────────────────────────────────┘
```

- `<details>` nativi al posto dell'interruttore "Essenziale"; aggiornare la guida.
- Un solo valore di superficie (oggi 1596 e 1598 m²).
- Foglio e particella non ripetuti nel corpo.
- Mobile: tre altezze (sintesi, metà, piena), con un pulsante, senza gesture da scrivere a mano.

### 2.2 Mappa e scheda (problemi 4 e 5)

- `applyMapPadding`: aggiungere `right` quando la scheda è aperta.
- Sotto 1200px: all'apertura della scheda si chiude il pannello sinistro, che torna alla chiusura.

Accettazione: a 1280px e 1024px la particella cliccata resta visibile.

### 2.3 Minimappa (problema 6)

Spostare `#satellite-overlay` fuori da `#layer-panel` e tenerlo flottante anche su desktop. Elimina `dockSatellite` (`js/ui.js:131-138`) e il calcolo `100dvh - 745px` nel CSS.

Accettazione: si apre con qualunque tab e a pannello chiuso.

## Fase 3: rifinitura

### 3.1 Pannello sinistro

```
┌ Catasto e PRG di Palermo            ┐  testata compatta
│ [Livelli]  [Cerca]  [Info]          │
├─────────────────────────────────────┤
│ Base: (Mappa)(Aerea)(CTC)           │  in cima, una riga
│ Urbanistica                         │
│ Catasto e valori                    │
├─────────────────────────────────────┤
│ OpenDataSicilia · dati Set 2026     │
└─────────────────────────────────────┘
```

- Unire Tecnica a Info (crediti e ringraziamenti sono doppi). *Da confermare.*
- Guida lunga e immagini in una pagina a parte. *Da confermare.*
- Togliere i badge "Nuovo".
- Larghezza 340–360px (`--panel-w`; correggere anche `translateX(-410px)`).

### 3.2 Accessibilità e resa

- Frecce e roving `tabindex` sui tab principali.
- Interruttore acceso con contrasto almeno 3:1 (bordo scuro o arancio più scuro).
- Pulsanti a 44px (miglioramento touch: 36px è già conforme ad AA).
- Vetro più opaco; misurare contrasto sopra la mappa e costo del blur.

### 3.3 Verifica finale

Tastiera, zoom 200%, larghezza 320px, tema scuro, Lighthouse.

---

## Decisioni aperte

| Domanda | Proposta |
|---|---|
| Da dove partire? | Fase 1, da sola e committata a parte |
| Unire Info e Tecnica? | Sì |
| Guida in pagina a parte? | Sì |
| Sostituire "Essenziale" con sezioni richiudibili? | Sì |
