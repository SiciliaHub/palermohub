import * as maplibregl from 'maplibre-gl';
import { DATA_CATASTO, state } from './state.js';
import { adattaPannello, closePanel, esc, iconSvg } from './ui.js';
import { loadLib } from './pdf.js';
import { syncUrl } from './urlstate.js';
import { territorioDelPunto } from './territorio.js';
import { shapeSection, zoneVincoliSection, omiRows, OMI_NOTE } from './grafici.js';

export function buildDl(rows) {
    const items = rows
        .filter(r => r.val != null && r.val !== 'N/A' && r.val !== '' && r.val !== 'NULL')
        .map(r => `<div><dt>${esc(r.lbl)}</dt><dd>${esc(r.val)}</dd></div>`)
        .join('');
    return `<dl class="sc-dl">${items}</dl>`;
}

// sezione della scheda: titolo + elenco etichetta/valore
export function buildInfoCard(title, rows, icon = '') {
    const i = icon ? iconSvg(icon) : '';
    return `<section class="sc-sec"><h3>${i}${esc(title)}</h3>${buildDl(rows)}</section>`;
}

// area in m² di (Multi)Polygon GeoJSON, formula sferica come turf.area; anelli interni sottratti
// ponytail: geometria da queryRenderedFeatures, tagliata ai bordi tessera; per particelle a cavallo puo' essere parziale (come nel PDF)
const ringArea = r => {
    let s = 0;
    for (let i = 0; i < r.length - 1; i++) {
        const [x1, y1] = r[i], [x2, y2] = r[i + 1], d = Math.PI / 180;
        s += (x2 - x1) * d * (2 + Math.sin(y1 * d) + Math.sin(y2 * d));
    }
    return Math.abs(s * 6378137 * 6378137 / 2);
};
export function geomArea(g) {
    const polys = g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates];
    return polys.reduce((t, [outer, ...holes]) => t + ringArea(outer) - holes.reduce((h, r) => h + ringArea(r), 0), 0);
}

// sup_mq precalcolato nei tile (geometria intera); altrimenti stima dalla geometria: unico valore usato in tutta la scheda
const superficieMq = (p, geom) => Number(p.sup_mq) > 0 ? Number(p.sup_mq) : geomArea(geom);

// vero se la geometria letta dai tile e' solo una parte della particella (sup_mq riguarda quella intera)
const parziale = (p, geom) => Number(p.sup_mq) > 0 && geomArea(geom) < Number(p.sup_mq) * 0.98;

export function setCurrentParticella(foglio, particella, geometry) {
    const coords = geometry.type === 'MultiPolygon' ? geometry.coordinates[0][0] : geometry.coordinates[0];
    const bounds = coords.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(coords[0], coords[0]));
    state.currentParticella = { foglio, particella, bounds: coords, center: bounds.getCenter() };
    const pdfCmd = document.getElementById('pdf-cmd');
    if (pdfCmd) pdfCmd.style.display = 'flex';
    syncUrl();
}

export function openScheda({ particella, html }) {
    const el = document.getElementById('scheda');
    const title = document.getElementById('scheda-title');
    const actions = document.getElementById('scheda-actions');
    if (!el) return;
    if (particella) {
        if (particella.geometry) setCurrentParticella(particella.foglio, particella.particella, particella.geometry);
        title.textContent = `F. ${particella.foglio} · P. ${particella.particella}`;
        title.className = 'mono';
        actions.innerHTML =
            `<button type="button" class="btn" data-action="generatePDF">${iconSvg('file-pdf')} Scheda PDF</button>` +
            `<a class="sister-btn" href="https://sister3.agenziaentrate.gov.it/" target="_blank" rel="noopener noreferrer" title="Accedi a SISTER con SPID e inserisci Foglio ${esc(particella.foglio)}, Particella ${esc(particella.particella)}">SISTER <span class="sister-coords">Fg.${esc(particella.foglio)} · P.${esc(particella.particella)}</span></a>` +
            `<a class="twin-link" href="https://palermodigitaltwin.link/fFAm3UL" target="_blank" rel="noopener noreferrer" title="Visita gli strati del Palermo Digital Twin su particelle catastali e Variante Generale al PRG">${iconSvg('up-right-from-square')} Palermo Digital Twin</a>`;
        el.dataset.h = 'media';
    } else {
        el.dataset.h = 'media';
        title.textContent = 'Informazioni sul punto';
        title.className = '';
        actions.innerHTML = '';
    }
    document.getElementById('scheda-body').innerHTML = html;
    adattaPannello(true);
    el.hidden = false;
    el.scrollTop = 0;
    document.getElementById('scheda-body').scrollTop = 0;
    if (state.isMobile) closePanel();
    title.focus();
}

export function closeScheda() {
    const el = document.getElementById('scheda');
    if (!el || el.hidden) return;
    el.hidden = true;
    turno++;
    adattaPannello(false);
    if (state.map.getLayer("highlighted-polygon")) state.map.setFilter("highlighted-polygon", ["==", "id", ""]);
    const canvas = document.querySelector('.maplibregl-canvas');
    if (canvas) canvas.focus({ preventScroll: true });
}

export function buildOMIPopup(omiFeatures) {
    if (!omiFeatures || omiFeatures.length === 0) return '';
    const p0 = omiFeatures[0].properties;
    const clean = v => String(v ?? '').replace(/^'|'$/g, '').trim();

    // numeri anche se salvati come stringa con virgola decimale (es. "1,4")
    const parseOMI = v => {
        if (v == null) return null;
        const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : Number(v);
        return isNaN(n) ? null : n;
    };
    const fmt = n => n.toLocaleString('it-IT');
    const supMap = { 'L': 'sup. lorda', 'N': 'sup. netta' };

    const zona = p0.Zona_OMI || p0.Zona || '—';
    const fascia = p0.Fascia || p0.Fasce || '—';
    const fasciaDescr = clean(p0.Fascia_Descr);
    const semestre = p0.Anno_Semestre ? `OMI ${String(p0.Anno_Semestre).replace(' / ', ' S')}` : 'semestre non indicato';
    const tipoPrev = clean(p0.Descr_tip_prev);
    const codTipPrev = p0.Cod_tip_prev || '';

    const barre = omiRows(omiFeatures);
    const tipiHTML = omiFeatures.map((f, i) => {
        const p = f.properties;
        const cMin = parseOMI(p.Compr_min), cMax = parseOMI(p.Compr_max);
        const lMin = parseOMI(p.Loc_min), lMax = parseOMI(p.Loc_max);
        const sup = k => supMap[p[k]] ? ` (${supMap[p[k]]})` : '';
        const comp = (cMin != null && cMax != null) ? `${fmt(cMin)} – ${fmt(cMax)} €/m²${sup('Sup_NL_compr')}` : '—';
        const loc = (lMin != null && lMax != null) ? `${fmt(lMin)} – ${fmt(lMax)} €/m²/mese${sup('Sup_NL_loc')}` : '—';
        const preview = (cMin != null && cMax != null) ? `${fmt(cMin)}–${fmt(cMax)} €/m²` : '';
        return `<details class="sc-det sc-adv">
            <summary><span>${esc(clean(p.Descr_Tipologia) || '—')}${p.Stato ? ` <em>${esc(p.Stato)}</em>` : ''}</span>${preview ? `<span class="sc-prev">${esc(preview)}</span>` : ''}</summary>
            <dl class="sc-dl"><div><dt>Compravendita</dt><dd>${esc(comp)}</dd></div><div><dt>Locazione</dt><dd>${esc(loc)}</dd></div></dl>
            ${barre[i]}
        </details>`;
    }).join('');

    const prevalente = `${codTipPrev ? `[${esc(codTipPrev)}] ` : ''}${esc(tipoPrev || '—')}`;
    return `<section class="sc-sec">
        <h3>${iconSvg('euro-sign')}Quotazioni OMI <span class="sc-badge">Zona ${esc(zona)}</span></h3>
        ${buildDl([
            { lbl: 'Fascia', val: fasciaDescr ? `${fascia} – ${fasciaDescr}` : fascia },
            { lbl: 'Descrizione', val: clean(p0.Zona_Descr) },
            { lbl: 'Microzona', val: p0.Microzona }
        ])}
        <p class="sc-prevalente">Tipo prevalente: <b>${prevalente}</b></p>
        ${tipiHTML}
        <p class="sc-src">${OMI_NOTE}</p>
        <p class="sc-src">Fonte: Agenzia delle Entrate — ${esc(semestre)}. Zona OMI del punto toccato sulla mappa: una particella a cavallo di due zone può avere quotazioni diverse nelle due parti.</p>
    </section>`;
}

// layer di servizio (layers.js) -> nome con cui la scheda li tratta
const SERVIZIO = { 'svc-particelle': 'Particelle catastali', 'svc-omi': 'Zone OMI', 'svc-civici': 'Numeri Civici' };
let turno = 0; // un nuovo clic annulla quello ancora in corso

const leggi = point => state.map.queryRenderedFeatures(point, {
    layers: ["cs", "Info Vin. areali", "Info Vin. lineari", "Info Netto storico", "Info ZTO", ...Object.keys(SERVIZIO)]
}).map(f => ({ properties: f.properties, geometry: f.geometry, layer: { id: SERVIZIO[f.layer.id] || f.layer.id } }));

const stessa = (p, v) => v && String(p.Foglio) === String(v.foglio) && String(p.Paricella) === String(v.particella);
const scegli = (features, vuole) => {
    const tutte = features.filter(f => f.layer.id === "Particelle catastali");
    return tutte.find(f => stessa(f.properties, vuole)) || tutte[0];
};

// spazio di mappa lasciato libero da scheda (a destra, o sotto su telefono); il pannello e' gia' nel padding della mappa
const ingombro = () => state.isMobile
    ? { top: 20, bottom: Math.round(innerHeight * 0.55) + 66, left: 20, right: 20 }
    : { top: 30, bottom: 30, left: 20, right: Math.min(460, innerWidth - 24) + 44 };

// se la particella e' coperta, o lo zoom e' cosi' alto da leggere solo parte dell'intorno, sposta la mappa
function inquadra(geom) {
    const map = state.map;
    const ring = (geom.type === 'MultiPolygon' ? geom.coordinates[0] : geom.coordinates)[0];
    const b = ring.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(ring[0], ring[0]));
    const pad = ingombro(), sx = state.isMobile ? 0 : map.getPadding().left;
    const libera = [b.getSouthWest(), b.getNorthEast()].every(ll => {
        const q = map.project(ll);
        return q.x >= sx && q.x <= innerWidth - pad.right && q.y >= 0 && q.y <= innerHeight - pad.bottom;
    });
    if (libera && map.getZoom() <= 17.5) return false;
    const dy = 100 / 111100, dx = dy / Math.cos(b.getSouth() * Math.PI / 180); // 100 m intorno
    map.fitBounds([[b.getWest() - dx, b.getSouth() - dy], [b.getEast() + dx, b.getNorth() + dy]],
        { padding: pad, maxZoom: Math.min(map.getZoom(), 17.5), duration: 400 });
    return true;
}

const fermo = () => new Promise(ok => {
    const fine = () => { clearTimeout(t); state.map.off('idle', fine); ok(); };
    const t = setTimeout(fine, 8000);
    state.map.on('idle', fine);
});

// le tessere spezzano la particella: riunisce i pezzi caricati
async function geometriaIntera(f) {
    const pezzi = state.map.querySourceFeatures('catasto', { sourceLayer: 'particelle',
        filter: ['all', ['==', 'Foglio', f.properties.Foglio], ['==', 'Paricella', f.properties.Paricella]] });
    if (!pezzi.length) return f.geometry;
    try {
        const turf = await loadLib('turf');
        const feat = g => ({ type: 'Feature', properties: {}, geometry: g });
        return pezzi.reduce((u, x) => turf.union(u, feat(x.geometry)) || u, feat(f.geometry)).geometry;
    } catch { return f.geometry; }
}

const riga = (lbl, val, id = '') => `<div><dt>${lbl}</dt><dd${id ? ` id="${id}"` : ''}>${val}</dd></div>`;
const gruppo = (titolo, icona, corpo, aperto) => corpo
    ? `<details class="sc-grp"${aperto ? ' open' : ''}><summary>${iconSvg(icona)}<span>${titolo}</span></summary>${corpo}</details>` : '';
const attesa = chi => `<p class="sc-src sc-attesa" data-async="${chi}">Calcolo in corso…</p>`;

// "B14 · 1.200–1.800 €/m²" dal tipo prevalente
function omiBreve(feats) {
    const p0 = feats[0].properties;
    const f = feats.find(x => x.properties.Cod_tip === p0.Cod_tip_prev) || feats.find(x => x.properties.Descr_Tipologia === p0.Descr_tip_prev) || feats[0];
    const n = v => Number(String(v ?? '').replace(',', '.'));
    const min = n(f.properties.Compr_min), max = n(f.properties.Compr_max);
    const tipo = String(f.properties.Descr_Tipologia || '').replace(/^'|'$/g, '');
    return esc(p0.Zona_OMI || '—') + (min && max ? ` · ${min.toLocaleString('it-IT')}–${max.toLocaleString('it-IT')} €/m² <small>${esc(tipo)}</small>` : '');
}

export async function onMapClick(e) {
    const mio = ++turno;
    const map = state.map;
    const lngLat = e.lngLat;
    let features = leggi(e.point);
    let pf = scegli(features, e.vuole);
    map.setFilter("highlighted-polygon", pf
        ? ["all", ["==", "Foglio", pf.properties.Foglio], ["==", "Paricella", pf.properties.Paricella]]
        : ["==", "id", ""]);
    if (features.length === 0) { closeScheda(); return; }

    adattaPannello(true); // sotto i 1200px il pannello sinistro fa posto alla scheda
    const vuole = pf && { foglio: pf.properties.Foglio, particella: pf.properties.Paricella };
    if (pf && !e.fermo && inquadra(await geometriaIntera(pf))) {
        await fermo();
        if (mio !== turno) return;
        features = leggi(map.project(lngLat));
        pf = scegli(features, vuole) || pf;
    }
    const geom = pf && await geometriaIntera(pf);
    if (mio !== turno) return;
    const point = map.project(lngLat);

    // il cerchio di servizio dei civici prende anche i vicini: resta solo quello piu' vicino al clic
    const lontano = f => { const p = map.project(f.geometry.coordinates); return Math.hypot(p.x - point.x, p.y - point.y); };
    const civico = features.filter(f => f.layer.id === "Numeri Civici").sort((a, b) => lontano(a) - lontano(b))[0];

    // una stessa geometria spezzata tra tessere compare piu' volte: tieni una sola feature per layer+dati
    const seen = new Set();
    const unique = features.filter(f => {
        if (f.layer.id === "Numeri Civici" && f !== civico) return false;
        const k = f.layer.id + JSON.stringify(f.properties);
        return seen.has(k) ? false : seen.add(k);
    });

    // OMI raggruppate per zona (una riga per tipologia)
    const omiByZona = {};
    const piano = [], intorno = [];
    let zonaBreve = [], nVincoli = 0;
    unique.forEach(f => {
        const p = f.properties;
        switch (f.layer.id) {
            case "Zone OMI":
                (omiByZona[p.Zona_OMI || 'unknown'] = omiByZona[p.Zona_OMI || 'unknown'] || []).push(f);
                break;
            case "cs":
                zonaBreve.push('PPE ' + (p.Circoscriz || ''));
                piano.push(buildInfoCard('Piano urbanistico', [{ lbl: 'Strumento', val: 'PPE' }, { lbl: 'Circoscrizione', val: p.Circoscriz }], 'city'));
                break;
            case "Info Vin. areali":
                nVincoli++;
                piano.push(buildInfoCard('Vincolo areale', [{ lbl: 'Tipo', val: p.tipo }, { lbl: 'Descrizione', val: p.descrizone }], 'shield'));
                break;
            case "Info Vin. lineari":
                nVincoli++;
                piano.push(buildInfoCard('Vincolo lineare', [{ lbl: 'Tipo', val: p.TIPO }, { lbl: 'Descrizione', val: p.DESCRIZION }], 'draw-polygon'));
                break;
            case "Info Netto storico":
                piano.push(buildInfoCard('Netto storico', [{ lbl: 'ZTO', val: p.ZTO }, { lbl: 'Descrizione', val: p.DESCRIZION }], 'scroll'));
                break;
            case "Info ZTO":
                if (p.ZTO) zonaBreve.unshift('ZTO ' + p.ZTO);
                piano.push(buildInfoCard('Zonizzazione', [{ lbl: 'ZTO', val: p.ZTO }, { lbl: 'Descrizione', val: p.DESCRIZION }], 'map'));
                break;
            case "Numeri Civici": {
                const esp = p.Esponente;
                const num = (esp && esp !== 'NULL' && esp !== '') ? `${p.Civico}/${esp}` : p.Civico;
                intorno.push(buildInfoCard('Numero civico', [
                    { lbl: 'Civico', val: num }, { lbl: 'Odonimo', val: p.Odonimo },
                    { lbl: 'Circoscrizione', val: p.Circoscrizione }, { lbl: 'Quartiere', val: p.Quartiere }, { lbl: 'UPL', val: p.UPL }
                ], 'location-dot'));
                break;
            }
        }
    });
    const zoneOmi = Object.values(omiByZona);
    const t = territorioDelPunto(point);
    if (t) intorno.push(buildInfoCard('Territorio', [{ lbl: 'Circoscrizione', val: t.circ }, { lbl: 'Quartiere', val: t.quart }, { lbl: 'UPL', val: t.upl }], 'city'));

    const mq = pf && superficieMq(pf.properties, geom);
    const sintesi = `<dl class="sc-dl sc-sintesi">` +
        (pf ? riga('Superficie', `${Number(pf.properties.sup_mq) > 0 ? '' : '≈ '}${Math.round(mq).toLocaleString('it-IT')} m²`) : '') +
        riga('Piano', esc(zonaBreve.join(' · ')) || '—', 'sc-s-zona') +
        riga('Vincoli', pf ? 'calcolo…' : (nVincoli ? `${nVincoli} nel punto` : 'nessuno nel punto'), 'sc-s-vinc') +
        riga('OMI', zoneOmi.length ? zoneOmi.map(omiBreve).join('<br>') : '—') + `</dl>`;

    const particellaHtml = pf
        ? `<p class="sc-src">Fonte: S.I.T.R. Sicilia, aggiornamento ${esc(DATA_CATASTO)}. Superficie geodetica calcolata sul disegno della mappa: non coincide con la superficie della visura.</p>` + shapeSection(geom)
        : '';

    openScheda({
        particella: pf ? { foglio: pf.properties.Foglio, particella: pf.properties.Paricella, geometry: geom } : null,
        html: sintesi +
            gruppo('Piano e vincoli', 'shield', piano.join('') + (pf ? attesa('piano') : ''), false) +
            gruppo('Quotazioni OMI', 'euro-sign', zoneOmi.map(buildOMIPopup).join(''), false) +
            gruppo('Forma e dimensione', 'draw-polygon', particellaHtml && particellaHtml + attesa('dim'), false) +
            gruppo('Intorno e territorio', 'location-dot', (pf ? attesa('intorno') : '') + intorno.join(''), false)
    });
    if (state.isMobile && navigator.vibrate) navigator.vibrate(30);

    if (pf) {
        const body = document.getElementById('scheda-body');
        const posto = Object.fromEntries([...body.querySelectorAll('[data-async]')].map(el => [el.dataset.async, el]));
        const metti = (el, html) => { if (el?.isConnected) el.outerHTML = html; };
        const scrivi = (id, txt) => { const el = body.querySelector('#' + id); if (el && mio === turno) el.textContent = txt; };
        zoneVincoliSection(geom, pf.properties.Foglio + '/' + pf.properties.Paricella, mq, Object.keys(omiByZona))
            .then(r => {
                metti(posto.piano, r.piano); metti(posto.dim, r.dim); metti(posto.intorno, r.intorno);
                if (r.zona) scrivi('sc-s-zona', r.zona);
                scrivi('sc-s-vinc', r.vincoli);
            })
            .catch(() => {
                Object.values(posto).forEach(el => metti(el, '<p class="sc-src">Calcolo non riuscito.</p>'));
                scrivi('sc-s-vinc', 'non calcolato');
            });
    }
}
