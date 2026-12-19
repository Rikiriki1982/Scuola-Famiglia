import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

// "Resta collegato": se è tolta la spunta, l'accesso vale solo finché il browser resta aperto
// (sessione in sessionStorage); altrimenti resta salvato sul dispositivo (localStorage).
export const REMEMBER = 'restaCollegato';
export const setRemember = (on: boolean) => localStorage.setItem(REMEMBER, on ? '1' : '0');
const pick = () => (localStorage.getItem(REMEMBER) === '0' ? sessionStorage : localStorage);
const storage = {
  getItem: (k: string) => pick().getItem(k),
  setItem: (k: string, v: string) => pick().setItem(k, v),
  removeItem: (k: string) => { localStorage.removeItem(k); sessionStorage.removeItem(k); },
};

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage },
});
