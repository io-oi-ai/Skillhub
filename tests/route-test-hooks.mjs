import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const mocks = new Map([
  ["next/server", `export class NextRequest extends Request {} export class NextResponse extends Response { static json(value,init={}) { return new Response(JSON.stringify(value),{...init,headers:{"content-type":"application/json",...(init.headers||{})}}); } }`],
  ["@/lib/supabase-admin", `export const createSupabaseAdmin=()=>globalThis.__routeMocks.admin;`],
  ["@/lib/supabase-server", `export const createSupabaseServer=async()=>globalThis.__routeMocks.server;`],
  ["@/lib/auth", `export const getAuthUser=async()=>globalThis.__routeMocks.user; export const requireAuth=async()=>globalThis.__routeMocks.user?{user:globalThis.__routeMocks.user,error:null}:{user:null,error:new Response(JSON.stringify({error:"Unauthorized"}),{status:401,headers:{"content-type":"application/json"}})};`],
  ["@/lib/skills", `export const getSkillById=async(id)=>globalThis.__routeMocks.skills.get(id)??null;`],
  ["@/lib/supabase", `export const supabase=globalThis.__routeMocks.publicClient;`],
  ["@/lib/points", `export const awardPoints=async()=>{};`],
  ["@/lib/pancake", `export const getPancakeClient=()=>({checkout:{createSession:async(input)=>globalThis.__routeMocks.checkout(input)}});`],
  ["@waffo/pancake-ts", `export const verifyWebhook=(body)=>JSON.parse(body).verifiedEvent; export class WaffoPancake {}`],
]);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (mocks.has(specifier)) return { url: `mock:${encodeURIComponent(specifier)}`, shortCircuit: true };
    if (specifier.startsWith("@/")) {
      return { url: pathToFileURL(path.join(root, "src", specifier.slice(2)) + ".ts").href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith("mock:")) {
      const specifier = decodeURIComponent(url.slice(5));
      return { format: "module", source: mocks.get(specifier), shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
