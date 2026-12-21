import {demo} from './demo'
import { createClient } from '@supabase/supabase-js';

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://hnamxnevycyfpiiaxnel.supabase.co';
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_bp_hbXpLlW74jamKP7dmug_9mCoVFEy';

export const supabase = demo ? null : createClient(supabaseUrl, supabaseAnonKey);
