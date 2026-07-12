import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    const { action, inviteId, businessId, email, role, userId } = await req.json();

    if (action === "accept") {
      // Accept invite: look up invite, create business_member, mark as accepted
      const inviteResp = await fetch(`${supabaseUrl}/rest/v1/invites?id=eq.${inviteId}&status=eq.pending`, {
        headers: {
          apikey: supabaseServiceKey,
          Authorization: `Bearer ${supabaseServiceKey}`,
        },
      });
      const invites = await inviteResp.json();
      const invite = invites?.[0];

      if (!invite) {
        return new Response(
          JSON.stringify({ error: "Invite not found or already accepted" }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Create business_member
      await fetch(`${supabaseUrl}/rest/v1/business_members`, {
        method: "POST",
        headers: {
          apikey: supabaseServiceKey,
          Authorization: `Bearer ${supabaseServiceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          business_id: invite.business_id,
          user_id: userId,
          role: invite.role,
        }),
      });

      // Mark invite as accepted
      await fetch(`${supabaseUrl}/rest/v1/invites?id=eq.${inviteId}`, {
        method: "PATCH",
        headers: {
          apikey: supabaseServiceKey,
          Authorization: `Bearer ${supabaseServiceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status: "accepted",
          accepted_by: userId,
          accepted_at: new Date().toISOString(),
        }),
      });

      return new Response(
        JSON.stringify({ success: true, message: "Invite accepted" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ error: "Unknown action" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
