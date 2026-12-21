import { createClient } from '@supabase/supabase-js'

// Deliberately separate from legacy attendance endpoints and other apps' browser sessions.
const url = import.meta.env.VITE_ATTENDANCE_SUPABASE_URL || 'https://lvpuwasdoexeajbrizqu.supabase.co'
const key = import.meta.env.VITE_ATTENDANCE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_yFax0M7hi46I-dK7V51SDw_xlLo6zLV'
export const attendanceAuth = createClient(url, key, {
  auth: { storageKey: 'smart-attendance-auth-v1', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})
