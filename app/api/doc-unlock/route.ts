import { NextRequest, NextResponse } from 'next/server';
import { getCaller, parseDoc, unlock, withinRate, type Caller } from '@/lib/doc-wallet';

// Unlocks a document with a plan, an earlier payment or one download from the
// balance. With no document, returns the balance.
export async function POST(req: NextRequest) {
  let caller: Caller;
  try {
    caller = await getCaller(req);
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!withinRate(req, 'doc-unlock', 120)) {
    return NextResponse.json({ error: 'Too many tries. Please wait a minute.' }, { status: 429 });
  }
  try {
    const { doc } = await req.json();
    return NextResponse.json(await unlock(caller, parseDoc(doc), true));
  } catch (err) {
    console.error('doc-unlock failed:', err);
    return NextResponse.json({ error: 'Could not check your downloads.' }, { status: 500 });
  }
}
