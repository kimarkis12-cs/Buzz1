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
    const event = await req.json();

    const paystackKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (event.event === "charge.success") {
      const { reference, metadata, amount, currency } = event.data;
      const businessId = metadata?.business_id;
      const plan = metadata?.plan || "monthly";

      if (!businessId) {
        return new Response(
          JSON.stringify({ error: "No business_id in metadata" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Generate activation key
      const activationKey = `BND74-${businessId.slice(0, 8).toUpperCase()}-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;

      // Update business with activation
      const updateResp = await fetch(`${supabaseUrl}/rest/v1/businesses?id=eq.${businessId}`, {
        method: "PATCH",
        headers: {
          apikey: supabaseServiceKey,
          Authorization: `Bearer ${supabaseServiceKey}`,
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          activated_at: new Date().toISOString(),
          activation_key: activationKey,
          plan: plan === "yearly" ? "yearly" : "paid",
        }),
      });

      if (!updateResp.ok) {
        console.error("Failed to update business:", await updateResp.text());
      }

      // Send confirmation email via Brevo
      const brevoKey = Deno.env.get("BREVO_API_KEY");
      if (brevoKey && metadata?.email) {
        await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-key": brevoKey,
          },
          body: JSON.stringify({
            sender: { email: "noreply@buzzna.co", name: "BuzzNa D74" },
            to: [{ email: metadata.email }],
            subject: "Payment Confirmed — BuzzNa D74 Activated",
            htmlContent: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px;">
                <h1 style="color: #0f766e;">Payment Confirmed!</h1>
                <p>Your ${plan} subscription has been activated.</p>
                <p><strong>Activation Key:</strong> ${activationKey}</p>
                <p>Reference: ${reference}</p>
                <p>Amount: ${currency} ${(amount / 100).toLocaleString()}</p>
                <p>Your account is now fully active. Thank you for choosing BuzzNa D74!</p>
              </div>
            `,
          }),
        });
      }
    }

    return new Response(
      JSON.stringify({ success: true }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
