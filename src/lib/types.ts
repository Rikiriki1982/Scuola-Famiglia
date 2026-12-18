export type Role = 'teacher' | 'rep' | 'parent' | 'admin';
export type RequestKind = 'presenza' | 'gita' | 'sondaggio' | 'info' | 'avviso' | 'personalizzato';
export type RequestStatus = 'draft' | 'published' | 'closed' | 'cancelled';

export interface Child { id: string; class_id: string; first_name: string; last_initial: string }
export interface Option { id: string; request_id: string; label: string; position: number }
export interface Req {
  id: string; class_id: string; created_by: string; kind: RequestKind; title: string; description: string;
  event_date: string | null; event_time: string | null; deadline: string | null;
  require_both_guardians: boolean; status: RequestStatus; reopened: boolean; created_at: string;
  attachment_path: string | null; attachment_name: string | null;
  request_options: Option[];
}
export interface Resp {
  id: string; request_id: string; child_id: string; user_id: string;
  option_id: string | null; text_answer: string | null;
}
export interface CalEvent {
  id: string; class_id: string | null; request_id: string | null; title: string; details: string;
  starts_on: string; ends_on: string | null; event_time: string | null; cancelled: boolean;
}
export interface Announcement {
  id: string; class_id: string; author_id: string; title: string; body: string;
  on_behalf_of_teacher: boolean; created_at: string;
  attachment_path: string | null; attachment_name: string | null;
}
export interface Question {
  id: string; class_id: string; asked_by: string; body: string; ai_answer: string | null; ai_source: string | null;
  status: 'answered_by_ai' | 'escalated' | 'answered'; escalation_reason: string | null;
  teacher_answer: string | null; created_at: string; answered_at: string | null;
}
export interface Ctx {
  userId: string;
  email: string;
  classId: string;
  className: string;
  schoolId: string;
  roles: Set<Role>;
  myChildren: Child[];
  names: Map<string, string>;
  refreshClass: () => void;
  /** Può istruire l'assistente (staff o permesso dato dal supervisore) */
  canTeach?: boolean;
  /** Solo supervisore: guarda l'app come genitore o rappresentante (sola lettura) */
  /** Anteprima del supervisore: nessuna risposta possibile */
  readOnly?: boolean;
  previewAs?: (r: Preview | null) => void;
}

export const KIND_LABEL: Record<RequestKind, string> = {
  presenza: 'Presenza',
  gita: 'Gita · autorizzazione',
  sondaggio: 'Sondaggio',
  info: 'Raccolta informazioni',
  avviso: 'Avviso',
  personalizzato: 'Modulo personalizzato',
};

export const DEFAULT_OPTIONS: Record<RequestKind, string[]> = {
  presenza: ['Sì', 'No', 'Non so ancora'],
  gita: ['Autorizzo', 'Non autorizzo'],
  sondaggio: ['Opzione 1', 'Opzione 2'],
  info: [],
  avviso: ['Presa visione'],
  personalizzato: ['Sì', 'No'],
};

/** Vista del supervisore: un ruolo con dati di esempio, oppure una persona vera della classe (sola lettura) */
export type Preview =
  | { kind: 'role'; role: Role }
  | { kind: 'person'; userId: string; name: string; roles: Role[] };
