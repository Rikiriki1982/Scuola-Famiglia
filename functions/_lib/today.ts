// Data di oggi (ora italiana) e settimana del menù a rotazione, da dare all'assistente.
const ROMA = 'Europe/Rome';
const GG = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

function romeDate(d = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: ROMA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return new Date(p + 'T12:00:00Z');
}
const fmt = (d: Date) => `${GG[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}`;

export function todayContext(menu?: { menu_anchor: string | null; menu_weeks: number } | null): string {
  const today = romeDate();
  const week = (d: Date) => {
    if (!menu?.menu_anchor) return '';
    const anchor = new Date(menu.menu_anchor + 'T12:00:00Z');
    const monday = new Date(d); monday.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const n = Math.round((monday.getTime() - anchor.getTime()) / (7 * 864e5));
    const w = ((n % menu.menu_weeks) + menu.menu_weeks) % menu.menu_weeks;
    return ROM[w];
  };
  const lines = [`OGGI è ${fmt(today)}${week(today) && today.getUTCDay() % 6 ? `, settimana di menù ${week(today)}` : ''}.`];
  if (menu?.menu_anchor) {
    lines.push('Calendario della mensa (sabato e domenica niente mensa):');
    for (let i = -7; i <= 14; i++) {
      const d = new Date(today); d.setUTCDate(today.getUTCDate() + i);
      if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
      const wk = Math.floor((i + ((today.getUTCDay() + 6) % 7)) / 7);
      const rel = wk === 0 ? 'questa settimana' : wk === 1 ? 'la prossima settimana' : wk === -1 ? 'la settimana scorsa' : 'fra due settimane';
      const day = i === 0 ? 'oggi, ' : i === 1 ? 'domani, ' : i === -1 ? 'ieri, ' : '';
      const tag = ` (${day}${rel})`;
      lines.push(`- ${fmt(d)}${tag}: menù settimana ${week(d)}`);
    }
  }
  return lines.join('\n');
}
