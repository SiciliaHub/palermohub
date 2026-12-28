// Pagina della guida: tema scelto nella mappa, data del catasto e galleria delle immagini.
import { DATA_CATASTO } from './state.js';

let tema = new URLSearchParams(location.search).get('theme');
try { tema = tema || localStorage.getItem('catasto-theme'); } catch (e) {}
if (tema === 'dark' || tema === 'light') document.documentElement.dataset.theme = tema;

document.querySelectorAll('[data-catasto-data]').forEach(el => { el.textContent = DATA_CATASTO; });

function initGallery() {
    const dlg = document.getElementById('lightbox');
    if (!dlg || typeof dlg.showModal !== 'function') return; // senza <dialog> restano i link all'immagine intera
    const links = [...document.querySelectorAll('.guida-fig a')];
    const img = document.getElementById('lb-img');
    const cap = document.getElementById('lb-cap');
    const count = document.getElementById('lb-count');
    let idx = 0;

    function show(i) {
        idx = (i + links.length) % links.length;
        const a = links[idx];
        img.src = a.getAttribute('href');
        img.alt = a.querySelector('img').alt;
        cap.textContent = a.querySelector('img').alt;
        count.textContent = `${idx + 1} / ${links.length}`;
    }

    links.forEach((a, i) => a.addEventListener('click', e => {
        e.preventDefault();
        show(i);
        dlg.showModal();
    }));
    dlg.querySelector('.lb-prev').addEventListener('click', () => show(idx - 1));
    dlg.querySelector('.lb-next').addEventListener('click', () => show(idx + 1));
    dlg.querySelector('.lb-close').addEventListener('click', () => dlg.close());
    // clic sullo sfondo scuro: chiude
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('keydown', e => {
        if (e.key === 'ArrowLeft') show(idx - 1);
        else if (e.key === 'ArrowRight') show(idx + 1);
    });
    // scorrimento con il dito
    let x0 = null;
    dlg.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    dlg.addEventListener('touchend', e => {
        if (x0 === null) return;
        const dx = e.changedTouches[0].clientX - x0;
        if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1));
        x0 = null;
    });
}

initGallery();

// aperta dentro l'app: niente intestazione doppia, Esc chiude la finestra (se non c'e' la galleria)
if (window.frameElement) {
    document.documentElement.classList.add('in-app');
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !document.getElementById('lightbox').open) window.frameElement.closest('dialog')?.close();
    });
}
