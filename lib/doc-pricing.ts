// Pay per download. Shared by the browser and the server, so it imports nothing.
//
// Making and previewing a document costs nothing; getting the finished invoice,
// quotation or receipt out (download, share or email) uses one download.
// An active monthly, yearly or lifetime plan never uses any.

export type DocProduct = 'single' | 'pack';

export const DOC_PRODUCTS: Record<DocProduct, { rupees: number; downloads: number }> = {
  single: { rupees: 10, downloads: 1 },
  pack: { rupees: 100, downloads: 20 },
};

export type DocType = 'invoice' | 'quotation' | 'receipt';

// What identifies a document, so the same one is never charged twice.
export type DocMeta = {
  type: DocType;
  id?: string; // Firestore id, for documents saved in an account
  number: string;
  seller: string;
  party: string; // customer or payer
  date: string;
  total: number;
};
