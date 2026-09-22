# ProfitPilot

Dropshipping analytics hub for real net profit across multiple stores. This is the Next.js app from [JoaoBRosa/profitpilot-main](https://github.com/JoaoBRosa/profitpilot-main): dashboard, ads, COGS, orders, payouts, and Shopify sync.

Ad spend is **manual** (Google Ads API is off). In **Anúncios**, pick a store for daily performance (manual CTR + spend; Shopify ATC / checkout / CVR), the P&L sheet, and **Coleções testadas**.

## Run locally

```bash
cp .env.example .env.local
```

Set at least:

- `MONGODB_URI` — MongoDB Atlas or a local MongoDB (`mongodb://127.0.0.1:27017/profitpilot`)
- `ENCRYPTION_KEY` — 32 bytes in base64:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

- `CRON_SECRET` — any long random string
- `APP_URL` / `NEXT_PUBLIC_APP_URL` — the URL you will open (for example `http://localhost:43147`)

Then:

```bash
npm install
npm run dev -- --hostname 127.0.0.1 --port 43147
```

Open [http://127.0.0.1:43147](http://127.0.0.1:43147). Create an account at `/registo`, then connect stores and ad accounts in the app.

Shopify, Google Ads, Meta, and TikTok keys are optional until you connect those integrations. Without MongoDB the login screen still loads, but sign-in and data views need a database.

## Deploy

See [DEPLOY.md](./DEPLOY.md) for Vercel + MongoDB Atlas + Shopify + Google Ads.

Product requirements live in [app.md](./app.md).
