// The Supabase project's public (publishable) settings. The anon key is meant to be public:
// the database rules in supabase/*.sql protect the data. Never put the service-role key here.
export const SUPABASE_PUBLIC = {
  url: import.meta.env.PUBLIC_SUPABASE_URL || "https://ormcvhuuzcxtvanstezh.supabase.co",
  anonKey: import.meta.env.PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_To4uo8Yq1vEx904Pb7zXPQ_UPHr35QR",
};
