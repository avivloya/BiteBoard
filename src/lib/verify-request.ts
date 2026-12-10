import { File } from 'expo-file-system';

import { supabase } from './social';

// Paid verification (migration 0025): after paying, people send a photo of their ID. It goes to a private bucket only
// Chompo can open, plus a request row that Chompo reviews (approve_verification / reject_verification in SQL).
export type VerifyRequest = { status: 'pending' | 'approved' | 'rejected'; created_at: string; id_photo: string | null };

/** The latest request from this account, or null. */
export async function latestRequest(): Promise<VerifyRequest | null> {
  if (!supabase) return null;
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) return null;
  const { data } = await supabase.from('verification_requests').select('status, created_at, id_photo').eq('user_id', s.session.user.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
  return (data as VerifyRequest | null) ?? null;
}

/** Uploads the ID photo privately and sends the request. */
export async function sendIdForReview(localUri: string, note?: string) {
  if (!supabase) throw new Error('Verification needs Chompo accounts, which aren\'t set up in this version.');
  const { data: s } = await supabase.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid || s.session?.user.is_anonymous) throw new Error('Sign in with Apple or Google first (Settings › Account), so we know which account to verify.');
  const path = `${uid}/id-${Date.now()}.jpg`;
  const { error: up } = await supabase.storage.from('verification-ids').upload(path, await new File(localUri).arrayBuffer(), { contentType: 'image/jpeg' });
  if (up) throw new Error(up.message);
  const { error } = await supabase.from('verification_requests').insert({ kind: 'paid', id_photo: path, note: note?.slice(0, 1000) || null });
  if (error) throw new Error(/pending|policy/i.test(error.message) ? 'You already sent a request. We\'ll answer in your Inbox within 7 days.' : error.message);
}
