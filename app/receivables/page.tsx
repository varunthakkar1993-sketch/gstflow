'use client';

import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../../lib/firebase';
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore';
import posthog from 'posthog-js';
import AppShell from '../components/AppShell';
import {
  AgeBucket, AGE_BUCKET_LABELS, ageBucket, daysOverdue, effectiveDueDate, formatDate,
  inr, outstandingOf, round2, whatsAppLink, toWhatsAppNumber,
} from '../../lib/payments';

interface OpenInvoice {
  id: string;
  invoiceNumber: string;
  date: string;
  dueDate: string;
  total: number;
  balance: number;
  late: number;
  bucket: AgeBucket;
}

interface ClientGroup {
  key: string;
  name: string;
  phone: string;
  email: string;
  balance: number;
  overdue: number;
  maxLate: number;
  invoices: OpenInvoice[];
}

const BUCKETS: AgeBucket[] = ['notdue', '0-30', '31-60', '61-90', '90+'];
const BUCKET_COLORS: Record<AgeBucket, string> = {
  notdue: '#2563eb', '0-30': '#d97706', '31-60': '#ea580c', '61-90': '#dc2626', '90+': '#991b1b',
};

export default function ReceivablesPage() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [groups, setGroups] = useState<ClientGroup[]>([]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<'all' | 'overdue'>('all');

  useEffect(() => {
    onAuthStateChanged(auth, async (user) => {
      if (!user) { window.location.href = '/login'; return; }
      try {
        const [invSnap, clientSnap, profileSnap] = await Promise.all([
          getDocs(query(collection(db, 'invoices'), where('userId', '==', user.uid))),
          getDocs(query(collection(db, 'clients'), where('userId', '==', user.uid))),
          getDoc(doc(db, 'profiles', user.uid)),
        ]);
        if (profileSnap.exists()) setProfile(profileSnap.data());

        const clients = new Map<string, any>();
        clientSnap.docs.forEach(d => {
          const c: any = d.data();
          if (c.name) clients.set(c.name.trim().toLowerCase(), c);
        });

        const map = new Map<string, ClientGroup>();
        invSnap.docs.forEach(d => {
          const inv: any = d.data();
          const balance = outstandingOf(inv);
          if (balance <= 0) return;
          const name = (inv.clientName || 'Unnamed client').trim();
          const key = name.toLowerCase();
          const late = daysOverdue(inv);
          const c = clients.get(key);
          let g = map.get(key);
          if (!g) {
            g = { key, name, phone: '', email: '', balance: 0, overdue: 0, maxLate: -Infinity, invoices: [] };
            map.set(key, g);
          }
          g.phone = g.phone || inv.clientPhone || c?.phone || '';
          g.email = g.email || inv.clientEmail || c?.email || '';
          g.balance = round2(g.balance + balance);
          if (late > 0) g.overdue = round2(g.overdue + balance);
          g.maxLate = Math.max(g.maxLate, late);
          g.invoices.push({
            id: d.id,
            invoiceNumber: inv.invoiceNumber || '—',
            date: inv.date || '',
            dueDate: effectiveDueDate(inv),
            total: inv.total || 0,
            balance,
            late,
            bucket: ageBucket(late),
          });
        });

        const list = Array.from(map.values());
        list.forEach(g => g.invoices.sort((a, b) => b.late - a.late));
        // Most overdue money first, then biggest balance.
        list.sort((a, b) => b.overdue - a.overdue || b.balance - a.balance);
        setGroups(list);
        posthog.capture('receivables_viewed', { clients: list.length, outstanding: round2(list.reduce((s, g) => s + g.balance, 0)) });
      } catch (err) {
        console.error(err);
      }
      setLoading(false);
    });
  }, []);

  const totals = useMemo(() => {
    const byBucket: Record<AgeBucket, number> = { notdue: 0, '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    let total = 0, overdue = 0, dueThisWeek = 0;
    groups.forEach(g => g.invoices.forEach(i => {
      byBucket[i.bucket] = round2(byBucket[i.bucket] + i.balance);
      total += i.balance;
      if (i.late > 0) overdue += i.balance;
      if (i.late <= 0 && i.late >= -7) dueThisWeek += i.balance;
    }));
    return { byBucket, total: round2(total), overdue: round2(overdue), dueThisWeek: round2(dueThisWeek) };
  }, [groups]);

  const reminderText = (g: ClientGroup) => {
    const biz = profile?.businessName || 'us';
    const lines = g.invoices.map(i =>
      `• ${i.invoiceNumber}: ${inr(i.balance)} ${i.late > 0 ? `(due ${formatDate(i.dueDate)}, ${i.late} day${i.late !== 1 ? 's' : ''} overdue)` : `(due ${formatDate(i.dueDate)})`}`
    ).join('\n');
    const upi = profile?.upiId ? `\n\nYou can pay by UPI to ${profile.upiId}.` : '';
    return `Hi ${g.name}, a gentle reminder from ${biz}. The following ${g.invoices.length === 1 ? 'invoice is' : 'invoices are'} pending:\n\n${lines}\n\nTotal: ${inr(g.balance)}${upi}\n\nPlease ignore if already paid. Thank you!`;
  };

  const remind = (g: ClientGroup) => {
    posthog.capture('receivables_reminder_whatsapped', { invoices: g.invoices.length, balance: g.balance, has_phone: !!toWhatsAppNumber(g.phone) });
    window.open(whatsAppLink(g.phone, reminderText(g)), '_blank');
  };

  const shown = filter === 'overdue' ? groups.filter(g => g.overdue > 0) : groups;

  return (
    <AppShell active="/receivables">
      <style>{`
        .rh h2 { font-family: 'Lora', serif; font-size: 26px; color: #0f1f5c; font-weight: 600; }
        .rh p { color: #6b7280; font-size: 14px; margin-top: 4px; }
        .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin: 24px 0 18px; }
        .stat { background: #fff; border: 1px solid #e5e9f5; border-radius: 12px; padding: 18px 20px; }
        .stat-label { font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.6px; font-weight: 600; }
        .stat-value { font-family: 'Lora', serif; font-size: 24px; font-weight: 700; margin-top: 6px; color: #0f1f5c; }
        .ageing { background: #fff; border: 1px solid #e5e9f5; border-radius: 12px; padding: 16px 20px; margin-bottom: 18px; }
        .bar { display: flex; height: 10px; border-radius: 6px; overflow: hidden; background: #f3f4f6; margin: 10px 0 12px; }
        .legend { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 12.5px; color: #374151; }
        .dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; }
        .filters { display: flex; gap: 8px; margin-bottom: 12px; }
        .chip { padding: 7px 14px; border-radius: 20px; border: 1.5px solid #e5e9f5; background: #fff; font-size: 13px; cursor: pointer; font-family: inherit; color: #374151; }
        .chip.on { background: #0f1f5c; border-color: #0f1f5c; color: #fff; }
        .client { background: #fff; border: 1px solid #e5e9f5; border-radius: 12px; margin-bottom: 10px; overflow: hidden; }
        .client-row { display: flex; align-items: center; gap: 14px; padding: 16px 20px; cursor: pointer; }
        .client-name { font-weight: 600; color: #111827; font-size: 15px; }
        .client-sub { font-size: 12.5px; color: #6b7280; margin-top: 3px; }
        .client-amt { margin-left: auto; text-align: right; }
        .client-amt .big { font-weight: 700; color: #0f1f5c; font-size: 16px; }
        .wa-btn { background: #16a34a; color: #fff; border: none; border-radius: 8px; padding: 9px 14px; font-size: 13px; font-weight: 500; cursor: pointer; font-family: inherit; white-space: nowrap; }
        .wa-btn:hover { background: #15803d; }
        .inv-list { border-top: 1px solid #f0f4ff; }
        .inv-line { display: flex; align-items: center; gap: 12px; padding: 11px 20px; font-size: 13.5px; border-bottom: 1px solid #f9fafb; text-decoration: none; color: #374151; }
        .inv-line:hover { background: #f8faff; }
        .tag { font-size: 11.5px; padding: 3px 9px; border-radius: 12px; font-weight: 500; }
        .empty { background: #fff; border: 1px dashed #cbd5e1; border-radius: 12px; padding: 40px; text-align: center; color: #6b7280; }
        @media (max-width: 768px) {
          .stats { grid-template-columns: 1fr; }
          .client-row { flex-wrap: wrap; }
          .client-amt { margin-left: 0; text-align: left; }
        }
      `}</style>

      <div className="rh">
        <h2>Who owes me</h2>
        <p>Every unpaid invoice, grouped by client. Send a WhatsApp reminder in one tap.</p>
      </div>

      {loading ? (
        <p style={{ marginTop: 30, color: '#6b7280' }}>Loading…</p>
      ) : groups.length === 0 ? (
        <div className="empty" style={{ marginTop: 24 }}>
          Nobody owes you anything right now. 🎉<br />
          <a href="/editor" style={{ color: '#2563eb' }}>Create an invoice</a>
        </div>
      ) : (
        <>
          <div className="stats">
            <div className="stat"><div className="stat-label">Total to collect</div><div className="stat-value">{inr(totals.total)}</div></div>
            <div className="stat"><div className="stat-label">Overdue</div><div className="stat-value" style={{ color: '#dc2626' }}>{inr(totals.overdue)}</div></div>
            <div className="stat"><div className="stat-label">Due in next 7 days</div><div className="stat-value">{inr(totals.dueThisWeek)}</div></div>
          </div>

          <div className="ageing">
            <div className="stat-label">Ageing</div>
            <div className="bar">
              {BUCKETS.map(b => totals.byBucket[b] > 0 && (
                <div key={b} style={{ width: `${(totals.byBucket[b] / totals.total) * 100}%`, background: BUCKET_COLORS[b] }} />
              ))}
            </div>
            <div className="legend">
              {BUCKETS.map(b => (
                <span key={b}><span className="dot" style={{ background: BUCKET_COLORS[b] }} />{AGE_BUCKET_LABELS[b]}: <b>{inr(totals.byBucket[b])}</b></span>
              ))}
            </div>
          </div>

          <div className="filters">
            <button className={`chip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>All ({groups.length})</button>
            <button className={`chip ${filter === 'overdue' ? 'on' : ''}`} onClick={() => setFilter('overdue')}>Overdue only ({groups.filter(g => g.overdue > 0).length})</button>
          </div>

          {shown.map(g => (
            <div className="client" key={g.key}>
              <div className="client-row" onClick={() => setOpen(o => ({ ...o, [g.key]: !o[g.key] }))}>
                <div>
                  <div className="client-name">{open[g.key] ? '▾' : '▸'} {g.name}</div>
                  <div className="client-sub">
                    {g.invoices.length} invoice{g.invoices.length !== 1 ? 's' : ''}
                    {g.maxLate > 0 ? ` · oldest ${g.maxLate} day${g.maxLate !== 1 ? 's' : ''} overdue` : ' · nothing overdue yet'}
                    {!toWhatsAppNumber(g.phone) && ' · no WhatsApp number saved'}
                  </div>
                </div>
                <div className="client-amt">
                  <div className="big">{inr(g.balance)}</div>
                  {g.overdue > 0 && <div className="client-sub" style={{ color: '#dc2626' }}>{inr(g.overdue)} overdue</div>}
                </div>
                <button className="wa-btn" onClick={e => { e.stopPropagation(); remind(g); }}>Remind on WhatsApp</button>
              </div>
              {open[g.key] && (
                <div className="inv-list">
                  {g.invoices.map(i => (
                    <a key={i.id} href={`/invoice/${i.id}`} className="inv-line">
                      <span style={{ fontWeight: 500, minWidth: 90 }}>{i.invoiceNumber}</span>
                      <span style={{ color: '#6b7280' }}>Due {formatDate(i.dueDate)}</span>
                      <span className="tag" style={{ background: `${BUCKET_COLORS[i.bucket]}18`, color: BUCKET_COLORS[i.bucket] }}>
                        {i.late > 0 ? `${i.late}d late` : i.late === 0 ? 'Due today' : `in ${-i.late}d`}
                      </span>
                      <span style={{ marginLeft: 'auto', fontWeight: 600 }}>{inr(i.balance)}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </AppShell>
  );
}
