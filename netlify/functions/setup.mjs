import { setWebhook } from "../lib/telegram.mjs";

export default {
  async deploySucceeded(event) {
    if (event.deploy.context && event.deploy.context !== "production") return;
    await setWebhook(event.site.url || process.env.URL);
  },
};
