const sb = window.supabase.createClient(
  window.APP_CONFIG.SUPABASE_URL,
  window.APP_CONFIG.SUPABASE_ANON_KEY
);

async function getCurrentUserProfile() {
  const { data: { user }, error } = await sb.auth.getUser();
  if (error || !user) return null;

  const { data: profile } = await sb
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return profile || { id: user.id, full_name: user.email, role: "rm" };
}
