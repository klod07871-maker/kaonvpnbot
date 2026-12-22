export const PLANS = {
  "1m": { title: "1 месяц", price: 200, days: 30, style: "primary" },
  "3m": { title: "3 месяца", price: 550, days: 90, style: "danger" },
  "6m": { title: "6 месяцев", price: 1050, days: 180, style: "primary" },
  "12m": { title: "12 месяцев", price: 1950, days: 365, style: "success" },
};

const BTN = {
  profile: "👤 Мой профиль", buy: "🛒 Купить ключ", keys: "🔑 Мои ключи", trial: "🎁 Пробный период",
  referral: "🤝 Пригласить друга", partners: "🌟 Партнёрская программа", support: "🆘 Поддержка",
  help: "📖 Как подключить?", menu: "🏠 Главное меню",
};

const mainMenu = {
  keyboard: [
    [{ text: BTN.profile }, { text: BTN.keys }],
    [{ text: BTN.buy, style: "primary" }],
    [{ text: BTN.trial, style: "success" }],
    [{ text: BTN.referral }, { text: BTN.partners }],
    [{ text: BTN.help }, { text: BTN.support, style: "danger" }],
  ],
  resize_keyboard: true,
  input_field_placeholder: "Выберите действие Kaon VPN…",
};

const inline = (rows) => ({ inline_keyboard: rows });
const plansKeyboard = inline([
  ...Object.entries(PLANS).map(([id, p]) => [{ text: `${p.title} · ${p.price} ₽`, callback_data: `plan:${id}`, style: p.style }]),
  [{ text: "↩️ В меню", callback_data: "nav:menu" }],
]);
const orderKeyboard = (id) => inline([[
  { text: "✅ Подтвердить оплату", callback_data: `order:paid:${id}`, style: "success" },
  { text: "❌ Отклонить", callback_data: `order:reject:${id}`, style: "danger" },
]]);

const SCHEMES = ["http", "https", "vless", "vmess", "trojan", "ss", "hysteria2", "tuic"];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fullName = (u) => [u.first_name, u.last_name].filter(Boolean).join(" ");
const date = (iso) => new Date(iso).toISOString().slice(0, 10).split("-").reverse().join(".");

export async function handleUpdate(update, { db, tg, cfg }) {
  const send = (chat_id, text, reply_markup) =>
    tg("sendMessage", { chat_id, text, parse_mode: "HTML", ...(reply_markup && { reply_markup }) });
  const toAdmins = async (text, markup) => {
    let delivered = false;
    for (const id of cfg.adminIds) {
      try { await send(id, text, markup); delivered = true; } catch (e) { console.error(e.message); }
    }
    return delivered;
  };

  async function home(chat, from) {
    await db.upsertUser(from);
    await send(chat,
      `💜 <b>Добро пожаловать в Kaon VPN, ${esc(from.first_name || "друг")}!</b>\n\n` +
      "Твоя свобода в интернете начинается здесь. Выбирай подходящий тариф, получай ссылку подписки и добавляй её в HAPP или другой совместимый VPN-клиент.\n\n" +
      "⚡ Быстрое подключение\n🛡️ Защита соединения\n🌍 Удобное управление подпиской\n\n👇 <b>Выбери нужный раздел в меню:</b>",
      mainMenu);
  }

  async function trial(chat, userId) {
    if (cfg.trialDays <= 0) return send(chat, "🎁 Пробный период сейчас отключён. Следи за новостями Kaon VPN.");
    if (!cfg.adminIds.length) return send(chat, "Бот ещё настраивается: администратор пока не подключён.");
    if (!(await db.claimTrial(userId))) return send(chat, "Пробный период уже был активирован для этого аккаунта.");
    const id = await db.createOrder({ user_id: userId, plan_id: "trial", plan_title: "Пробный период", amount: 0, days: cfg.trialDays });
    await send(chat, `🎁 <b>Заявка на пробный период создана!</b>\n\nСрок: ${cfg.trialDays} дней. Администратор проверит заявку и выдаст ссылку.`);
    await toAdmins(
      `🎁 <b>Запрос пробного периода №${id}</b>\nПользователь: <code>${userId}</code>\nСрок: ${cfg.trialDays} дней\n\nПроверь заявку и добавь ссылку командой /addkey.`,
      orderKeyboard(id));
  }

  async function callback(q) {
    const data = q.data || "";
    const chat = q.message?.chat.id ?? q.from.id;
    const answer = (text, show_alert = false) =>
      tg("answerCallbackQuery", { callback_query_id: q.id, ...(text && { text, show_alert }) });

    if (data === "nav:buy") {
      await send(chat, "🛒 <b>Выбери срок подписки Kaon VPN:</b>", plansKeyboard);
      return answer();
    }
    if (data === "nav:trial") { await trial(chat, q.from.id); return answer(); }
    if (data === "nav:menu") { await home(chat, q.from); return answer(); }

    if (data.startsWith("plan:")) {
      if (!cfg.adminIds.length) return answer("Бот ещё не настроен: администратор не указан.", true);
      const planId = data.slice(5);
      const plan = Object.hasOwn(PLANS, planId) && PLANS[planId];
      if (!plan) return answer("Тариф не найден", true);
      await db.upsertUser(q.from);
      const id = await db.createOrder({ user_id: q.from.id, plan_id: planId, plan_title: plan.title, amount: plan.price, days: plan.days });
      await send(chat,
        `✅ <b>Заявка №${id} создана!</b>\n\nТариф: <b>${plan.title}</b>\nСумма: <b>${plan.price} ₽</b>\n\n${esc(cfg.payment)}\n\n` +
        "После оплаты дождись подтверждения администратора. Затем ссылка появится в разделе «Мои ключи».");
      await toAdmins(
        `🧾 <b>Новая заявка Kaon VPN №${id}</b>\n\nПользователь: ${esc(fullName(q.from))}\n` +
        `Username: ${esc(q.from.username ? "@" + q.from.username : "не указан")}\nID: <code>${q.from.id}</code>\n` +
        `Тариф: <b>${plan.title}</b>\nСумма: <b>${plan.price} ₽</b>\nСрок: ${plan.days} дней`,
        orderKeyboard(id));
      return answer("Заявка отправлена");
    }

    const m = data.match(/^order:(paid|reject):(\d+)$/);
    if (!m) return answer();
    if (!cfg.adminIds.includes(q.from.id)) return answer("Недостаточно прав", true);
    const id = Number(m[2]);
    const order = await db.getOrder(id);
    if (!order) return answer("Заявка не найдена", true);
    const paid = m[1] === "paid";
    await db.setOrderStatus(id, paid ? "paid" : "rejected");
    if (q.message) await tg("editMessageReplyMarkup", { chat_id: chat, message_id: q.message.message_id });
    if (!paid) {
      await send(order.user_id, `❌ Заявка №${id} отклонена. Если это ошибка, напиши в поддержку Kaon VPN.`);
      return answer("Заявка отклонена");
    }
    const isTrial = order.plan_id === "trial";
    await send(chat,
      `✅ Заявка №${id} одобрена. ${isTrial ? "Выдайте пробную ссылку" : "Выдайте ссылку после проверки оплаты"}:\n` +
      `<code>/addkey ${order.user_id} ${order.plan_id} ${order.days} ССЫЛКА</code>`);
    await send(order.user_id, isTrial
      ? `🎁 Пробный период по заявке №${id} одобрен!\n\nАдминистратор готовит ссылку. Она появится в разделе «Мои ключи».`
      : `✅ Оплата по заявке №${id} подтверждена!\n\nАдминистратор готовит ссылку подписки. Она появится в разделе «Мои ключи».`);
    return answer("Оплата подтверждена");
  }

  async function adminCommand(cmd, chat, text) {
    const parts = text.trim().split(/\s+/);
    if (cmd === "addkey") {
      if (parts.length < 5)
        return send(chat, "Формат команды:\n<code>/addkey USER_ID PLAN_ID DAYS URL</code>\n\nПример: <code>/addkey 123456789 1m 30 https://example.com/sub/abc</code>\nДля пробного периода используй PLAN_ID <code>trial</code>.");
      const [, rawUser, planId, rawDays] = parts;
      const url = parts.slice(4).join(" ");
      if (!/^\d+$/.test(rawUser) || !/^\d+$/.test(rawDays)) return send(chat, "USER_ID и DAYS должны быть числами.");
      const userId = Number(rawUser), days = Number(rawDays);
      if (days < 1 || days > 3650) return send(chat, "Срок должен быть от 1 до 3650 дней.");
      const scheme = url.match(/^([a-z][a-z0-9+.-]*):/i)?.[1].toLowerCase();
      if (!SCHEMES.includes(scheme) || (scheme.startsWith("http") && !/^https?:\/\/[^/]/i.test(url)))
        return send(chat, "Ссылка имеет неподдерживаемый формат. Проверь URL и повтори команду.");
      const title = PLANS[planId]?.title ?? (planId === "trial" ? "Пробный период" : planId);
      if (!(await db.getUser(userId))) return send(chat, "Пользователь не найден в базе бота. Сначала он должен нажать /start.");
      const subId = await db.addSubscription(userId, title, url, days);
      try {
        await send(userId, `🎉 <b>Твоя ссылка Kaon VPN готова!</b>\n\nТариф: <b>${esc(title)}</b>\nСрок: <b>${days} дней</b>\n\nОткрой раздел «Мои ключи», скопируй ссылку и добавь её в HAPP или другой совместимый клиент.`);
      } catch (e) {
        return send(chat, `Ссылка сохранена (ID ${subId}), но уведомить пользователя не удалось: ${esc(e.message)}`);
      }
      return send(chat, `✅ Ссылка добавлена пользователю <code>${userId}</code>. ID подписки: <b>${subId}</b>.`);
    }
    if (cmd === "orders") {
      const rows = await db.pendingOrders();
      if (!rows.length) return send(chat, "📭 Нет ожидающих заявок.");
      return send(chat, ["🧾 <b>ОЖИДАЮЩИЕ ЗАЯВКИ</b>", ...rows.map((r) =>
        `\n№${r.id} · ${esc(r.plan_title)} · ${r.amount} ₽\nПользователь: <code>${r.user_id}</code> · ${r.days} дн.`)].join("\n"));
    }
    if (cmd === "stats") {
      const s = await db.stats();
      return send(chat, `📊 <b>СТАТИСТИКА KAON VPN</b>\n\n👥 Пользователей: <b>${s.users}</b>\n🔑 Выдано ссылок: <b>${s.keys}</b>\n🧾 Ожидают обработки: <b>${s.pending}</b>`);
    }
    const m = text.match(/^\S+\s+(\d+)\s+([\s\S]+)$/);
    if (!m) return send(chat, "Формат: <code>/reply USER_ID текст ответа</code>");
    try {
      await send(Number(m[1]), `💬 <b>Ответ поддержки Kaon VPN</b>\n\n${esc(m[2])}`);
      return send(chat, "✅ Ответ отправлен.");
    } catch (e) {
      return send(chat, `Не удалось отправить ответ: ${esc(e.message)}`);
    }
  }

  if (update.callback_query) return callback(update.callback_query);
  const msg = update.message;
  if (!msg?.from) return;
  const { from } = msg;
  const chat = msg.chat.id;
  const text = msg.text || "";
  const cmd = text.match(/^\/(\w+)(?:@\w+)?(?=\s|$)/)?.[1];

  if (["addkey", "orders", "stats", "reply"].includes(cmd)) {
    if (cfg.adminIds.includes(from.id)) await adminCommand(cmd, chat, text);
    return;
  }
  if (cmd === "start") {
    const ref = Number(text.match(/\sref_(\d+)$/)?.[1]);
    await db.setSupport(from.id, false);
    await db.upsertUser(from, ref && ref !== from.id ? ref : null);
    return home(chat, from);
  }
  if (cmd === "menu" || text === BTN.menu) { await db.setSupport(from.id, false); return home(chat, from); }
  if (cmd === "profile" || text === BTN.profile) {
    const user = await db.getUser(from.id);
    const [subs, refs] = [await db.subscriptions(from.id), await db.countReferrals(from.id)];
    return send(chat,
      `👤 <b>ТВОЙ ПРОФИЛЬ KAON VPN</b>\n\n🆔 ID: <code>${from.id}</code>\n💬 Имя: ${esc(fullName(from))}\n` +
      `📅 С нами с: ${user ? date(user.created_at) : "сегодня"}\n🔑 Активных подписок: <b>${subs.length}</b>\n👥 Приглашено друзей: <b>${refs}</b>\n\nДанные профиля обновляются автоматически.`,
      mainMenu);
  }
  if (cmd === "buy" || text === BTN.buy)
    return send(chat, "🛒 <b>ПОДКЛЮЧЕНИЕ KAON VPN</b>\n\nВыбери срок подписки. После оформления заявки администратор подтвердит оплату и добавит твою ссылку в раздел «Мои ключи».", plansKeyboard);
  if (cmd === "keys" || text === BTN.keys) {
    const subs = await db.subscriptions(from.id);
    if (!subs.length)
      return send(chat, "🔑 <b>У тебя пока нет активных ключей.</b>\n\nМожно выбрать тариф или запросить пробный период.", inline([
        [{ text: "🛒 Выбрать тариф", callback_data: "nav:buy", style: "primary" }],
        ...(cfg.trialDays > 0 ? [[{ text: "🎁 Запросить пробный период", callback_data: "nav:trial", style: "success" }]] : []),
      ]));
    for (const s of subs) {
      await send(chat,
        `🔐 <b>${esc(s.plan_title)}</b>\nСтатус: 🟢 активна\nДействует до: <b>${date(s.expires_at)}</b>\n\nСсылка подписки (нажми и удерживай, чтобы скопировать):\n<code>${esc(s.subscription_url)}</code>`,
        /^https?:/i.test(s.subscription_url) ? inline([[{ text: "🔗 Открыть ссылку", url: s.subscription_url }]]) : undefined);
    }
    return send(chat, "💜 Для управления подпиской используй меню Kaon VPN.", mainMenu);
  }
  if (text === BTN.trial) { await db.upsertUser(from); return trial(chat, from.id); }
  if (text === BTN.referral || text === BTN.partners) {
    const me = await tg("getMe", {});
    const refs = await db.countReferrals(from.id);
    return send(chat,
      "🤝 <b>ПРИГЛАШАЙ ДРУЗЕЙ В KAON VPN</b>\n\nОтправь другу свою ссылку. Когда он впервые запустит бота по ней, он появится в статистике приглашений.\n\n" +
      `🔗 Твоя ссылка:\n<code>https://t.me/${me.username}?start=ref_${from.id}</code>\n\n👥 Приглашено: <b>${refs}</b>\n\nБонусы за приглашения можно подключить отдельно, когда определитесь с правилами программы.`);
  }
  if (cmd === "help" || text === BTN.help)
    return send(chat, "📖 <b>КАК ПОДКЛЮЧИТЬ KAON VPN</b>\n\n1. Открой раздел «Мои ключи» в боте.\n2. Скопируй свою ссылку подписки.\n3. Открой HAPP или другой совместимый VPN-клиент.\n4. Нажми «+» / «Добавить подписку» и вставь ссылку.\n5. Обнови подписку и подключись.\n\nНазвания пунктов меню могут немного отличаться в зависимости от приложения.");
  if (text === BTN.support) {
    await db.setSupport(from.id, true);
    return send(chat, "🆘 <b>Поддержка Kaon VPN</b>\n\nНапиши одним сообщением, что случилось. Мы передадим обращение администратору.\nЧтобы отменить, отправь /menu.");
  }
  if (await db.inSupport(from.id)) {
    if (!text) return send(chat, "Пожалуйста, отправь обращение текстом.");
    const ok = await toAdmins(
      `🆘 <b>Обращение в поддержку</b>\nОт: ${esc(fullName(from))} (${esc(from.username ? "@" + from.username : "не указан")})\nID: <code>${from.id}</code>\n\n${esc(text.trim())}\n\nОтветить: <code>/reply ${from.id} текст</code>`);
    await db.setSupport(from.id, false);
    return send(chat, ok
      ? "✅ Обращение отправлено. Мы ответим тебе здесь."
      : "Пока не удалось передать обращение администраторам. Попробуй позже или напиши в поддержку напрямую.", mainMenu);
  }
}
