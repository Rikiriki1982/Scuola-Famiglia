const dayFmt = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
const longFmt = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const dtFmt = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const day = (iso: string) => dayFmt.format(new Date(iso + 'T12:00:00'));
export const longDay = (iso: string) => longFmt.format(new Date(iso + 'T12:00:00'));
export const dateTime = (iso: string) => dtFmt.format(new Date(iso));
export const monthShort = (iso: string) => new Intl.DateTimeFormat('it-IT', { month: 'short' }).format(new Date(iso + 'T12:00:00'));
export const dayNum = (iso: string) => String(Number(iso.slice(8, 10)));
export const isOpen = (r: { status: string; deadline: string | null }) =>
  r.status === 'published' && (!r.deadline || new Date(r.deadline) > new Date());
