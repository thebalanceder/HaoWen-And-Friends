// Email through Resend's HTTP API (no SDK). Server-only. Needs RESEND_API_KEY and EMAIL_FROM; without them the
// tracker shows "email not set up" (tracker.emailReady) and never calls this.
export async function sendEmail(to: string, subject: string, text: string): Promise<unknown> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) throw new Error("RESEND_API_KEY / EMAIL_FROM are not set");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text }),
  });
  if (!res.ok) throw new Error(`Resend failed: ${res.status}`);
  return res.json();
}
