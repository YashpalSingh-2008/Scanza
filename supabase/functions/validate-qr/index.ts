// Supabase Edge Function: validate-qr
// Verifies table QR parameters against trusted PostgreSQL RPC validate_table_qr
// using only the caller's publishable/anon key (no service-role secret needed).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!supabaseUrl || !supabaseAnonKey) {
      return new Response(
        JSON.stringify({ valid: false, reason: 'server-misconfigured', message: 'Supabase environment variables are missing.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let slug = '';
    let tableNumber = '';
    let token: string | null = null;

    if (req.method === 'GET') {
      const url = new URL(req.url);
      slug = url.searchParams.get('slug') ?? '';
      tableNumber = url.searchParams.get('table') ?? '';
      token = url.searchParams.get('tkn');
    } else {
      const body = (await req.json()) as { slug?: string; tableNumber?: string; token?: string | null };
      slug = body.slug ?? '';
      tableNumber = body.tableNumber ?? '';
      token = body.token ?? null;
    }

    const client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await client.rpc('validate_table_qr', {
      p_restaurant_slug: slug,
      p_table_number: tableNumber,
      p_qr_token: token,
    });

    if (error) {
      return new Response(
        JSON.stringify({ valid: false, reason: 'validation-error', message: error.message }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected QR validation error';
    return new Response(
      JSON.stringify({ valid: false, reason: 'unexpected-error', message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
