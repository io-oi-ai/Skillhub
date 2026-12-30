import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const root = path.resolve(import.meta.dirname, "..");
const outdir = await mkdtemp(path.join(tmpdir(), "skillhub-download-gate-"));
await build({
  entryPoints: [path.join(root, "tests/download-gate.browser.tsx")],
  outfile: path.join(outdir, "bundle.js"), bundle: true, platform: "browser", format: "iife",
  plugins: [{ name: "test-aliases", setup(builder) {
    builder.onResolve({ filter: /^@\/hooks\/useAuth$/ }, () => ({ path: "auth", namespace: "mock" }));
    builder.onResolve({ filter: /^posthog-js$/ }, () => ({ path: "posthog", namespace: "mock" }));
    builder.onResolve({ filter: /^@\// }, args => ({ path: path.join(root, "src", args.path.slice(2)) + ".ts" }));
    builder.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ loader: "js", contents: args.path === "auth" ? "export const useAuth=()=>globalThis.__auth" : "export default {capture:(...args)=>globalThis.__capture(...args)}" }));
  }}],
});
await writeFile(path.join(outdir, "index.html"), '<!doctype html><div id="root"></div><script src="/bundle.js"></script>');
const server = createServer(async (request, response) => {
  const file = request.url === "/bundle.js" ? "bundle.js" : "index.html";
  response.setHeader("content-type", file.endsWith(".js") ? "text/javascript" : "text/html");
  response.end(await readFile(path.join(outdir, file)));
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const run = promisify(execFile);
let result;
try {
  result = await run(chrome, ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=3000", "--dump-dom", `http://127.0.0.1:${port}/skill/skill_fake?checkout=success&skillId=skill_fake`], { encoding: "utf8" });
} catch (error) {
  result = { stdout: error.stdout ?? "", stderr: error.stderr ?? String(error), status: error.code ?? 1 };
}
server.close();
if (result.status || !result.stdout.includes('data-result="pass"')) {
  process.stderr.write(result.stderr);
  process.stderr.write(result.stdout);
  process.exit(1);
}
const counts = result.stdout.match(/data-counts="([^"]+)/)?.[1]?.replaceAll("&quot;", '"');
const pendingCounts = result.stdout.match(/data-pending-counts="([^"]+)/)?.[1]?.replaceAll("&quot;", '"');
console.log(`DownloadGate browser simulation passed: pending=${pendingCounts} final=${counts}`);
