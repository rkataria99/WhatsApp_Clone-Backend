/**
 * Run with backend on 5000:
 *   node utils/processPayloads.js
 *
 * Reads *.json (nested allowed) from server/payloads and:
 *  - Inserts messages into whatsapp.processed_messages
 *  - Applies status updates via id or meta_msg_id
 * Works with:
 *  - payload.metaData.entry[].changes[].value.{messages,contacts,statuses}
 *  - OR top-level {messages,contacts,statuses}
 */
const fs = require("fs");
const path = require("path");
const axios = require("axios");

const API_BASE = process.env.API_BASE || "http://localhost:5000";
const PAYLOAD_DIR = path.join(__dirname, "../payloads");

function walkJsonFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJsonFiles(p));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".json")) out.push(p);
  }
  return out;
}

async function insertMessage({ wa_id, name, text, timestamp, msg_id }) {
  if (!wa_id || !msg_id) return false;
  try {
    await axios.post(`${API_BASE}/api/messages/insert`, {
      wa_id,
      name: name || "Unknown",
      text: text || "",
      timestamp: timestamp || new Date().toISOString(),
      msg_id,
    }, { timeout: 10000 });

    console.log("[INSERT]", msg_id, "→", (text || "").slice(0, 60));
    return true;
  } catch (e) {
    const code = e?.response?.status;
    if (code === 200 || code === 201) {
      console.log("[INSERT OK]", msg_id);
      return true;
    }
    // duplicate or other failure — keep going
    // console.log("[INSERT ERR]", msg_id, code || e.message);
    return false;
  }
}

async function updateStatus({ id, meta_msg_id, status }) {
  if (!status || (!id && !meta_msg_id)) return false;
  try {
    await axios.post(`${API_BASE}/api/messages/status`, {
      id, meta_msg_id, status
    }, { timeout: 10000 });

    console.log("[STATUS]", (id || meta_msg_id), "→", status);
    return true;
  } catch (e) {
    const code = e?.response?.status;
    // console.log("[STATUS ERR]", (id || meta_msg_id), code || e.message);
    return false;
  }
}

// Normalize/handle one "block" that might contain messages/contacts/statuses
async function handleBlock(val) {
  let inserted = 0;
  let updated = 0;

  // messages + contacts block
  if (Array.isArray(val?.messages) && Array.isArray(val?.contacts)) {
    const wa_id = val.contacts?.[0]?.wa_id;
    const name = val.contacts?.[0]?.profile?.name || "Unknown";

    for (const m of val.messages) {
      const msg_id = m?.id || m?.meta_msg_id;
      const text =
        m?.text?.body ??
        m?.button?.text ??
        m?.interactive?.body?.text ??
        m?.document?.filename ??
        "";

      // WhatsApp webhook timestamps are seconds since epoch (string/number)
      const tsSec = m?.timestamp ? Number(m.timestamp) : Math.floor(Date.now() / 1000);
      const timestamp = new Date(tsSec * 1000).toISOString();

      const ok = await insertMessage({ wa_id, name, text, timestamp, msg_id });
      if (ok) inserted++;
    }
  }

  // statuses block
  if (Array.isArray(val?.statuses)) {
    for (const s of val.statuses) {
      const ok = await updateStatus({
        id: s?.id,
        meta_msg_id: s?.meta_msg_id,
        status: s?.status,
      });
      if (ok) updated++;
    }
  }

  return { inserted, updated };
}

(async () => {
  try {
    const files = walkJsonFiles(PAYLOAD_DIR);
    if (files.length === 0) {
      console.log("No JSON files found under:", PAYLOAD_DIR);
      process.exit(0);
    }
    console.log(`Found ${files.length} JSON file(s).`);

    let totalInserted = 0;
    let totalUpdated = 0;

    for (const full of files) {
      let payload;
      try {
        payload = JSON.parse(fs.readFileSync(full, "utf-8"));
      } catch {
        console.log("Skipping invalid JSON:", full);
        continue;
      }

      let inserted = 0;
      let updated = 0;

      // Handle nested metaData.entry[].changes[].value blocks
      const entries = payload?.metaData?.entry ?? [];
      if (entries.length) {
        for (const entry of entries) {
          const changes = entry?.changes ?? [];
          for (const ch of changes) {
            const val = ch?.value || {};
            const res = await handleBlock(val);
            inserted += res.inserted;
            updated += res.updated;
          }
        }
      }

      // Also handle top-level blocks (some samples use them)
      if (Array.isArray(payload?.messages) || Array.isArray(payload?.statuses)) {
        const topVal = {
          messages: payload.messages,
          statuses: payload.statuses,
          contacts: payload.contacts
        };
        const resTop = await handleBlock(topVal);
        inserted += resTop.inserted;
        updated += resTop.updated;
      }

      totalInserted += inserted;
      totalUpdated += updated;
      console.log(`Processed ${path.basename(full)} -> inserted: ${inserted}, updated: ${updated}`);
    }

    console.log(`\nDone. Total inserted: ${totalInserted}, total status updates: ${totalUpdated}`);
  } catch (e) {
    console.error("Processor error:", e.message);
  }
})();
