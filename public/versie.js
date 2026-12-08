// Meldt een open tabblad dat er een nieuwe versie van het portaal live staat. Een tabblad dat dagen openstaat
// houdt anders de oude code vast, ook al is er al lang een nieuwe versie. De melding verschijnt onderaan en
// laat de klant zelf kiezen wanneer hij vernieuwt, zodat een half ingevuld formulier niet verloren gaat.
(function () {
  let geladen = null;
  let getoond = false;
  async function haal() {
    try {
      const res = await fetch('/versie.json', { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      return data && data.versie ? String(data.versie) : null;
    } catch (e) { return null; }
  }
  function toon() {
    if (getoond || !document.body) return;
    getoond = true;
    const balk = document.createElement('div');
    balk.setAttribute('role', 'status');
    balk.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:99999;background:#1f2937;color:#fff;padding:12px 16px;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.25);font:14px system-ui,sans-serif;display:flex;gap:14px;align-items:center;max-width:90vw';
    const tekst = document.createElement('span');
    tekst.textContent = 'Er is een nieuwe versie van het portaal. Vernieuw om de nieuwste aanpassingen te zien.';
    const knop = document.createElement('button');
    knop.type = 'button';
    knop.textContent = 'Nu vernieuwen';
    knop.style.cssText = 'background:#fff;color:#1f2937;border:0;border-radius:8px;padding:8px 12px;font:600 14px system-ui,sans-serif;cursor:pointer;white-space:nowrap';
    knop.addEventListener('click', () => window.location.reload());
    balk.appendChild(tekst);
    balk.appendChild(knop);
    document.body.appendChild(balk);
  }
  async function controleer() {
    const v = await haal();
    if (!v) return;
    if (geladen === null) { geladen = v; return; }
    if (v !== geladen) toon();
  }
  controleer();
  setInterval(controleer, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) controleer(); });
})();
