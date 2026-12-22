import { getStore } from "@netlify/blobs";
import { handleUpdate } from "../lib/bot.mjs";
import { makeDb } from "../lib/db.mjs";
import { env, secret, setWebhook, tg } from "../lib/telegram.mjs";

export default async (req, context) => {
  // GET: подключить вебхук и проверить, что бот жив
  if (req.method === "GET") {
    try {
      await setWebhook(context.site.url);
      const me = await tg("getMe", {});
      return new Response(`OK: бот @${me.username} подключён`);
    } catch (e) {
      console.error(e.message);
      return new Response("Не получилось подключить бота, смотри логи функции", { status: 500 });
    }
  }
  if (req.headers.get("x-telegram-bot-api-secret-token") !== secret()) return new Response("forbidden", { status: 403 });

  const cfg = {
    adminIds: env("ADMIN_IDS").split(",").map((s) => s.trim()).filter((s) => /^\d+$/.test(s)).map(Number),
    payment: env("PAYMENT_INSTRUCTIONS") || "Оплата пока оформляется через поддержку. Напишите нам, чтобы получить реквизиты.",
    trialDays: Math.max(0, parseInt(env("TRIAL_DAYS") || "3", 10) || 0),
  };
  try {
    const db = makeDb(getStore({ name: "kaon-bot", consistency: "strong" }));
    await handleUpdate(await req.json(), { db, tg, cfg });
  } catch (e) {
    console.error(e); // отвечаем 200, чтобы Telegram не слал апдейт по кругу
  }
  return new Response("ok");
};

export const config = { path: "/telegram" };
