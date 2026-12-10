import { createClient } from '@supabase/supabase-js';

const parte1 = 'https://';
const parte2 = 'fiswdqfvgolglrlavojh';
const parte3 = '.supabase.co';

const supabaseUrl = parte1 + parte2 + parte3;
const supabaseKey = 'sb_publishable_qxz9exzmfCypAqtWII2_aQ_LyGuX2Mu';

export const supabase = createClient(supabaseUrl, supabaseKey);
