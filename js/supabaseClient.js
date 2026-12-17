const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.APP_CONFIG || {};
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
window.sb = sb;

async function getCurrentUserAndProfile() {
  const { data: { user }, error } = await sb.auth.getUser();
  if (error || !user) return { user: null, profile: null };

  const { data: profile } = await sb
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  return {
    user,
    profile: profile || { id: user.id, full_name: user.email, role: "rm" }
  };
}
