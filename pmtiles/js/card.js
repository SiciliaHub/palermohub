import * as maplibregl from 'maplibre-gl';
import { DATA_CATASTO, state } from './state.js';
import { closePanel, esc, iconSvg } from './ui.js';
import { syncUrl } from './urlstate.js';
import { territorioDelPunto } from './territorio.js';
import { shapeSection, zoneVincoliSection, omiRows, OMI_NOTE, PLACEHOLDER } from './grafici.js';

// interruttore "Essenziale": nasconde le sezioni .sc-adv; scelta ricordata
const semplice = document.getElementById('scheda-semplice');
if (semplice) {
    try { semplice.checked = localStorage.getItem('schedaSemplice') === '1'; } catch { /* storage non disponibile */ }
    const applica = () => {
        document.getElementById('scheda')?.classList.toggle('semplice', semplice.checked);
        try { localStorage.setItem('schedaSemplice', semplice.checked ? '1' : '0'); } catch { /* ignora */ }
    };
    semplice.addEventListener('change', applica);
    applica();
}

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

// sup_mq precalcolato nei tile (geometria intera); altrimenti stima dalla geometria tagliata
function superficie(p, geom) {
    const pre = Number(p.sup_mq);
    return pre > 0 ? Math.round(pre).toLocaleString('it-IT') + ' m² (calcolata)'
                   : '≈ ' + Math.round(geomArea(geom)).toLocaleString('it-IT') + ' m² (stima)';
}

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
            `<button type="button" class="btn" data-action="generatePDF">${iconSvg('file-pdf')} Scarica scheda PDF</button>` +
            `<a class="sister-btn" href="https://sister3.agenziaentrate.gov.it/" target="_blank" rel="noopener noreferrer" title="Accedi a SISTER con SPID e inserisci Foglio ${esc(particella.foglio)}, Particella ${esc(particella.particella)}">${iconSvg('up-right-from-square')} Visura su SISTER <span class="sister-coords">Fg.${esc(particella.foglio)} · P.${esc(particella.particella)}</span></a>` +
            `<a class="sister-btn twin-btn" href="https://palermodigitaltwin.link/fFAm3UL" target="_blank" rel="noopener noreferrer" title="Visita gli strati del Palermo Digital Twin su particelle catastali e Variante Generale al PRG">${iconSvg('up-right-from-square')} Palermo Digital Twin</a>`;
    } else {
        title.textContent = 'Informazioni sul punto';
        title.className = '';
        actions.innerHTML = '';
    }
    document.getElementById('scheda-body').innerHTML = html;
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

export function onMapClick(e) {
    const features = state.map.queryRenderedFeatures(e.point, {
        layers: ["cs", "Info Vin. areali", "Info Vin. lineari", "Info Netto storico", "Info ZTO", ...Object.keys(SERVIZIO)]
    }).map(f => ({ properties: f.properties, geometry: f.geometry, layer: { id: SERVIZIO[f.layer.id] || f.layer.id } }));
    const pf = features.find(f => f.layer.id === "Particelle catastali");
    state.map.setFilter("highlighted-polygon", pf
        ? ["all", ["==", "Foglio", pf.properties.Foglio], ["==", "Paricella", pf.properties.Paricella]]
        : ["==", "id", ""]);
    if (features.length === 0) { closeScheda(); return; }

    // il cerchio di servizio dei civici prende anche i vicini: resta solo quello piu' vicino al clic
    const lontano = f => { const p = state.map.project(f.geometry.coordinates); return Math.hypot(p.x - e.point.x, p.y - e.point.y); };
    const civico = features.filter(f => f.layer.id === "Numeri Civici").sort((a, b) => lontano(a) - lontano(b))[0];

    // una stessa geometria spezzata tra tessere compare piu' volte: tieni una sola feature per layer+dati
    const seen = new Set();
    const unique = features.filter(f => {
        if (f.layer.id === "Numeri Civici" && f !== civico) return false;
        const k = f.layer.id + JSON.stringify(f.properties);
        return seen.has(k) ? false : seen.add(k);
    });

    // OMI raggruppate per zona (una riga per tipologia); particella sempre per prima
    const omiByZona = {};
    const others = [];
    unique.forEach(f => {
        if (f.layer.id === "Zone OMI") {
            const z = f.properties.Zona_OMI || 'unknown';
            (omiByZona[z] = omiByZona[z] || []).push(f);
        } else others.push(f);
    });
    others.sort((a, b) => (b.layer.id === "Particelle catastali") - (a.layer.id === "Particelle catastali"));

    let part = null;
    const parts = others.map(f => {
        const p = f.properties;
        switch (f.layer.id) {
            case "cs":
                return buildInfoCard('Piano urbanistico', [{ lbl: 'Strumento', val: 'PPE' }, { lbl: 'Circoscrizione', val: p.Circoscriz }], 'city');
            case "Info Vin. areali":
                return buildInfoCard('Vincolo areale', [{ lbl: 'Tipo', val: p.tipo }, { lbl: 'Descrizione', val: p.descrizone }], 'shield');
            case "Info Vin. lineari":
                return buildInfoCard('Vincolo lineare', [{ lbl: 'Tipo', val: p.TIPO }, { lbl: 'Descrizione', val: p.DESCRIZION }], 'draw-polygon');
            case "Info Netto storico":
                return buildInfoCard('Netto storico', [{ lbl: 'ZTO', val: p.ZTO }, { lbl: 'Descrizione', val: p.DESCRIZION }], 'scroll');
            case "Info ZTO":
                return buildInfoCard('Zonizzazione', [{ lbl: 'ZTO', val: p.ZTO }, { lbl: 'Descrizione', val: p.DESCRIZION }], 'map');
            case "Particelle catastali":
                if (part) return '';
                part = f;
                return buildInfoCard('Particella catastale', [{ lbl: 'Foglio', val: p.Foglio }, { lbl: 'Particella', val: p.Paricella }, { lbl: 'Superficie', val: superficie(p, f.geometry) }], 'table-cells')
                    + `<p class="sc-src">Fonte: S.I.T.R. Sicilia, aggiornamento ${esc(DATA_CATASTO)}. Superficie geodetica calcolata sul disegno della mappa: non coincide con la superficie della visura.${parziale(p, f.geometry) ? ' La particella è tagliata dal bordo dei dati caricati: forma e perimetro riguardano solo il tratto visibile.' : ''}</p>`
                    + shapeSection(f.geometry) + PLACEHOLDER;
            case "Numeri Civici": {
                const esp = p.Esponente;
                const civico = (esp && esp !== 'NULL' && esp !== '') ? `${p.Civico}/${esp}` : p.Civico;
                return buildInfoCard('Numero civico', [
                    { lbl: 'Civico', val: civico }, { lbl: 'Odonimo', val: p.Odonimo },
                    { lbl: 'Circoscrizione', val: p.Circoscrizione }, { lbl: 'Quartiere', val: p.Quartiere }, { lbl: 'UPL', val: p.UPL }
                ], 'location-dot');
            }
            default: return '';
        }
    });
    const omi = Object.values(omiByZona).map(buildOMIPopup);
    const t = territorioDelPunto(e.point);
    const terr = t ? [buildInfoCard('Territorio', [{ lbl: 'Circoscrizione', val: t.circ }, { lbl: 'Quartiere', val: t.quart }, { lbl: 'UPL', val: t.upl }], 'city')] : [];

    openScheda({
        particella: part ? { foglio: part.properties.Foglio, particella: part.properties.Paricella, geometry: part.geometry } : null,
        html: [...terr, ...parts, ...omi].join('')
    });
    if (state.isMobile && navigator.vibrate) navigator.vibrate(30);

    if (part) {
        const geom = part.geometry;
        const attesa = document.getElementById('sc-async'); // se nel frattempo si clicca altrove, non viene piu' sostituita
        zoneVincoliSection(geom, part.properties.Foglio + '/' + part.properties.Paricella, part.properties.sup_mq, Object.keys(omiByZona))
            .then(h => { if (attesa?.isConnected) attesa.outerHTML = h; })
            .catch(() => attesa?.remove());
    }
}
