// Envoi d'emails automatique via Resend (resend.com).
// L'app appelle /api/email ; cette fonction envoie réellement le message.
// Variables d'environnement requises :
//   RESEND_API_KEY  : clé fournie par Resend
//   MAIL_FROM       : expéditeur vérifié, ex. "Maison Épure <contact@ton-domaine.fr>"
//                     (au tout début, possible : "Maison Épure <onboarding@resend.dev>")
export default async (req) => {
  if (req.method !== "POST") {
    return new Response("Méthode non autorisée", { status: 405 });
  }
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM || "Maison Épure <onboarding@resend.dev>";
  if (!key) {
    return new Response(JSON.stringify({ error: "Service email non configuré" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
  try {
    const { to, subject, text, replyTo } = await req.json();
    if (!to || !subject) {
      return new Response(JSON.stringify({ error: "Destinataire et objet requis" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    const payload = {
      from,
      to: [to],
      subject,
      text: text || "",
    };
    if (replyTo) payload.reply_to = replyTo;

    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await r.text();
    return new Response(data, {
      status: r.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: "Erreur envoi : " + e.message }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }
};

export const config = { path: "/api/email" };
