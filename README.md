# Classe · comunicazioni scuola-famiglia

Web app che sostituisce i gruppi WhatsApp di classe: richieste e sondaggi strutturati,
calendario automatico, avvisi del rappresentante, chat maestre–rappresentante e domande
all'assistente.

- Frontend: React + Vite, pubblicato su Cloudflare Workers (file statici).
- Backend: Supabase (Postgres con Row Level Security, accesso con link via email, pg_cron).

## Avvio in locale

```bash
cp .env.example .env   # inserire URL e chiave pubblica del progetto Supabase
npm install
npm run dev
```

## Database

Le migrazioni sono in `supabase/migrations/`. Applicano tabelle, permessi per ruolo,
calendario automatico e chiusura delle richieste alla scadenza (ogni 10 minuti).

## Pubblicazione

```bash
npm run deploy   # build + wrangler deploy
```
