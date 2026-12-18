import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import type { Child, Ctx, Preview, Role } from './lib/types';
import { Icon, type IconName } from './Icon';
import Login, { NEEDS_PASSWORD, SetPassword } from './views/Login';
import Join from './views/Join';
import InstallHint from './InstallHint';
import Shell from './Shell';
import ParentRequests from './views/ParentRequests';
import Calendar from './views/Calendar';
import Assistant from './views/Assistant';
import Announcements from './views/Announcements';
import TeacherRequests from './views/TeacherRequests';
import TeacherQuestions from './views/TeacherQuestions';
import StaffChat from './views/StaffChat';
import ClassAdmin from './views/ClassAdmin';
import Supervisor from './views/Supervisor';
import Guide from './views/Guide';
import Privacy from './views/Privacy';
import Teach from './views/Teach';
import Approvals from './views/Approvals';
import Board from './views/Board';
import { clearCopies } from './lib/offline';
import { disablePush, enablePush, pushState, type PushState } from './lib/push';

const ROLE_INFO: Record<string, { label: string; cls: string }> = {
  teacher: { label: 'Maestra', cls: 'teacher' }, admin: { label: 'Supervisore', cls: 'admin' },
  rep: { label: 'Rappresentante', cls: 'rep' }, parent: { label: 'Genitore', cls: 'parent' },
};

async function logout() {
  try { await disablePush(); } catch { /* niente */ }
  clearCopies();
  await supabase.auth.signOut();
}

interface Membership { class_id: string; role: Role; classes: { id: string; name: string; school_id: string; school_year: string } }
type Tab = { id: string; label: string; icon: IconName };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [joinToken, setJoinToken] = useState(() => new URLSearchParams(window.location.search).get('invito'));
  const leaveJoin = () => { window.history.replaceState(null, '', '/'); setJoinToken(null); };

  useEffect(() => {
    // Arrivo dal link della mail di primo accesso o password dimenticata: dopo l'accesso chiede la password
    const params = new URLSearchParams(window.location.search);
    if (params.has('imposta-password')) {
      localStorage.setItem(NEEDS_PASSWORD, '1');
      params.delete('imposta-password');
      const q = params.toString();
      window.history.replaceState(null, '', '/' + (q ? '?' + q : '') + window.location.hash);
    }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!ready) return <Shell>{null}</Shell>;
  if (joinToken) return <Shell><Join token={joinToken} onDone={leaveJoin} /></Shell>;
  return <Shell>{session ? <AfterLogin session={session} /> : <Login />}</Shell>;
}

function AfterLogin({ session }: { session: Session }) {
  const [needs, setNeeds] = useState(() => localStorage.getItem(NEEDS_PASSWORD) === '1');
  if (needs) {
    return (
      <div className="app scroll"><div className="main" style={{ paddingTop: 40 }}>
        <h1>Benvenuto!</h1>
        <p className="sub">Hai confermato l'email <b>{session.user.email}</b>. Ultimo passo:</p>
        <SetPassword onDone={() => setNeeds(false)} />
      </div></div>
    );
  }
  return <Home session={session} />;
}

function Home({ session }: { session: Session }) {
  const userId = session.user.id;
  const [members, setMembers] = useState<Membership[] | null>(null);
  const [classId, setClassId] = useState<string | null>(() => localStorage.getItem('classId'));
  const [children, setChildren] = useState<Child[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [classKids, setClassKids] = useState<Child[]>([]);
  const [tab, setTab] = useState<string>('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pvKids, setPvKids] = useState<Child[]>([]);
  const [pvGrants, setPvGrants] = useState<string[]>([]);
  const [version, setVersion] = useState(0);
  const [grants, setGrants] = useState<string[]>([]);
  const [sheet, setSheet] = useState<'' | 'guide' | 'privacy'>(() => (localStorage.getItem('guideSeen') ? '' : 'guide'));
  const closeSheet = () => { localStorage.setItem('guideSeen', '1'); setSheet(''); };

  useEffect(() => {
    supabase.from('class_members').select('class_id, role, classes(id, name, school_id, school_year)')
      .eq('user_id', userId)
      .then(({ data }) => setMembers((data ?? []) as unknown as Membership[]));
  }, [userId, version]);

  const classes = useMemo(() => {
    const m = new Map<string, Membership['classes']>();
    (members ?? []).forEach((x) => m.set(x.class_id, x.classes));
    return [...m.values()];
  }, [members]);

  const current = classes.find((c) => c.id === classId) ?? classes[0];

  useEffect(() => {
    if (!current) return;
    localStorage.setItem('classId', current.id);
    (async () => {
      const [{ data: g }, { data: kids }, { data: mem }, { data: gr }] = await Promise.all([
        supabase.from('guardians').select('child_id').eq('user_id', userId),
        supabase.from('children').select('*').eq('class_id', current.id).order('first_name'),
        supabase.from('class_members').select('user_id, profiles(full_name, email)').eq('class_id', current.id),
        supabase.from('class_grants').select('perm').eq('class_id', current.id).eq('user_id', userId),
      ]);
      setGrants((gr ?? []).map((x: any) => x.perm));
      const mine = new Set((g ?? []).map((x) => x.child_id));
      setChildren(((kids ?? []) as Child[]).filter((k) => mine.has(k.id)));
      setClassKids(((kids ?? []) as Child[]).slice(0, 1));
      const n = new Map<string, string>();
      (mem ?? []).forEach((m: any) => n.set(m.user_id, m.profiles?.full_name || m.profiles?.email || 'Genitore'));
      ((kids ?? []) as Child[]).forEach((k) => n.set('child:' + k.id, (k.first_name + ' ' + k.last_initial).trim()));
      setNames(n);
    })();
  }, [current?.id, userId, version]);

  // Vista "come una persona": i suoi figli e i suoi permessi (lo staff può leggerli)
  useEffect(() => {
    if (preview?.kind !== 'person' || !current) { setPvKids([]); setPvGrants([]); return; }
    (async () => {
      const [{ data: g }, { data: kids }, { data: gr }] = await Promise.all([
        supabase.from('guardians').select('child_id').eq('user_id', preview.userId),
        supabase.from('children').select('*').eq('class_id', current.id).order('first_name'),
        supabase.from('class_grants').select('perm').eq('class_id', current.id).eq('user_id', preview.userId),
      ]);
      const mine = new Set((g ?? []).map((x) => x.child_id));
      setPvKids(((kids ?? []) as Child[]).filter((k) => mine.has(k.id)));
      setPvGrants((gr ?? []).map((x: any) => x.perm));
    })();
  }, [preview, current?.id]);

  const realRoles = useMemo(
    () => new Set((members ?? []).filter((m) => m.class_id === current?.id).map((m) => m.role)),
    [members, current?.id],
  );
  const roles = useMemo(
    () => (!preview ? realRoles
      : preview.kind === 'person' ? new Set<Role>(preview.roles)
      : new Set<Role>(preview.role === 'rep' ? ['rep', 'parent'] : preview.role === 'admin' ? ['admin', 'teacher'] : [preview.role])),
    [preview, realRoles],
  );

  const tabs: Tab[] = useMemo(() => {
    const t: Tab[] = [];
    const staff = roles.has('teacher') || roles.has('admin');
    if (staff) t.push({ id: 'manage', label: 'Home', icon: 'home' });
    else t.push({ id: 'requests', label: 'Home', icon: 'home' });
    t.push({ id: 'calendar', label: 'Calendario', icon: 'calendar' });
    if (roles.has('teacher')) t.push({ id: 'questions', label: 'Assistente', icon: 'star' });
    if (roles.has('parent') && !staff) t.push({ id: 'assistant', label: 'Assistente', icon: 'star' });
    if (roles.has('teacher') || roles.has('rep')) t.push({ id: 'staff', label: roles.has('rep') ? 'Maestre' : 'Messaggi', icon: 'chat' });
    t.push({ id: 'news', label: 'Avvisi', icon: 'mega' });
    // Al massimo 5 schede: se sono di più, Famiglie/Profilo resta nel pulsante in alto a destra
    if (t.length < 5) t.push(staff ? { id: 'class', label: 'Famiglie', icon: 'users' } : { id: 'class', label: 'Profilo', icon: 'user' });
    return t;
  }, [roles]);

  useEffect(() => { if (tabs.length && tab !== 'class' && tab !== 'approvals' && !tabs.find((x) => x.id === tab)) setTab(tabs[0].id); }, [tabs, tab]);

  const refreshClass = useCallback(() => setVersion((v) => v + 1), []);
  // Altre schermate possono chiedere di aprire una scheda (es. un evento di "Prossimi giorni" apre il Calendario)
  useEffect(() => {
    const go = (e: Event) => setTab((e as CustomEvent<string>).detail);
    window.addEventListener('goto', go);
    return () => window.removeEventListener('goto', go);
  }, []);
  // Su computer, Famiglie per maestra e supervisore usa tutto lo schermo
  const wideStaff = roles.has('teacher') || roles.has('admin');
  useEffect(() => {
    document.documentElement.classList.toggle('wide-admin', (tab === 'class' || tab === 'approvals') && wideStaff && !preview);
    return () => document.documentElement.classList.remove('wide-admin');
  }, [tab, wideStaff, preview]);

  if (members === null) return null;

  if (!current) {
    return (
      <div className="app scroll"><div className="main" style={{ paddingTop: 40 }}>
        <div className="card">
          <h2>Non sei ancora in una classe</h2>
          <p>Chiedi alla maestra o alla segreteria di invitarti con l'indirizzo <b>{session.user.email}</b>. Poi ricarica questa pagina.</p>
          <div className="row">
            <button className="btn" onClick={refreshClass}>Ricarica</button>
            <button className="btn link" onClick={logout}>Esci</button>
          </div>
        </div>
      </div></div>
    );
  }

  const ctx: Ctx = {
    userId: preview?.kind === 'person' ? preview.userId : userId, email: session.user.email ?? '', classId: current.id, className: current.name, schoolId: current.school_id,
    roles, names, refreshClass, readOnly: !!preview,
    myChildren: !preview ? children : preview.kind === 'person' ? pvKids : classKids,
    canTeach: !preview ? (roles.has('teacher') || roles.has('admin') || grants.includes('teach'))
      : preview.kind === 'person' && pvGrants.includes('teach'),
    previewAs: (r) => { setPreview(r); setTab(''); },
  };
  const mainRole = roles.has('teacher') ? 'teacher' : roles.has('admin') ? 'admin' : roles.has('rep') ? 'rep' : 'parent';
  const who = ROLE_INFO[mainRole];
  const kids = ctx.myChildren.map((c) => c.first_name).join(', ');
  const title = tab === 'approvals' ? 'Approvazioni' : tab === 'class' ? (staffTabs(roles) ? 'Famiglie e profilo' : 'Profilo') : tabs.find((x) => x.id === tab)?.label ?? '';
  const staffRole = roles.has('teacher') || roles.has('admin');
  const fullName = preview?.kind === 'person' ? (preview.name.includes('@') ? '' : preview.name) : preview ? '' : (names.get(userId) ?? '').includes('@') ? '' : (names.get(userId) ?? '');
  const first = fullName.split(' ')[0] ?? '';
  const initials = (fullName ? fullName.split(' ').slice(0, 2).map((w) => w[0]).join('') : (session.user.email ?? '?')[0]).toUpperCase();
  const isHome = tab === 'manage' || tab === 'requests';

  return (
    <div className="app">
      {preview && (
        <div className="preview-bar">
          <span>Stai guardando come <b>{preview.kind === 'person' ? preview.name : ROLE_INFO[preview.role].label}</b> · sola lettura</span>
          <button onClick={() => { setPreview(null); setTab('class'); }}>Torna alla tua vista</button>
        </div>
      )}
      <header className="app-head">
        <div className={'avatar ' + who.cls} aria-hidden="true">{preview?.kind === 'role' ? ROLE_INFO[preview.role].label[0] : initials}<i className="dot" /></div>
        <div className="head-txt">
          <h2>Ciao{first ? ', ' + first : ''}! <span className="star">★</span></h2>
          <p className="head-sub"><span className={'role-badge ' + who.cls}>{who.label}{kids ? ' · ' + kids : ''}</span><span className="head-class">{current.name}</span></p>
        </div>
        {classes.length > 1 && (
          <select className="input" aria-label="Classe" value={current.id} onChange={(e) => setClassId(e.target.value)} style={{ width: 'auto', minHeight: 40 }}>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <button className="bell" aria-label="Come funziona" onClick={() => setSheet('guide')}><Icon name="help" size={22} /></button>
        <button className={'bell' + (tab === 'class' ? ' on' : '')} aria-label={staffRole ? 'Famiglie e profilo' : 'Profilo e uscita'} onClick={() => setTab('class')}><Icon name={staffRole ? 'users' : 'user'} size={22} /></button>
      </header>
      <div className="scroll"><main className="main">
        <InstallHint />
        {isHome && !preview && <PushPrompt userId={userId} />}
        {tab === 'requests' && roles.has('rep') && <RepCard ctx={ctx} preview={!!preview} onOpen={() => setTab('staff')} />}
        {!isHome && <h1 className="page-title">{title}</h1>}
        {tab === 'requests' && <ParentRequests ctx={ctx} />}
        {tab === 'manage' && <TeacherRequests ctx={ctx} />}
        {tab === 'calendar' && <Calendar ctx={ctx} />}
        {tab === 'assistant' && (ctx.canTeach ? <ParentAssistant ctx={ctx} /> : <Assistant ctx={ctx} />)}
        {tab === 'questions' && <StaffAssistant ctx={ctx} />}
        {tab === 'staff' && <StaffChat ctx={ctx} />}
        {tab === 'news' && <NewsTabs ctx={ctx} />}
        {tab === 'approvals' && (roles.has('teacher') || roles.has('admin')) && <><button className="btn link back-link" onClick={() => setTab('class')}>← Famiglie</button><Approvals ctx={ctx} /></>}
        {tab === 'class' && (roles.has('teacher') || roles.has('admin')) && <><div className="section-label">Classe</div><ClassAdmin ctx={ctx} /></>}
        {tab === 'class' && roles.has('admin') && <><div className="section-label">Supervisione</div><div className="sup-grid"><Supervisor ctx={ctx} /></div></>}
        {tab === 'class' && !preview && (
          <section className="card">
            <h2>Il mio account</h2>
            <div className="sub">Entri come <b>{ctx.email}</b>. L'accesso resta attivo su questo telefono finché non esci.</div>
            <div className="row wrap">
              <button className="btn" onClick={() => setSheet('guide')}>Come funziona</button>
              <button className="btn" onClick={() => setSheet('privacy')}>Privacy</button>
              <button className="btn no" onClick={logout}>Esci</button>
            </div>
            <PushToggle userId={userId} />
          </section>
        )}
        {tab === 'class' && !staffRole && !preview && <ChangePassword />}
      </main></div>
      {sheet === 'guide' && <Guide roles={roles} email={ctx.email} onClose={closeSheet} onPrivacy={() => setSheet('privacy')} tabs={tabs.map((x) => x.id)} onGo={(t) => { closeSheet(); setTab(t); }} />}
      {sheet === 'privacy' && <Privacy onClose={closeSheet} />}
      <nav className="bottom-nav" aria-label="Sezioni" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map((t) => (
          <button key={t.id} aria-current={t.id === tab ? 'page' : undefined} className={t.id === tab ? 'sel' : ''} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} size={24} />{t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function ParentAssistant({ ctx }: { ctx: Ctx }) {
  const [view, setView] = useState<'ask' | 'teach'>('ask');
  return (
    <>
      <div className="row">
        <button className={'btn grow' + (view === 'ask' ? ' selected' : '')} onClick={() => setView('ask')}>Chiedi</button>
        <button className={'btn grow' + (view === 'teach' ? ' selected' : '')} onClick={() => setView('teach')}>Istruisci</button>
      </div>
      {view === 'ask' ? <Assistant ctx={ctx} /> : <Teach ctx={ctx} />}
    </>
  );
}

function StaffAssistant({ ctx }: { ctx: Ctx }) {
  const [view, setView] = useState<'teach' | 'questions'>('teach');
  return (
    <>
      <div className="row">
        <button className={'btn grow' + (view === 'teach' ? ' selected' : '')} onClick={() => setView('teach')}>Cosa sa</button>
        <button className={'btn grow' + (view === 'questions' ? ' selected' : '')} onClick={() => setView('questions')}>Domande dei genitori</button>
      </div>
      {view === 'teach' ? <Teach ctx={ctx} /> : <TeacherQuestions ctx={ctx} />}
    </>
  );
}

function ChangePassword() {
  const [done, setDone] = useState(false);
  if (done) return <div className="notice">✓ Password cambiata.</div>;
  return <SetPassword title="Cambia password" onDone={() => setDone(true)} />;
}

function staffTabs(roles: Set<Role>) { return roles.has('teacher') || roles.has('admin'); }

// Home della rappresentante: messaggi delle maestre da girare ai genitori
function RepCard({ ctx, preview, onOpen }: { ctx: Ctx; preview: boolean; onOpen: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const seen = localStorage.getItem('staffSeen:' + ctx.classId) ?? '1970-01-01';
    supabase.from('staff_messages').select('id', { count: 'exact', head: true }).eq('class_id', ctx.classId).neq('author_id', ctx.userId).gt('created_at', seen)
      .then(({ count }) => setN(count ?? 0));
  }, [ctx.classId, ctx.userId, preview]);
  return (
    <button className="rep-card" onClick={onOpen}>
      <span className="rep-ic" aria-hidden="true"><Icon name="chat" size={26} /></span>
      <span className="grow">
        <span className="rep-kicker">Rappresentante</span>
        <span className="rep-title">{n ? `${n} ${n === 1 ? 'messaggio' : 'messaggi'} dalle maestre` : 'Messaggi con le maestre'}</span>
        <span className="rep-sub">{n ? 'Leggi e gira ai genitori quello che serve.' : 'Nessun messaggio nuovo da girare.'}</span>
      </span>
      {n > 0 && <span className="rep-count">{n}</span>}
      <Icon name="chev" size={22} />
    </button>
  );
}

function PushPrompt({ userId }: { userId: string }) {
  const [st, setSt] = useState<PushState | null>(null);
  const [hidden, setHidden] = useState(() => localStorage.getItem('pushPromptHidden') === '1');
  useEffect(() => { pushState().then(setSt); }, []);
  if (hidden || !st || st === 'on' || st === 'unsupported' || st === 'denied') return null;
  const hide = () => { localStorage.setItem('pushPromptHidden', '1'); setHidden(true); };
  return (
    <section className="push-card">
      <span className="push-ic" aria-hidden="true"><Icon name="bell" size={24} /></span>
      <div className="grow">
        <b>Vuoi saperlo subito?</b>
        {st === 'needs-install'
          ? <p>Sull'iPhone le notifiche arrivano solo se aggiungi Classe alla schermata Home (Condividi → Aggiungi a Home).</p>
          : <p>Ricevi una notifica per nuove gite, avvisi e promemoria prima della scadenza.</p>}
        <div className="row">
          {st === 'off' && <button className="btn primary" onClick={async () => setSt(await enablePush(userId))}>Attiva le notifiche</button>}
          <button className="btn link" onClick={hide}>Non ora</button>
        </div>
      </div>
    </section>
  );
}

function PushToggle({ userId }: { userId: string }) {
  const [st, setSt] = useState<PushState | null>(null);
  useEffect(() => { pushState().then(setSt); }, []);
  if (!st) return null;
  const text: Record<PushState, string> = {
    on: 'Attive su questo telefono.', off: 'Spente su questo telefono.',
    denied: 'Bloccate: riattivale dalle impostazioni del telefono, alla voce Notifiche del browser.',
    'needs-install': 'Sull\'iPhone funzionano dopo aver aggiunto Classe alla schermata Home.',
    unsupported: 'Questo browser non le supporta.',
  };
  return (
    <div className="switch-row">
      <div className="grow"><b>Notifiche</b><div className="sub">{text[st]}</div></div>
      {(st === 'on' || st === 'off') && (
        <button className={'btn' + (st === 'on' ? '' : ' primary')} onClick={async () => setSt(st === 'on' ? await disablePush() : await enablePush(userId))}>
          {st === 'on' ? 'Spegni' : 'Attiva'}
        </button>
      )}
    </div>
  );
}

function NewsTabs({ ctx }: { ctx: Ctx }) {
  const [view, setView] = useState<'news' | 'board'>('news');
  return (
    <>
      <div className="row">
        <button className={'btn grow' + (view === 'news' ? ' selected' : '')} onClick={() => setView('news')}>Avvisi</button>
        <button className={'btn grow' + (view === 'board' ? ' selected' : '')} onClick={() => setView('board')}>Bacheca genitori</button>
      </div>
      {view === 'news' ? <Announcements ctx={ctx} /> : <Board ctx={ctx} />}
    </>
  );
}
