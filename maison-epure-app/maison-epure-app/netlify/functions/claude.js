// Proxy sécurisé vers l'API Anthropic.
// La clé API reste côté serveur (variable d'environnement ANTHROPIC_API_KEY),
// jamais exposée dans l'app. L'app appelle /api/claude, redirigé ici.
export default async (req) => {
  if (req.method !== "POST") {
    return new Response("Méthode non autorisée", { status: 405 });
  }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    return new Response(JSON.stringify({ error: "Clé API non configurée sur le serveur" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
  try {
    const body = await req.text();
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body,
    });
    const data = await r.text();
    return new Response(data, {
      status: r.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: "Erreur proxy : " + e.message }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }
};

export const config = { path: "/api/claude" };
