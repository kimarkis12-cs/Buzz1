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
    const { type, businessId, data } = await req.json();

    const brevoKey = Deno.env.get("BREVO_API_KEY");
    const brevoSender = Deno.env.get("BREVO_SENDER_EMAIL") || "noreply@buzzna.co";
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!brevoKey) {
      return new Response(
        JSON.stringify({ success: false, message: "Brevo not configured" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get business info
    const bizResp = await fetch(`${supabaseUrl}/rest/v1/businesses?id=eq.${businessId}&select=name,owner_email,owner_name,phone`, {
      headers: {
        apikey: supabaseServiceKey,
        Authorization: `Bearer ${supabaseServiceKey}`,
      },
    });
    const bizData = await bizResp.json();
    const business = bizData?.[0];

    if (!business) {
      return new Response(
        JSON.stringify({ error: "Business not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let subject = "";
    let htmlContent = "";

    switch (type) {
      case "low_stock": {
        const items = data?.items || [];
        subject = `Low Stock Alert — ${business.name}`;
        htmlContent = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px;">
            <h2 style="color: #d97706;">Low Stock Alert</h2>
            <p>The following products are at or below their reorder level:</p>
            <ul>${items.map((i: { name: string; stock: number; unit: string }) => `<li><strong>${i.name}</strong> — ${i.stock} ${i.unit} remaining</li>`).join("")}</ul>
            <p>Please restock to avoid stockouts.</p>
          </div>
        `;
        break;
      }
      case "till_closure": {
        subject = `Till Closure Report — ${business.name}`;
        htmlContent = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px;">
            <h2 style="color: #0f766e;">Till Closure Report</h2>
            <p><strong>Date:</strong> ${new Date().toLocaleDateString("en-KE")}</p>
            <p><strong>Revenue:</strong> KES ${(data?.revenue / 100).toLocaleString()}</p>
            <p><strong>Profit:</strong> KES ${(data?.profit / 100).toLocaleString()}</p>
            <p><strong>Expenses:</strong> KES ${(data?.expenses / 100).toLocaleString()}</p>
            <p><strong>Low Stock Items:</strong> ${data?.lowStockCount}</p>
            <p><strong>Spoilt Goods:</strong> ${data?.spoiltCount}</p>
            <p><strong>Unpaid Debts:</strong> KES ${(data?.totalDebt / 100).toLocaleString()}</p>
            ${data?.discrepancy ? `<p style="color: #dc2626;"><strong>Cash Discrepancy:</strong> KES ${(data.discrepancy / 100).toLocaleString()}</p>` : ""}
          </div>
        `;
        break;
      }
      case "overdue_debt": {
        const debtors = data?.debtors || [];
        subject = `Overdue Debt Alert — ${business.name}`;
        htmlContent = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px;">
            <h2 style="color: #dc2626;">Overdue Debts (7+ days)</h2>
            <p>The following customers have unpaid debts older than 7 days:</p>
            <ul>${debtors.map((d: { name: string; amount: number; days: number }) => `<li><strong>${d.name}</strong> — KES ${(d.amount / 100).toLocaleString()} (${d.days} days overdue)</li>`).join("")}</ul>
          </div>
        `;
        break;
      }
      default:
        return new Response(
          JSON.stringify({ error: "Unknown alert type" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
    }

    await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": brevoKey,
      },
      body: JSON.stringify({
        sender: { email: brevoSender, name: "BuzzNa D74" },
        to: [{ email: business.owner_email, name: business.owner_name }],
        subject,
        htmlContent,
      }),
    });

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
