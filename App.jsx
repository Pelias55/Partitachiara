import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Bell,
  Building2,
  FileText,
  LogOut,
  ReceiptText,
  Upload,
  WalletCards
} from "lucide-react";
import { isConfigured, supabase } from "./supabaseClient";
import "./styles.css";

const currency = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0
});

const emptyProfile = {
  business_name: "",
  vat_number: "",
  address: "",
  regime: "Regime forfettario",
  ateco: "62.01.00",
  profitability: 67,
  substitute_tax: 15,
  inps_rate: 26.07
};

function isForfettario(profile) {
  return profile.regime.toLowerCase().includes("forfett");
}

function App() {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [active, setActive] = useState("dashboard");
  const [profile, setProfile] = useState(emptyProfile);
  const [invoices, setInvoices] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user) return;
    loadData();
  }, [session?.user?.id]);

  async function loadData() {
    const userId = session.user.id;
    const [profileRes, invoicesRes, expensesRes, noticesRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("invoices").select("*").eq("user_id", userId).order("date", { ascending: false }),
      supabase.from("expenses").select("*").eq("user_id", userId).order("date", { ascending: false }),
      supabase.from("notices").select("*").eq("user_id", userId).order("date", { ascending: false })
    ]);

    if (profileRes.data) setProfile(profileRes.data);
    else setProfile({ ...emptyProfile, user_id: userId });
    setInvoices(invoicesRes.data || []);
    setExpenses(expensesRes.data || []);
    setNotices(noticesRes.data || []);
  }

  async function signIn() {
    setMessage("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setMessage(error.message);
  }

  async function signUp() {
    setMessage("");
    const { error } = await supabase.auth.signUp({ email, password });
    if (error) setMessage(error.message);
    else setMessage("Account creato. Controlla l'email se Supabase richiede conferma.");
  }

  async function saveProfile(event) {
    event.preventDefault();
    const payload = { ...profile, user_id: session.user.id };
    const { data, error } = await supabase
      .from("profiles")
      .upsert(payload, { onConflict: "user_id" })
      .select()
      .single();
    if (!error) {
      setProfile(data);
      setMessage("Profilo salvato.");
    }
  }

  async function addInvoice(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount") || 0);
    const payload = {
      user_id: session.user.id,
      number: `FE-${new Date().getFullYear()}-${String(invoices.length + 1).padStart(3, "0")}`,
      client_name: form.get("client_name"),
      client_vat: form.get("client_vat"),
      description: form.get("description"),
      date: form.get("date"),
      due_date: form.get("due_date"),
      amount,
      status: form.get("status")
    };
    const { error } = await supabase.from("invoices").insert(payload);
    if (!error) {
      event.currentTarget.reset();
      loadData();
    }
  }

  async function addExpense(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    let filePath = "";

    if (file && file.size > 0) {
      filePath = `${session.user.id}/${Date.now()}-${file.name}`;
      await supabase.storage.from("documents").upload(filePath, file);
    }

    const payload = {
      user_id: session.user.id,
      vendor: form.get("vendor"),
      category: form.get("category"),
      usage: form.get("usage"),
      date: form.get("date"),
      amount: Number(form.get("amount") || 0),
      file_path: filePath,
      notes: form.get("notes")
    };
    const { error } = await supabase.from("expenses").insert(payload);
    if (!error) {
      event.currentTarget.reset();
      loadData();
    }
  }

  async function addNotice(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      user_id: session.user.id,
      type: form.get("type"),
      title: form.get("title"),
      body: form.get("body"),
      date: form.get("date"),
      unread: true
    };
    const { error } = await supabase.from("notices").insert(payload);
    if (!error) {
      event.currentTarget.reset();
      loadData();
    }
  }

  const totals = useMemo(() => {
    const paidRevenue = invoices
      .filter((invoice) => invoice.status === "Incassata")
      .reduce((sum, invoice) => sum + Number(invoice.amount || 0), 0);
    const businessExpenses = expenses
      .filter((expense) => expense.usage === "business" || expense.usage === "mixed")
      .reduce((sum, expense) => {
        const amount = Number(expense.amount || 0);
        return sum + (expense.usage === "mixed" ? amount * 0.5 : amount);
      }, 0);
    const deductedExpenses = isForfettario(profile) ? 0 : businessExpenses;
    const taxable = isForfettario(profile)
      ? paidRevenue * (Number(profile.profitability) / 100)
      : Math.max(0, paidRevenue - deductedExpenses);
    const incomeTax = taxable * (Number(profile.substitute_tax) / 100);
    const inps = taxable * (Number(profile.inps_rate) / 100);

    return {
      paidRevenue,
      expenseTotal: expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0),
      deductedExpenses,
      taxable,
      incomeTax,
      inps,
      taxTotal: incomeTax + inps
    };
  }, [invoices, expenses, profile]);

  if (loading) return <main className="centered">Caricamento...</main>;

  if (!isConfigured) {
    return (
      <main className="centered setup">
        <h1>Configura Supabase</h1>
        <p>Crea un file <code>.env</code> con <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code>.</p>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="auth">
        <section className="auth-panel">
          <h1>PartitaChiara</h1>
          <p>Accedi o crea un account per salvare dati, spese e documenti nel cloud.</p>
          <label>Email <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" /></label>
          <label>Password <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" /></label>
          <div className="actions">
            <button onClick={signIn}>Accedi</button>
            <button className="secondary" onClick={signUp}>Crea account</button>
          </div>
          {message && <p className="message">{message}</p>}
        </section>
      </main>
    );
  }

  return (
    <div className="app">
      <aside>
        <div className="brand"><Building2 /> <strong>PartitaChiara</strong></div>
        {[
          ["dashboard", "Dashboard", WalletCards],
          ["invoices", "Fatture", FileText],
          ["expenses", "Spese", ReceiptText],
          ["reports", "Report", Upload],
          ["notices", "Comunicazioni", Bell],
          ["profile", "Profilo", Building2]
        ].map(([key, label, Icon]) => (
          <button className={active === key ? "active" : ""} key={key} onClick={() => setActive(key)}>
            <Icon size={18} /> {label}
          </button>
        ))}
        <button onClick={() => supabase.auth.signOut()}><LogOut size={18} /> Esci</button>
      </aside>

      <main>
        <header>
          <div>
            <span>{profile.regime} - ATECO {profile.ateco}</span>
            <h1>{profile.business_name || "La tua azienda"}</h1>
          </div>
          <strong>{session.user.email}</strong>
        </header>

        {active === "dashboard" && (
          <section className="grid">
            <Metric label="Incassato" value={currency.format(totals.paidRevenue)} />
            <Metric label="Spese" value={currency.format(totals.expenseTotal)} />
            <Metric label="Spese dedotte" value={currency.format(totals.deductedExpenses)} />
            <Metric label="Tasse stimate" value={currency.format(totals.taxTotal)} />
            <Metric label="Imponibile" value={currency.format(totals.taxable)} />
            <Metric label="Fatture" value={invoices.length} />
          </section>
        )}

        {active === "profile" && (
          <form className="panel form-grid" onSubmit={saveProfile}>
            <Input label="Nome azienda" value={profile.business_name || ""} onChange={(v) => setProfile({ ...profile, business_name: v })} />
            <Input label="Partita IVA" value={profile.vat_number || ""} onChange={(v) => setProfile({ ...profile, vat_number: v })} />
            <Input label="Indirizzo" value={profile.address || ""} onChange={(v) => setProfile({ ...profile, address: v })} />
            <label>Regime
              <select value={profile.regime} onChange={(e) => setProfile({ ...profile, regime: e.target.value })}>
                <option>Regime forfettario</option>
                <option>Regime ordinario</option>
                <option>Regime semplificato</option>
              </select>
            </label>
            <Input label="ATECO" value={profile.ateco || ""} onChange={(v) => setProfile({ ...profile, ateco: v })} />
            <Input label="Coefficiente redditivita" type="number" value={profile.profitability} onChange={(v) => setProfile({ ...profile, profitability: Number(v) })} />
            <Input label="Imposta sostitutiva / IRPEF stimata" type="number" value={profile.substitute_tax} onChange={(v) => setProfile({ ...profile, substitute_tax: Number(v) })} />
            <Input label="Aliquota INPS" type="number" value={profile.inps_rate} onChange={(v) => setProfile({ ...profile, inps_rate: Number(v) })} />
            <button>Salva profilo</button>
          </form>
        )}

        {active === "invoices" && (
          <section className="panel">
            <h2>Fatture</h2>
            <form className="form-grid" onSubmit={addInvoice}>
              <input name="client_name" placeholder="Cliente" required />
              <input name="client_vat" placeholder="P.IVA / CF cliente" />
              <input name="description" placeholder="Descrizione" />
              <input name="date" type="date" required />
              <input name="due_date" type="date" />
              <input name="amount" type="number" placeholder="Importo" required />
              <select name="status"><option>Aperta</option><option>Incassata</option></select>
              <button>Aggiungi fattura</button>
            </form>
            <DataTable rows={invoices} columns={["number", "client_name", "date", "amount", "status"]} />
          </section>
        )}

        {active === "expenses" && (
          <section className="panel">
            <h2>Spese e documenti</h2>
            <form className="form-grid" onSubmit={addExpense}>
              <input name="vendor" placeholder="Fornitore" required />
              <select name="category">
                <option>Software</option>
                <option>INPS</option>
                <option>Sanitarie 730</option>
                <option>Formazione</option>
                <option>Altro</option>
              </select>
              <select name="usage">
                <option value="business">Partita IVA</option>
                <option value="personal-tax">730 / personale</option>
                <option value="mixed">Misto</option>
              </select>
              <input name="date" type="date" required />
              <input name="amount" type="number" placeholder="Importo" required />
              <input name="file" type="file" />
              <input name="notes" placeholder="Note" />
              <button>Carica spesa</button>
            </form>
            <DataTable rows={expenses} columns={["vendor", "category", "usage", "date", "amount", "file_path"]} />
          </section>
        )}

        {active === "reports" && (
          <section className="panel">
            <h2>Report</h2>
            <p>Nel forfettario le spese non riducono l'imponibile; in ordinario/semplificato le spese business vengono sottratte.</p>
            <DataTable rows={[
              { voce: "Incassato", valore: currency.format(totals.paidRevenue) },
              { voce: "Spese totali", valore: currency.format(totals.expenseTotal) },
              { voce: "Spese dedotte", valore: currency.format(totals.deductedExpenses) },
              { voce: "Imponibile", valore: currency.format(totals.taxable) },
              { voce: "Tasse stimate", valore: currency.format(totals.taxTotal) }
            ]} columns={["voce", "valore"]} />
          </section>
        )}

        {active === "notices" && (
          <section className="panel">
            <h2>Comunicazioni</h2>
            <form className="form-grid" onSubmit={addNotice}>
              <select name="type"><option>Scadenza fiscale</option><option>Agenzia Entrate</option><option>Commercialista</option></select>
              <input name="date" type="date" />
              <input name="title" placeholder="Oggetto" required />
              <input name="body" placeholder="Messaggio" />
              <button>Aggiungi</button>
            </form>
            <DataTable rows={notices} columns={["type", "date", "title", "body", "unread"]} />
          </section>
        )}
      </main>
    </div>
  );
}

function Metric({ label, value }) {
  return <article className="metric"><span>{label}</span><strong>{value}</strong></article>;
}

function Input({ label, value, onChange, type = "text" }) {
  return <label>{label}<input type={type} value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

function DataTable({ rows, columns }) {
  if (!rows.length) return <p className="empty">Nessun dato.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id || row.number || row.voce}>
              {columns.map((column) => <td key={column}>{String(row[column] ?? "")}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
