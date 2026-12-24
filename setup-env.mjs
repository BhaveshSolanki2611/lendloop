import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

// Generates .env.local from .env.example with fresh cryptographic secrets.
// Prints ONLY key status — NEVER prints secret values.
const root = process.cwd();
const examplePath = path.join(root, ".env.example");
const targetPath = path.join(root, ".env.local");

if (fs.existsSync(targetPath)) {
  console.log(".env.local already exists — left untouched (delete it first to regenerate).");
  process.exit(0);
}

const raw = fs.readFileSync(examplePath, "utf8");
const webhookSecret = crypto.randomBytes(32).toString("hex");
const encKey = crypto.randomBytes(32).toString("hex");
const n8nPass = crypto.randomBytes(12).toString("base64url");

const out = raw
  .replace("replace_with_32_byte_hex_secret", webhookSecret)
  .replace("replace_with_32_byte_hex_encryption_key", encKey)
  .replace("replace_with_strong_password", n8nPass);

fs.writeFileSync(targetPath, out, { encoding: "utf8", mode: 0o600 });
console.log("Created .env.local with fresh cryptographic secrets (gitignored; values NOT printed).");
console.log("Still fill in these 5 values from your dashboards:");
console.log("  1. NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY  (Clerk -> API Keys)");
console.log("  2. CLERK_SECRET_KEY                   (Clerk -> API Keys)");
console.log("  3. CLERK_JWT_ISSUER_DOMAIN            (Clerk -> JWT Templates -> convex -> Issuer)");
console.log("  4. NEXT_PUBLIC_CONVEX_URL             (Convex -> little-starfish-755 URL)");
console.log("  5. CONVEX_SITE_URL                    (Convex -> HTTP Actions .convex.site URL)");
