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
    const { email, businessName, ownerName } = await req.json();

    if (!email || !businessName) {
      return new Response(
        JSON.stringify({ error: "Missing email or businessName" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const brevoKey = Deno.env.get("BREVO_API_KEY");
    const brevoSender = Deno.env.get("BREVO_SENDER_EMAIL") || "noreply@buzzna.co";

    const emailPayload = {
      sender: { email: brevoSender, name: "BuzzNa D74" },
      to: [{ email }],
      subject: `Welcome to BuzzNa D74 — ${businessName}`,
      htmlContent: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px;">
          <h1 style="color: #0f766e; font-size: 24px;">Welcome to BuzzNa D74, ${ownerName || "Business Owner"}!</h1>
          <p>Your business <strong>${businessName}</strong> has been registered.</p>
          <p>Your 14-day free trial has started. You can access all features during this period.</p>
          <h2 style="font-size: 18px; color: #333;">Next steps:</h2>
          <ol>
            <li>Add your products and set opening stock</li>
            <li>Set your daily sales target</li>
            <li>Configure M-Pesa paybill/till number in Settings</li>
            <li>Start selling through the POS terminal</li>
          </ol>
          <p>To activate your account after the trial, you'll receive an activation key from our team.</p>
          <p style="color: #666; font-size: 14px; margin-top: 32px;">BuzzNa D74 — Zero Attendance Operations for Kenyan MSMEs</p>
        </div>
      `,
    };

    if (brevoKey) {
      const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": brevoKey,
        },
        body: JSON.stringify(emailPayload),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        console.error("Brevo error:", errText);
      }
    } else {
      console.log("BREVO_API_KEY not set; skipping email send for", email);
    }

    return new Response(
      JSON.stringify({ success: true, message: "Welcome email processed" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
