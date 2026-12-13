// Supabase Edge Function: invite-staff-email
// Optionally dispatches an onboarding email via Supabase Auth Admin invite
// (or returns a clear notice when Auth SMTP/service-role delivery is unconfigured).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse({
        delivered: false,
        reason:
          'Server service-role credentials are missing. The invitation record was saved in PostgreSQL and appears automatically once the staff user signs in.',
      });
    }

    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return jsonResponse({ error: 'Unauthorized session' }, 401);
    }

    const { inviteId, redirectTo } = (await req.json()) as {
      inviteId?: string;
      redirectTo?: string;
    };

    if (!inviteId) {
      return jsonResponse({ error: 'inviteId is required' }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: invite } = await adminClient
      .from('staff_invitations')
      .select('id, restaurant_id, email, full_name, role, status')
      .eq('id', inviteId)
      .maybeSingle();

    if (!invite || invite.status !== 'pending') {
      return jsonResponse({ error: 'Pending invitation not found' }, 404);
    }

    const { data: member } = await adminClient
      .from('restaurant_members')
      .select('role, status')
      .eq('restaurant_id', invite.restaurant_id)
      .eq('user_id', userData.user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (!member || !['owner', 'manager'].includes(member.role)) {
      return jsonResponse({ error: 'Only owners or managers can dispatch invitation emails' }, 403);
    }

    const { error: inviteEmailErr } = await adminClient.auth.admin.inviteUserByEmail(invite.email, {
      redirectTo: redirectTo || undefined,
      data: {
        full_name: invite.full_name,
        invited_role: invite.role,
      },
    });

    if (inviteEmailErr) {
      // If user already has an Auth account, inviteUserByEmail returns an already-registered error;
      // the pending invitation is still visible in their /onboarding or /account portal.
      return jsonResponse({
        delivered: false,
        existingAccount: /already/i.test(inviteEmailErr.message),
        reason: inviteEmailErr.message,
      });
    }

    return jsonResponse({ delivered: true, email: invite.email });
  } catch (err) {
    return jsonResponse(
      {
        delivered: false,
        reason: err instanceof Error ? err.message : 'Unable to send staff invite email',
      },
      500
    );
  }
});
