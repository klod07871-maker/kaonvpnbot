const pad = (n) => String(n).padStart(8, "0");

export function makeDb(store) {
  const get = (key) => store.get(key, { type: "json" });
  const keys = async (prefix) => (await store.list({ prefix })).blobs.map((b) => b.key);

  // Следующий свободный номер: onlyIfNew не даёт двум запросам занять один и тот же
  async function insert(prefix, data) {
    const existing = await keys(prefix);
    let id = existing.reduce((m, k) => Math.max(m, Number(k.split("/").pop())), 0) + 1;
    while (!(await store.setJSON(prefix + pad(id), { ...data, id }, { onlyIfNew: true })).modified) id++;
    return id;
  }

  return {
    getUser: (id) => get(`user/${id}`),
    async upsertUser(from, referredBy = null) {
      const key = `user/${from.id}`;
      const old = await get(key);
      await store.setJSON(key, {
        user_id: from.id,
        referred_by: referredBy,
        created_at: new Date().toISOString(),
        ...old,
        username: from.username ?? null,
        first_name: from.first_name ?? "",
      });
      if (!old && referredBy) await store.setJSON(`ref/${referredBy}/${from.id}`, true);
    },
    countReferrals: async (id) => (await keys(`ref/${id}/`)).length,
    createOrder: (order) => insert("order/", { ...order, status: "pending" }),
    getOrder: (id) => get(`order/${pad(id)}`),
    async setOrderStatus(id, status) {
      const order = await get(`order/${pad(id)}`);
      await store.setJSON(`order/${pad(id)}`, { ...order, status });
    },
    async pendingOrders(limit = 20) {
      const all = await Promise.all((await keys("order/")).map(get));
      return all.filter((o) => o?.status === "pending").sort((a, b) => b.id - a.id).slice(0, limit);
    },
    claimTrial: async (id) => (await store.setJSON(`trial/${id}`, true, { onlyIfNew: true })).modified,
    addSubscription(userId, planTitle, url, days) {
      const expires_at = new Date(Date.now() + days * 86400000).toISOString();
      return insert("sub/", { user_id: userId, plan_title: planTitle, subscription_url: url, expires_at });
    },
    async subscriptions(userId) {
      const all = await Promise.all((await keys("sub/")).map(get));
      return all
        .filter((s) => s?.user_id === userId && new Date(s.expires_at) > new Date())
        .sort((a, b) => b.expires_at.localeCompare(a.expires_at));
    },
    async stats() {
      const subs = await keys("sub/");
      return {
        users: (await keys("user/")).length,
        pending: (await this.pendingOrders(Infinity)).length,
        keys: subs.length,
      };
    },
    setSupport: (id, on) => (on ? store.setJSON(`state/${id}`, "support") : store.delete(`state/${id}`)),
    inSupport: async (id) => (await get(`state/${id}`)) === "support",
  };
}
