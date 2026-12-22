import { createHash } from "node:crypto";

export const env = (k) => (Netlify.env.get(k) || "").trim();
export const secret = () => createHash("sha256").update("hook:" + env("BOT_TOKEN")).digest("hex");

export async function tg(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${env("BOT_TOKEN")}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`${method}: ${data.description}`);
  return data.result;
}

export const setWebhook = (siteUrl) =>
  tg("setWebhook", {
    url: `${siteUrl.replace(/^http:/, "https:")}/telegram`,
    secret_token: secret(),
    allowed_updates: ["message", "callback_query"],
  });
