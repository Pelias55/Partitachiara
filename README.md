# PartitaChiara Supabase

Versione React + Supabase con login reale, database per utente e upload documenti.

## Setup

1. Crea un progetto su Supabase.
2. Vai in SQL Editor e lancia `supabase/schema.sql`.
3. Crea un file `.env` copiando `.env.example`.
4. Inserisci `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
5. Installa e avvia:

```bash
npm install
npm run dev
```

## Deploy

Su Vercel o Netlify imposta le variabili:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Build command:

```bash
npm run build
```

Publish directory:

```bash
dist
```

## Cosa include

- login email/password Supabase
- profilo fiscale per utente
- fatture salvate nel database
- spese con upload documento su Supabase Storage
- report automatico
- comunicazioni/notifiche salvate per utente
- calcolo diverso tra regime forfettario e ordinario/semplificato

Nota: non invia dichiarazioni e non si collega ancora ad Agenzia Entrate o SDI.
