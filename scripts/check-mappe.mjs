// Apre ogni pagina del catalogo in Chrome headless e segnala errori e risorse mancanti.
// Uso (Node 22+): node scripts/check-mappe.mjs            tutte le voci di palermo-hub.csv
//                 node scripts/check-mappe.mjs a.html ... solo le pagine indicate
// Scrive scripts/check-mappe-report.md (-parziale.md se si indicano pagine). Non modifica il sito.
// Limite: una mappa senza errori può comunque apparire vuota.
// CHROME=percorso per usare un altro browser.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync, existsSync, statSync, createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PARALLELE = 4, ATTESA_LOAD = 25000, ASSESTAMENTO = 5000;
const IGNORA = /googletagmanager|google-analytics|favicon/i;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.geojson': 'application/json', '.csv': 'text/csv', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' };
const pausa = ms => new Promise(r => setTimeout(r, ms));

// Come GitHub Pages: maiuscole e minuscole contano (su Windows di norma no).
function percorso(pathname) {
    let p = ROOT;
    for (const seg of decodeURIComponent(pathname).split('/').filter(Boolean)) {
        if (seg === '..' || !statSync(p).isDirectory() || !readdirSync(p).includes(seg)) return null;
        p = join(p, seg);
    }
    if (statSync(p).isDirectory()) p = join(p, 'index.html');
    return existsSync(p) ? p : null;
}

const server = createServer((req, res) => {
    let file = null;
    try { file = percorso(new URL(req.url, 'http://x').pathname); } catch { /* URL malformato: 404 */ }
    if (!file) { res.writeHead(404); return res.end(); }
    const tipo = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
    const size = statSync(file).size;
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || ''); // serve ai file PMTiles
    if (range) {
        const da = +range[1], a = range[2] ? Math.min(+range[2], size - 1) : size - 1;
        res.writeHead(206, { 'Content-Type': tipo, 'Content-Range': `bytes ${da}-${a}/${size}`, 'Content-Length': a - da + 1 });
        return createReadStream(file, { start: da, end: a }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
    createReadStream(file).pipe(res);
});

function catalogo() {
    // Lettore CSV minimo: virgole e a capo dentro le virgolette.
    const testo = readFileSync(join(ROOT, 'dati-palermo-hub/palermo-hub.csv'), 'utf8').replace(/^\uFEFF/, '');
    const righe = [[]];
    for (const [, campo, sep] of testo.matchAll(/("(?:[^"]|"")*"|[^,\r\n]*)(,|\r?\n|$)/g)) {
        righe.at(-1).push(campo.startsWith('"') ? campo.slice(1, -1).replaceAll('""', '"') : campo);
        if (sep !== ',') righe.push([]);
    }
    const [testata, ...dati] = righe;
    const voci = dati.map(r => Object.fromEntries(testata.map((k, i) => [k, r[i] || ''])));
    return [...new Set(voci.filter(v => v.titolo && v.URL).map(v => v.URL.trim()))];
}

async function avviaChrome() {
    const profilo = mkdtempSync(join(tmpdir(), 'check-mappe-'));
    const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profilo}`,
        '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,900', '--mute-audio',
        '--disable-features=IsolateOrigins,site-per-process', 'about:blank'], { stdio: 'ignore' });
    const porta = join(profilo, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !existsSync(porta); i++) await pausa(200);
    await pausa(300);
    const [n, path] = readFileSync(porta, 'utf8').split('\n');
    const ws = new WebSocket(`ws://127.0.0.1:${n}${path}`);
    await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
    let id = 0;
    const attese = new Map(), ascolti = new Map();
    ws.onmessage = ({ data }) => {
        const m = JSON.parse(data);
        if (m.id) { attese.get(m.id)?.(m); attese.delete(m.id); }
        else ascolti.get(m.sessionId)?.(m.method, m.params);
    };
    const invia = (method, params = {}, sessionId) => new Promise(ok => {
        attese.set(++id, m => ok(m.result || { errore: m.error?.message }));
        ws.send(JSON.stringify({ id, method, params, sessionId }));
        const mio = id;
        setTimeout(() => { if (attese.delete(mio)) ok({ errore: 'nessuna risposta da Chrome' }); }, ATTESA_LOAD);
    });
    const chiudi = async () => {
        await invia('Browser.close');
        await pausa(1000);
        proc.kill();
        try { rmSync(profilo, { recursive: true, force: true }); } catch { /* Windows: profilo ancora bloccato */ }
    };
    return { invia, ascolti, chiudi };
}

async function controlla(chrome, voce, base) {
    const url = new URL(voce, base).href;
    const problemi = new Set();
    let caricata = false, documento = null;
    const richieste = new Map();
    const { browserContextId } = await chrome.invia('Target.createBrowserContext');
    const { targetId } = await chrome.invia('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await chrome.invia('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => chrome.invia(m, p, sessionId);
    const breve = u => u.replace(base, '').slice(0, 160);

    chrome.ascolti.set(sessionId, (m, p) => {
        if (m === 'Page.loadEventFired') caricata = true;
        else if (m === 'Page.javascriptDialogOpening') S('Page.handleJavaScriptDialog', { accept: false });
        else if (m === 'Network.requestWillBeSent') richieste.set(p.requestId, p.request.url);
        else if (m === 'Network.responseReceived') {
            if (p.type === 'Document' && !documento) documento = p.response.status;
            if (p.response.status >= 400 && !IGNORA.test(p.response.url)) problemi.add(`HTTP ${p.response.status} ${breve(p.response.url)}`);
        } else if (m === 'Network.loadingFailed') {
            const u = richieste.get(p.requestId) || '';
            if (!p.canceled && !p.blockedReason && !IGNORA.test(u)) problemi.add(`RETE ${p.errorText} ${breve(u)}`);
        } else if (m === 'Runtime.exceptionThrown') {
            const e = p.exceptionDetails;
            problemi.add(`JS ${(e.exception?.description || e.text).split('\n')[0].slice(0, 160)}`);
        } else if (m === 'Runtime.consoleAPICalled' && p.type === 'error') {
            const t = p.args.map(a => a.value ?? a.description ?? '').join(' ').split('\n')[0].slice(0, 160);
            if (t && !IGNORA.test(t)) problemi.add(`CONSOLE ${t}`);
        }
    });

    await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
    await S('Network.setBlockedURLs', { urls: ['*googletagmanager.com*', '*google-analytics.com*'] }); // niente visite finte
    await S('Network.setCookie', { name: 'palermohub_privacy_consent', value: 'true', url });
    const nav = await S('Page.navigate', { url });
    for (let t = 0; t < ATTESA_LOAD && !caricata && !nav.errorText; t += 250) await pausa(250);
    await pausa(ASSESTAMENTO);
    chrome.ascolti.delete(sessionId);
    await chrome.invia('Target.disposeBrowserContext', { browserContextId });

    const rotta = nav.errorText || nav.errore || documento >= 400;
    if (rotta) problemi.add(`PAGINA ${nav.errorText || nav.errore || 'HTTP ' + documento}`);
    else if (!caricata) problemi.add(`LENTA load non completato in ${ATTESA_LOAD / 1000} s`);
    return { voce, stato: rotta ? 'ROTTA' : problemi.size ? 'DA VEDERE' : 'OK', problemi: [...problemi] };
}

await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}/`;
const voci = process.argv.length > 2 ? process.argv.slice(2) : catalogo();
const chrome = await avviaChrome();
const esiti = [];
let prossima = 0;
await Promise.all(Array.from({ length: PARALLELE }, async () => {
    while (prossima < voci.length) {
        const voce = voci[prossima++];
        const e = await controlla(chrome, voce, base);
        esiti.push(e);
        console.log(`${esiti.length}/${voci.length} ${e.stato.padEnd(9)} ${voce}`);
    }
}));
await chrome.chiudi();
server.close();

// Uno stesso indirizzo che fallisce in molte pagine è la prima cosa da sistemare.
const comuni = new Map();
for (const e of esiti)
    for (const p of e.problemi)
        if (/^(HTTP|RETE)/.test(p)) comuni.set(p, (comuni.get(p) || 0) + 1);
const gruppo = stato => esiti.filter(e => e.stato === stato).sort((a, b) => a.voce.localeCompare(b.voce));
const md = ['# Controllo mappe', '',
    `${new Date().toISOString().slice(0, 16)} UTC, ${esiti.length} pagine: ` +
    ['ROTTA', 'DA VEDERE', 'OK'].map(s => `${gruppo(s).length} ${s}`).join(', ') + '.', '',
    'Una pagina OK non ha dato errori, ma la mappa può comunque essere vuota.', '',
    '## Risorse che falliscono in più pagine', '',
    ...[...comuni].filter(c => c[1] > 1).sort((a, b) => b[1] - a[1]).map(([p, n]) => `- ${n} pagine: \`${p}\``),
    ...['ROTTA', 'DA VEDERE'].flatMap(s => ['', `## ${s}`, '',
        ...gruppo(s).flatMap(e => [`### ${e.voce}`, ...e.problemi.slice(0, 15).map(p => `- \`${p.replaceAll('`', "'")}\``), ''])]),
].join('\n');
const report = process.argv.length > 2 ? 'scripts/check-mappe-report-parziale.md' : 'scripts/check-mappe-report.md';
writeFileSync(join(ROOT, report), md);
console.log('Report: ' + report);
