// Pay per download, browser side. Every screen that hands over a finished
// invoice, quotation or receipt calls unlockDoc() first and only goes ahead
// when it resolves to true. The pay step itself is app/components/DocPaywall.

import type { DocMeta } from './doc-pricing';

export type DocAction = 'download' | 'share' | 'email';
export type PayRequest = {
  doc: DocMeta | null; // null = buying a pack without a document
  action: DocAction;
  source: string;
  resolve: (unlocked: boolean) => void;
};
export type Balance = { unlocked: boolean; via: string | null; credits: number; pro: boolean };

const GUEST_KEY = 'paavti_guest_key';
const ORDERS_KEY = 'paavti_open_orders';
const ORDER_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const DRAFT_PREFIX = 'paavti_pay_draft_';

let handler: ((r: PayRequest) => void) | null = null;
export function setPayHandler(h: ((r: PayRequest) => void) | null) {
  handler = h;
}

function ask(doc: DocMeta | null, action: DocAction, source: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (!handler) {
      resolve(false);
      return;
    }
    handler({ doc, action, source, resolve });
  });
}

// True once the document is paid for (or covered by a plan). False if they closed the pay step.
export const unlockDoc = (doc: DocMeta, action: DocAction, source: string) => ask(doc, action, source);
// Opens the pay step to top up downloads.
export const buyDownloads = (source: string) => ask(null, 'download', source);

// Someone without an account is known by this random key. If storage is blocked
// it lasts for the page, which is long enough to pay and download.
let memoryKey = '';
function guestKey(create: boolean): string {
  try {
    const saved = localStorage.getItem(GUEST_KEY);
    if (saved) return saved;
  } catch {
    /* storage blocked */
  }
  if (memoryKey || !create) return memoryKey;
  memoryKey = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    localStorage.setItem(GUEST_KEY, memoryKey);
  } catch {
    /* storage blocked */
  }
  return memoryKey;
}

export async function currentUser() {
  const { auth } = await import('./firebase');
  await auth.authStateReady();
  return auth.currentUser;
}

export async function payApi<T>(path: string, body: unknown): Promise<T> {
  const user = await currentUser();
  const key = guestKey(!user);
  const res = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(key ? { 'x-paavti-guest': key } : {}),
      ...(user ? { Authorization: `Bearer ${await user.getIdToken()}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data as T;
}

// Orders opened in this browser and not yet known to be settled. On phones the
// tab can be closed while the UPI app is open, so they are checked again later.
type OpenOrder = { id: string; at: number };
function openOrders(): OpenOrder[] {
  try {
    const list = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]') as OpenOrder[];
    return list.filter((o) => Date.now() - o.at < ORDER_MAX_AGE_MS).slice(-5);
  } catch {
    return [];
  }
}
function saveOrders(list: OpenOrder[]) {
  try {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(list.slice(-5)));
  } catch {
    /* storage blocked */
  }
}
export function rememberOrder(id: string) {
  saveOrders([...openOrders(), { id, at: Date.now() }]);
}

type Checked = Balance & { orders: Record<string, string> };

// Reports orders to the server and unlocks the document if they paid for it.
export async function checkOrders(doc: DocMeta | null, extraId?: string): Promise<Checked> {
  const ids = [...new Set([...(extraId ? [extraId] : []), ...openOrders().map((o) => o.id).reverse()])].slice(0, 5);
  const res = await payApi<Checked>('/api/doc-verify', { orderIds: ids, doc });
  const settled = (id: string) => ['credited', 'already', 'invalid'].includes(res.orders[id]);
  saveOrders(openOrders().filter((o) => !settled(o.id)));
  return res;
}

// The balance, and the document if it is already covered. The guest key is made
// when someone first opens a payment, so without an account or a key there is
// nothing to look up, and the price can show at once.
export async function checkDoc(doc: DocMeta | null): Promise<Balance> {
  if (!guestKey(false) && !(await currentUser())) return { unlocked: false, via: null, credits: 0, pro: false };
  if (openOrders().length) return checkOrders(doc);
  return payApi<Balance>('/api/doc-unlock', { doc });
}

// Paying can reload the page on a phone, so the tools keep what was typed for
// this tab. sessionStorage: it holds names and amounts, and goes with the tab.
export function savePayDraft(tool: string, state: unknown) {
  try {
    sessionStorage.setItem(DRAFT_PREFIX + tool, JSON.stringify(state));
  } catch {
    /* storage blocked */
  }
}
export function readPayDraft<T>(tool: string): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_PREFIX + tool) || 'null') as T | null;
  } catch {
    return null;
  }
}

// Opens WhatsApp after an await. Browsers may block a new tab by then, so fall
// back to this one.
export function openWhatsApp(url: string) {
  const w = window.open(url, '_blank');
  if (w) w.opener = null;
  else window.location.href = url;
}
