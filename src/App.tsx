import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import type { Child, Ctx, Role } from './lib/types';
import { Icon, type IconName } from './Icon';
import Login, { NEEDS_PASSWORD, SetPassword } from './views/Login';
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

interface Membership { class_id: string; role: Role; classes: { id: string; name: string; school_id: string; school_year: string } }
type Tab = { id: string; label: string; icon: IconName };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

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
  const [tab, setTab] = useState<string>('');
  const [version, setVersion] = useState(0);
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
      const [{ data: g }, { data: kids }, { data: mem }] = await Promise.all([
        supabase.from('guardians').select('child_id').eq('user_id', userId),
        supabase.from('children').select('*').eq('class_id', current.id).order('first_name'),
        supabase.from('class_members').select('user_id, profiles(full_name, email)').eq('class_id', current.id),
      ]);
      const mine = new Set((g ?? []).map((x) => x.child_id));
      setChildren(((kids ?? []) as Child[]).filter((k) => mine.has(k.id)));
      const n = new Map<string, string>();
      (mem ?? []).forEach((m: any) => n.set(m.user_id, m.profiles?.full_name || m.profiles?.email || 'Genitore'));
      ((kids ?? []) as Child[]).forEach((k) => n.set('child:' + k.id, (k.first_name + ' ' + k.last_initial).trim()));
      setNames(n);
    })();
  }, [current?.id, userId, version]);

  const roles = useMemo(
    () => new Set((members ?? []).filter((m) => m.class_id === current?.id).map((m) => m.role)),
    [members, current?.id],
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
    if (staff) t.push({ id: 'class', label: 'Famiglie', icon: 'users' });
    else t.push({ id: 'class', label: 'Profilo', icon: 'user' });
    return t;
  }, [roles]);

  useEffect(() => { if (tabs.length && !tabs.find((x) => x.id === tab)) setTab(tabs[0].id); }, [tabs, tab]);

  const refreshClass = useCallback(() => setVersion((v) => v + 1), []);

  if (members === null) return null;

  if (!current) {
    return (
      <div className="app scroll"><div className="main" style={{ paddingTop: 40 }}>
        <div className="card">
          <h2>Non sei ancora in una classe</h2>
          <p>Chiedi alla maestra o alla segreteria di invitarti con l'indirizzo <b>{session.user.email}</b>. Poi ricarica questa pagina.</p>
          <div className="row">
            <button className="btn" onClick={refreshClass}>Ricarica</button>
            <button className="btn link" onClick={() => supabase.auth.signOut()}>Esci</button>
          </div>
        </div>
      </div></div>
    );
  }

  const ctx: Ctx = {
    userId, email: session.user.email ?? '', classId: current.id, className: current.name, schoolId: current.school_id,
    roles, myChildren: children, names, refreshClass,
  };
  const who = roles.has('teacher') ? 'Maestra' : roles.has('admin') ? 'Supervisore' : roles.has('rep') ? 'Rappresentante' : 'Genitore';
  const title = tabs.find((x) => x.id === tab)?.label ?? '';
  const staffRole = roles.has('teacher') || roles.has('admin');
  const fullName = (names.get(userId) ?? '').includes('@') ? '' : (names.get(userId) ?? '');
  const first = fullName.split(' ')[0] ?? '';
  const initials = (fullName ? fullName.split(' ').slice(0, 2).map((w) => w[0]).join('') : (session.user.email ?? '?')[0]).toUpperCase();
  const isHome = tab === 'manage' || tab === 'requests';

  return (
    <div className="app">
      <header className="app-head">
        <div className={'avatar ' + (staffRole ? 'teacher' : 'parent')} aria-hidden="true">{initials}<i className="dot" /></div>
        <div className="head-txt">
          <h2>Ciao, {first || (staffRole ? 'maestra' : 'famiglia')}! <span className="star">★</span></h2>
          <p><span className="gdot" />{current.name} · {who}{children.length ? ' di ' + children.map((c) => c.first_name).join(', ') : ''}</p>
        </div>
        {classes.length > 1 && (
          <select className="input" aria-label="Classe" value={current.id} onChange={(e) => setClassId(e.target.value)} style={{ width: 'auto', minHeight: 40 }}>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <button className="bell" aria-label="Come funziona" onClick={() => setSheet('guide')}><Icon name="help" size={22} /></button>
        <button className="bell" aria-label="Profilo e uscita" onClick={() => setTab('class')}><Icon name="user" size={22} /></button>
      </header>
      <div className="scroll"><main className="main">
        <InstallHint />
        {!isHome && <h1 className="page-title">{title}</h1>}
        {tab === 'requests' && <ParentRequests ctx={ctx} />}
        {tab === 'manage' && <TeacherRequests ctx={ctx} />}
        {tab === 'calendar' && <Calendar ctx={ctx} />}
        {tab === 'assistant' && <Assistant ctx={ctx} />}
        {tab === 'questions' && <StaffAssistant ctx={ctx} />}
        {tab === 'staff' && <StaffChat ctx={ctx} />}
        {tab === 'news' && <Announcements ctx={ctx} />}
        {tab === 'class' && roles.has('admin') && <><div className="section-label">Supervisione</div><Supervisor ctx={ctx} /></>}
        {tab === 'class' && (roles.has('teacher') || roles.has('admin')) && <><div className="section-label">Classe</div><ClassAdmin ctx={ctx} /></>}
        {tab === 'class' && (
          <section className="card">
            <h2>Il mio account</h2>
            <div className="sub">Entri come <b>{ctx.email}</b>. L'accesso resta attivo su questo telefono finché non esci.</div>
            <div className="row wrap">
              <button className="btn" onClick={() => setSheet('guide')}>Come funziona</button>
              <button className="btn" onClick={() => setSheet('privacy')}>Privacy</button>
              <button className="btn no" onClick={() => supabase.auth.signOut()}>Esci</button>
            </div>
          </section>
        )}
        {tab === 'class' && !staffRole && <ChangePassword />}
      </main></div>
      {sheet === 'guide' && <Guide roles={roles} email={ctx.email} onClose={closeSheet} onPrivacy={() => setSheet('privacy')} />}
      {sheet === 'privacy' && <Privacy onClose={closeSheet} />}
      <nav className={"bottom-nav" + (tabs.length > 5 ? " many" : "")} aria-label="Sezioni" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map((t) => (
          <button key={t.id} aria-current={t.id === tab ? 'page' : undefined} className={t.id === tab ? 'sel' : ''} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} size={24} />{t.label}
          </button>
        ))}
      </nav>
    </div>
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
