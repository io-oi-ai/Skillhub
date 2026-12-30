import React from "react";
import { createRoot } from "react-dom/client";
import DownloadGate from "../src/components/DownloadGate";

const skill = {
  id: "skill_fake", name: "Fake", description: "Fake", author: "Author",
  roles: ["everyone"], scenes: ["workflow"], version: "1.0.0", updatedAt: "2026-01-01",
  tags: [], content: "# Fake", likesCount: 0, downloadCount: 0,
  userId: "author_fake", priceType: "paid", price: 99,
} as const;

const counts = { access: 0, download: 0, checkout: 0 };
let purchaseOnly = 0;
let phase: "unpaid" | "subscription" | "purchased" = "unpaid";
(globalThis as any).__auth = { user: { id: "buyer_one" } };
(globalThis as any).__capture = () => {};

globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.endsWith("/access")) {
    counts.access++;
    if (phase === "subscription") return Response.json({ hasAccess: true, reason: "subscription" });
    if (phase === "purchased") return Response.json({ hasAccess: true, reason: "purchased" });
    return Response.json({ hasAccess: false, canPurchase: true, reason: "purchase_required" }, { status: 403 });
  }
  if (url.endsWith("/download")) {
    counts.download++;
    if (new Headers(init?.headers).get("x-skill-purchase-only") === "1") purchaseOnly++;
    if (phase === "purchased") return Response.json({ ok: true, access: "purchase" });
    return Response.json({ error: "Purchase required" }, { status: 403 });
  }
  if (url === "/api/checkout") {
    counts.checkout++;
    return Response.json({ checkoutUrl: null });
  }
  throw new Error(`Unexpected request: ${url} ${init?.method ?? "GET"}`);
};

const wait = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms));
const click = (button: HTMLButtonElement) => button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const host = document.getElementById("root")!;
let root = createRoot(host);
const render = () => root.render(<DownloadGate skill={skill as any} downloadLabel="Download" buyLabel="Buy" locale="en" size="md" />);

async function run() {
  const failures: string[] = [];
  const expect = (condition: boolean, message: string) => { if (!condition) failures.push(`${message}: ${JSON.stringify(counts)}`); };
  render(); await wait();
  let button = host.querySelector("button")!;
  expect(counts.access === 1 && counts.download === 0 && counts.checkout === 0, "initial return only checks access");
  click(button); click(button); await wait();
  expect(counts.access === 2 && counts.download === 0 && counts.checkout === 0, "unpaid double click only rechecks once");

  phase = "subscription";
  (globalThis as any).__auth = { user: { id: "buyer_two" } };
  render(); await wait();
  button = host.querySelector("button")!;
  click(button); click(button); await wait();
  expect(counts.download === 0 && counts.checkout === 0, "subscription access cannot confirm a single purchase");
  const pendingCounts = { ...counts };

  phase = "purchased";
  click(button); await wait();
  expect(counts.download === 1 && counts.checkout === 0, "purchased recheck downloads once");
  click(button); await wait();
  expect(counts.download === 2 && counts.checkout === 0, "purchased skill redownloads normally");

  expect(purchaseOnly === 2, "return deliveries require purchase even after recheck");
  phase = "subscription";
  click(button); await wait();
  expect(counts.download === 2 && counts.checkout === 0, "lost purchase cannot spend quota or start checkout");

  root.unmount();
  history.replaceState({}, "", "/skill/skill_fake");
  phase = "unpaid";
  const normalHost = document.createElement("div");
  document.body.appendChild(normalHost);
  root = createRoot(normalHost);
  root.render(<DownloadGate skill={skill as any} downloadLabel="Download" buyLabel="Buy" locale="en" size="md" />);
  await wait();
  click(normalHost.querySelector("button")!); await wait();
  expect(counts.checkout === 1, "cancel/no-success return preserves normal checkout");

  document.body.dataset.result = failures.length ? "fail" : "pass";
  document.body.dataset.counts = JSON.stringify(counts);
  document.body.dataset.pendingCounts = JSON.stringify(pendingCounts);
  document.body.textContent = failures.length ? failures.join("\n") : `PASS ${JSON.stringify(counts)}`;
}

void run();
