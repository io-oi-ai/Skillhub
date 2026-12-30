import assert from "node:assert/strict";
import test from "node:test";

type Row = Record<string, any>;

class MemoryQuery {
  filters: [string, unknown][] = [];
  action = "select";
  payload: any;
  private db: MemoryDb;
  private table: string;
  constructor(db: MemoryDb, table: string) { this.db = db; this.table = table; }
  select() { return this; }
  limit() { return this; }
  eq(key: string, value: unknown) { this.filters.push([key, value]); return this; }
  update(value: Row) { this.action = "update"; this.payload = value; return this; }
  insert(value: Row | Row[]) { this.action = "insert"; this.payload = value; return this.execute(); }
  upsert(value: Row | Row[]) { this.action = "upsert"; this.payload = value; return this.execute(); }
  single() { return this.one(); }
  maybeSingle() { return this.one(true); }
  then(resolve: (value: any) => void) { return this.execute().then(resolve); }
  private matching() {
    const read = (row: Row, key: string) => key.split(/->>?/).reduce((value, part) => value?.[part], row);
    return (this.db.tables[this.table] ?? []).filter(row => this.filters.every(([key, value]) => read(row, key) === value));
  }
  private async one(optional = false) {
    if (this.db.failNext === `${this.table}:select`) { this.db.failNext = null; return { data: null, error: { code: "DB_FAIL", message: "simulated read failure" } }; }
    const row = this.matching()[0] ?? null;
    return { data: row, error: row || optional ? null : { code: "PGRST116", message: "not found" } };
  }
  private async execute() {
    if (this.db.failNext === `${this.table}:${this.action}`) { this.db.failNext = null; return { data: null, error: { code: "DB_FAIL", message: "simulated write failure" } }; }
    const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
    const table = this.db.tables[this.table] ??= [];
    if (this.action === "insert") {
      for (const row of rows) {
        if (this.table === "skill_purchases" && table.some(x => x.user_id === row.user_id && x.skill_id === row.skill_id)) return { data: null, error: { code: "23505", message: "duplicate" } };
        table.push({ id: table.length + 1, ...row });
      }
    } else if (this.action === "upsert") {
      for (const row of rows) {
        const key = this.table === "billing_orders" ? "order_id" : "id";
        const current = table.find(x => x[key] === row[key]);
        current ? Object.assign(current, row) : table.push({ id: table.length + 1, ...row });
      }
    } else if (this.action === "update") {
      for (const row of this.matching()) Object.assign(row, this.payload);
    }
    return { data: null, error: null };
  }
}

class MemoryDb {
  tables: Record<string, Row[]> = { profiles: [], skills: [], skill_purchases: [], billing_orders: [] };
  failNext: string | null = null;
  from(table: string) { return new MemoryQuery(this, table); }
  auth = { getUser: async () => ({ data: { user: null } }) };
  rpc = async () => ({ error: null });
}

const db = new MemoryDb();
const mocks: any = globalThis;
mocks.__routeMocks = {
  admin: db, server: db, publicClient: db, user: null, skills: new Map(),
  checkout: async () => ({ checkoutUrl: "https://checkout.invalid/fake", sessionId: "session_fake" }),
};
process.env.WAFFO_DOWNLOAD_PRODUCT_ID = "product_download";
process.env.WAFFO_PRO_MONTHLY_PRODUCT_ID = "product_monthly";
process.env.WAFFO_PRO_YEARLY_PRODUCT_ID = "product_yearly";
process.env.PANCAKE_ENTITLEMENT_MODE = "test";

// @ts-expect-error Node's native TypeScript loader requires explicit extensions.
const checkoutRoute = await import("../src/app/api/checkout/route.ts");
// @ts-expect-error Node's native TypeScript loader requires explicit extensions.
const webhookRoute = await import("../src/app/api/webhooks/pancake/route.ts");
// @ts-expect-error Node's native TypeScript loader requires explicit extensions.
const accessRoute = await import("../src/app/api/skills/[id]/access/route.ts");
// @ts-expect-error Node's native TypeScript loader requires explicit extensions.
const downloadRoute = await import("../src/app/api/skills/[id]/download/route.ts");
const routeMocks = mocks.__routeMocks;

function reset() {
  db.tables = { profiles: [], skills: [], skill_purchases: [], billing_orders: [] };
  db.failNext = null;
  routeMocks.user = null;
  routeMocks.skills = new Map();
}
function jsonRequest(body: Row) { return { json: async () => body, nextUrl: new URL("https://skillhubs.cc/api/checkout") } as any; }
function eventRequest(overrides: Row = {}) {
  const data = { orderId: "order_fake", buyerEmail: "buyer@example.test", productId: "product_download", amount: 99, metadata: { userId: "user_fake", skillId: "skill_fake" }, ...overrides.data };
  return new Request("https://skillhubs.cc/api/webhooks/pancake", { method: "POST", headers: { "x-waffo-signature": "fake" }, body: JSON.stringify({ data, verifiedEvent: { eventType: overrides.eventType ?? "order.completed", eventId: "event_fake", mode: overrides.mode ?? "test", timestamp: "2026-01-01T00:00:00Z", data } }) });
}

test("selected paid Skill checkout requires login and rejects an existing unlock", async () => {
  reset(); db.tables.profiles.push({ id: "user_fake", plan: "free" }); db.tables.skills.push({ id: "skill_fake", price_type: "paid", price: 99 });
  assert.equal((await checkoutRoute.POST(jsonRequest({ plan: "single_skill", skillId: "skill_fake" }))).status, 401);
  routeMocks.user = { id: "user_fake", email: "buyer@example.test" };
  assert.equal((await checkoutRoute.POST(jsonRequest({ plan: "single_skill", skillId: "skill_fake" }))).status, 200);
  db.tables.skill_purchases.push({ id: 1, user_id: "user_fake", skill_id: "skill_fake" });
  assert.equal((await checkoutRoute.POST(jsonRequest({ plan: "single_skill", skillId: "skill_fake" }))).status, 409);
});

test("verified callback is idempotent and a failed write succeeds on retry", async () => {
  reset();
  db.tables.profiles.push({ id: "user_fake", billing_email: "buyer@example.test", subscription_plan: "free", plan: "free", subscription_downloads_remaining: 0 });
  db.tables.skills.push({ id: "skill_fake", price_type: "paid", price: 99, user_id: "author_fake" });
  routeMocks.skills.set("skill_fake", { id: "skill_fake", priceType: "paid", price: 99, userId: "author_fake", likesCount: 0, downloadCount: 0 });
  db.failNext = "skill_purchases:insert";
  assert.equal((await webhookRoute.POST(eventRequest())).status, 500);
  routeMocks.user = { id: "user_fake", email: "buyer@example.test" };
  assert.equal((await accessRoute.GET({} as any, { params: Promise.resolve({ id: "skill_fake" }) })).status, 409);
  assert.equal((await downloadRoute.POST(new Request("https://x") as any, { params: Promise.resolve({ id: "skill_fake" }) })).status, 409);
  assert.equal((await checkoutRoute.POST(jsonRequest({ plan: "single_skill", skillId: "skill_fake" }))).status, 409);
  assert.equal((await webhookRoute.POST(eventRequest())).status, 200);
  assert.equal((await webhookRoute.POST(eventRequest())).status, 200);
  assert.equal(db.tables.skill_purchases.length, 1);
  assert.equal((await downloadRoute.POST(new Request("https://x") as any, { params: Promise.resolve({ id: "skill_fake" }) })).status, 200);
});

test("wrong environment and missing user link record the order but never unlock", async () => {
  reset(); db.tables.profiles.push({ id: "user_fake", billing_email: "buyer@example.test", subscription_plan: "free" });
  assert.equal((await webhookRoute.POST(eventRequest({ mode: "prod" }))).status, 200);
  assert.equal((await webhookRoute.POST(eventRequest({ data: { metadata: { skillId: "skill_fake" } } }))).status, 200);
  assert.equal(db.tables.skill_purchases.length, 0);
});

test("wrong-environment subscription events never change entitlement fields", async () => {
  reset(); db.tables.profiles.push({ id: "user_fake", billing_email: "buyer@example.test", subscription_plan: "free", is_pro: false });
  assert.equal((await webhookRoute.POST(eventRequest({ mode: "prod", eventType: "subscription.activated" }))).status, 200);
  assert.equal(db.tables.profiles[0].is_pro, false);
});

test("access and download cover author, purchased redownload, unauthenticated, and field conflict", async () => {
  reset(); const skill = { id: "skill_fake", priceType: "paid", price: 99, userId: "author_fake", likesCount: 0, downloadCount: 0 };
  routeMocks.skills.set("skill_fake", skill); db.tables.skills.push({ id: "skill_fake", price_type: "paid", price: 99, user_id: "author_fake" });
  assert.equal((await downloadRoute.POST(new Request("https://x") as any, { params: Promise.resolve({ id: "skill_fake" }) })).status, 401);
  routeMocks.user = { id: "author_fake" };
  assert.equal((await downloadRoute.POST(new Request("https://x") as any, { params: Promise.resolve({ id: "skill_fake" }) })).status, 200);
  routeMocks.user = { id: "buyer_fake" }; db.tables.skill_purchases.push({ id: 1, user_id: "buyer_fake", skill_id: "skill_fake" });
  assert.equal((await downloadRoute.POST(new Request("https://x") as any, { params: Promise.resolve({ id: "skill_fake" }) })).status, 200);
  db.tables.skill_purchases = []; db.tables.profiles.push({ id: "buyer_fake", plan: "free", subscription_downloads_remaining: 0, is_pro: true, subscription_status: "active" });
  const ctx = { params: Promise.resolve({ id: "skill_fake" }) };
  const download = (headers = {}) => downloadRoute.POST(new Request("https://x", { headers }) as any, ctx);
  const checkout = () => checkoutRoute.POST(jsonRequest({ plan: "single_skill", skillId: "skill_fake" }));
  assert.equal((await (await accessRoute.GET({} as any, ctx)).json()).hasAccess, false);
  assert.equal((await download()).status, 403);
  assert.equal((await checkout()).status, 409);
  const profile = db.tables.profiles[0];
  Object.assign(profile, { plan: "pro", is_pro: false, subscription_downloads_remaining: 2 });
  assert.equal((await checkout()).status, 409);
  assert.equal((await (await accessRoute.GET({} as any, ctx)).json()).reason, "subscription");
  assert.equal((await download({ "x-skill-purchase-only": "1" })).status, 409);
  assert.equal(profile.subscription_downloads_remaining, 2);
  assert.equal((await download()).status, 200);
  assert.equal((await download()).status, 200);
  assert.equal(profile.subscription_downloads_remaining, 1);
});

test("free delivery succeeds while database verification failures remain retryable", async () => {
  reset();
  routeMocks.skills.set("free_fake", { id: "free_fake", priceType: "free", price: 0, userId: null, likesCount: 0, downloadCount: 0 });
  assert.equal((await downloadRoute.POST(new Request("https://x") as any, { params: Promise.resolve({ id: "free_fake" }) })).status, 200);
  db.tables.skills.push({ id: "skill_fake", price_type: "paid", price: 99, user_id: "author_fake" });
  routeMocks.user = { id: "buyer_fake" };
  db.failNext = "skill_purchases:select";
  assert.equal((await accessRoute.GET({} as any, { params: Promise.resolve({ id: "skill_fake" }) })).status, 503);
  db.tables.skill_purchases = [];
  db.failNext = "billing_orders:select";
  assert.equal((await checkoutRoute.POST(jsonRequest({ plan: "single_skill", skillId: "skill_fake" }))).status, 503);
});
