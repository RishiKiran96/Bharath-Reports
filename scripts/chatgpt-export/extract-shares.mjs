#!/usr/bin/env node
/**
 * Extract full conversations from public ChatGPT share links.
 *
 * Usage:
 *   node scripts/chatgpt-export/extract-shares.mjs [url ...]
 *   node scripts/chatgpt-export/extract-shares.mjs --file links.txt
 *
 * Writes per-chat JSON + Markdown under output/chatgpt-shares/
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const OUT_DIR = path.join(ROOT, "output", "chatgpt-shares");

const DEFAULT_LINKS = [
  "https://chatgpt.com/share/6a85c0d5-65e0-83e9-b9a1-2310518c9892",
  "https://chatgpt.com/share/6a85c100-8c38-83ee-af3a-e5750e573802",
  "https://chatgpt.com/share/6a85c114-e92c-83ee-a315-0c2f72068db9",
  "https://chatgpt.com/share/6a85c12f-4e84-83ee-a7a0-9ac9e6c1a0b0",
  "https://chatgpt.com/share/6a85c13d-dae4-83ee-b791-c5cbeb427095",
  "https://chatgpt.com/share/6a85c14c-4214-83ee-b4bc-9291fa4ef2a7",
  "https://chatgpt.com/share/6a85c18b-a2ac-83e8-aa4a-bb1ba15d7086",
  "https://chatgpt.com/share/6a85bff5-14b8-83ee-8810-0cb3a42252bf",
  "https://chatgpt.com/share/6a85c122-75e4-83ee-b7f7-b645fddc7b4c",
];

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

function parseArgs(argv) {
  const urls = [];
  let file = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--file" || a === "-f") {
      file = argv[++i];
    } else if (a === "--help" || a === "-h") {
      console.log(`Usage:
  node extract-shares.mjs [url ...]
  node extract-shares.mjs --file links.txt`);
      process.exit(0);
    } else if (a.startsWith("http")) {
      urls.push(a);
    }
  }
  if (file) {
    const text = fs.readFileSync(file, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim();
      if (t && !t.startsWith("#") && t.includes("chatgpt.com/share/")) urls.push(t);
    }
  }
  return [...new Set(urls.length ? urls : DEFAULT_LINKS)];
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: {
      "user-agent": UA,
      accept: "text/html,application/xhtml+xml",
      "accept-language": "en-US,en;q=0.9",
    },
    redirect: "follow",
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
  }
  return res.text();
}

function extractStreamPayloads(html) {
  const re = /streamController\.enqueue\("((?:\\.|[^"\\])*)"\)/g;
  const payloads = [];
  let m;
  while ((m = re.exec(html))) {
    // match[1] is a JS string body; wrap and JSON.parse to unescape
    payloads.push(JSON.parse(`"${m[1]}"`));
  }
  return payloads;
}

/** Decode React Router turbo-stream packed table (array form). */
function decodePackedTable(table) {
  const NULL_REF = -5; // observed sentinel for null/undefined

  function resolve(idx, stack = new Set()) {
    if (typeof idx !== "number") return decode(idx, stack);
    if (idx === NULL_REF) return null;
    if (idx < 0) return null;
    if (stack.has(idx)) return null;
    stack.add(idx);
    const out = decode(table[idx], stack);
    stack.delete(idx);
    return out;
  }

  function decode(v, stack) {
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) {
      return v.map((item) =>
        typeof item === "number" ? resolve(item, stack) : decode(item, stack),
      );
    }
    const keys = Object.keys(v);
    if (keys.length && keys.every((k) => /^_\d+$/.test(k))) {
      const obj = {};
      for (const k of keys) {
        const keyIdx = Number(k.slice(1));
        const valRef = v[k];
        const key = table[keyIdx];
        obj[key] =
          typeof valRef === "number" ? resolve(valRef, stack) : decode(valRef, stack);
      }
      return obj;
    }
    const obj = {};
    for (const [k, val] of Object.entries(v)) {
      obj[k] = typeof val === "number" ? resolve(val, stack) : decode(val, stack);
    }
    return obj;
  }

  return resolve(0);
}

function findServerData(decoded) {
  const route =
    decoded?.loaderData?.["routes/share.$shareId.($action)"] ??
    Object.values(decoded?.loaderData || {}).find(
      (v) => v && typeof v === "object" && v.serverResponse,
    );
  const sr = route?.serverResponse;
  if (!sr) return null;
  // shape: { type: "data", data: { title, linear_conversation, mapping, ... } }
  if (sr.data && typeof sr.data === "object") return sr.data;
  return sr;
}

function partsToText(parts) {
  if (!parts) return "";
  if (typeof parts === "string") return parts;
  if (!Array.isArray(parts)) return String(parts);
  return parts
    .map((p) => {
      if (p == null) return "";
      if (typeof p === "string") return p;
      if (typeof p === "object") {
        if (typeof p.text === "string") return p.text;
        if (p.content_type === "image_asset_pointer") {
          return `[image: ${p.asset_pointer || p.file_id || "asset"}]`;
        }
        return JSON.stringify(p);
      }
      return String(p);
    })
    .filter(Boolean)
    .join("\n");
}

function contentToText(content) {
  if (!content) return "";
  if (typeof content === "string") return content;
  if (content.parts) return partsToText(content.parts);
  if (typeof content.text === "string") return content.text;
  if (content.content_type === "code" && content.text) return content.text;
  return "";
}

function nodeToMessage(node) {
  const msg = node?.message;
  if (!msg) return null;
  const role = msg.author?.role || msg.role || "unknown";
  // Skip pure system / system-ish empty shells
  const text = contentToText(msg.content);
  if (!text && role === "system") return null;
  if (!text && role === "tool") return null;
  return {
    id: msg.id || node.id,
    role,
    create_time: msg.create_time ?? null,
    model: msg.metadata?.model_slug || msg.metadata?.default_model_slug || null,
    text,
    content_type: msg.content?.content_type || null,
  };
}

function extractMessages(data) {
  // Prefer linear_conversation (already ordered for share view)
  if (Array.isArray(data.linear_conversation) && data.linear_conversation.length) {
    return data.linear_conversation
      .map(nodeToMessage)
      .filter((m) => m && m.text && m.role !== "system");
  }

  // Fallback: walk mapping tree from current_node backwards, then reverse
  const mapping = data.mapping || {};
  const messages = [];
  let id = data.current_node;
  const seen = new Set();
  while (id && mapping[id] && !seen.has(id)) {
    seen.add(id);
    const m = nodeToMessage(mapping[id]);
    if (m && m.text && m.role !== "system") messages.push(m);
    id = mapping[id].parent;
  }
  return messages.reverse();
}

function slugify(s) {
  return String(s || "chat")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "chat";
}

function toMarkdown(meta, messages) {
  const lines = [];
  lines.push(`# ${meta.title || "ChatGPT Share"}`);
  lines.push("");
  lines.push(`- **Source:** ${meta.url}`);
  lines.push(`- **Conversation ID:** ${meta.conversation_id || "n/a"}`);
  if (meta.create_time) {
    lines.push(`- **Created:** ${new Date(meta.create_time * 1000).toISOString()}`);
  }
  if (meta.model) lines.push(`- **Model:** ${meta.model}`);
  lines.push(`- **Messages:** ${messages.length}`);
  lines.push("");
  lines.push("---");
  lines.push("");

  for (const m of messages) {
    const who =
      m.role === "user" ? "User" : m.role === "assistant" ? "Assistant" : m.role;
    lines.push(`## ${who}`);
    lines.push("");
    lines.push(m.text.trim());
    lines.push("");
  }
  return lines.join("\n");
}

async function extractOne(url) {
  const html = await fetchHtml(url);
  const payloads = extractStreamPayloads(html);
  if (!payloads.length) {
    throw new Error("No React Router stream payloads found (page layout may have changed)");
  }
  const big = payloads.sort((a, b) => b.length - a.length)[0];
  let table;
  try {
    table = JSON.parse(big);
  } catch {
    throw new Error("Failed to parse stream payload as JSON");
  }
  if (!Array.isArray(table)) {
    throw new Error("Unexpected payload shape (expected packed array)");
  }

  const decoded = decodePackedTable(table);
  const data = findServerData(decoded);
  if (!data) {
    throw new Error("Could not locate shared conversation serverResponse.data");
  }

  const messages = extractMessages(data);
  const meta = {
    url,
    title: data.title || null,
    conversation_id: data.conversation_id || null,
    create_time: data.create_time || null,
    update_time: data.update_time || null,
    model: data.default_model_slug || null,
    is_public: data.is_public ?? null,
    continue_conversation_url: data.continue_conversation_url || null,
    message_count: messages.length,
  };

  return {
    meta,
    messages,
    // Keep full structured data for archival
    raw: {
      title: data.title,
      conversation_id: data.conversation_id,
      create_time: data.create_time,
      update_time: data.update_time,
      default_model_slug: data.default_model_slug,
      linear_conversation: data.linear_conversation,
      mapping: data.mapping,
      current_node: data.current_node,
      safe_urls: data.safe_urls,
    },
    html_bytes: html.length,
  };
}

function shareIdFromUrl(url) {
  const m = String(url).match(/\/share\/([a-f0-9-]+)/i);
  return m ? m[1] : slugify(url);
}

async function main() {
  const urls = parseArgs(process.argv.slice(2));
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log(`Extracting ${urls.length} ChatGPT share link(s)...`);
  console.log(`Output: ${OUT_DIR}\n`);

  const index = [];
  let ok = 0;
  let fail = 0;

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    const id = shareIdFromUrl(url);
    process.stdout.write(`[${i + 1}/${urls.length}] ${id} ... `);
    try {
      const result = await extractOne(url);
      const slug = `${String(i + 1).padStart(2, "0")}-${slugify(result.meta.title)}-${id.slice(0, 8)}`;
      const base = path.join(OUT_DIR, slug);

      fs.writeFileSync(
        `${base}.json`,
        JSON.stringify(
          { meta: result.meta, messages: result.messages, raw: result.raw },
          null,
          2,
        ),
      );
      fs.writeFileSync(`${base}.md`, toMarkdown(result.meta, result.messages));

      console.log(
        `OK — "${result.meta.title}" (${result.messages.length} messages)`,
      );
      index.push({
        ok: true,
        url,
        title: result.meta.title,
        messages: result.messages.length,
        files: [`${slug}.md`, `${slug}.json`],
      });
      ok += 1;
    } catch (err) {
      console.log(`FAIL — ${err.message}`);
      index.push({ ok: false, url, error: err.message });
      fail += 1;
    }
    // Be polite to chatgpt.com
    if (i < urls.length - 1) await sleep(800);
  }

  const indexPath = path.join(OUT_DIR, "index.json");
  fs.writeFileSync(
    indexPath,
    JSON.stringify({ extracted_at: new Date().toISOString(), results: index }, null, 2),
  );

  // Combined markdown of everything
  const combined = [];
  combined.push("# ChatGPT Share Exports");
  combined.push("");
  combined.push(`Extracted: ${new Date().toISOString()}`);
  combined.push("");
  for (const r of index) {
    if (!r.ok) {
      combined.push(`- FAIL ${r.url}: ${r.error}`);
      continue;
    }
    combined.push(`- [${r.title}](./${r.files[0]}) — ${r.messages} messages`);
  }
  fs.writeFileSync(path.join(OUT_DIR, "README.md"), combined.join("\n") + "\n");

  console.log(`\nDone. ${ok} ok, ${fail} failed.`);
  console.log(`Index: ${indexPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
