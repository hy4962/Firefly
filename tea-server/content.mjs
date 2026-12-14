import { pack, markup } from "./pack.mjs";

export const mxc = (value) =>
  typeof value === "string" &&
  /^mxc:\/\/[a-zA-Z0-9.-]+(?::\d{1,5})?\/[a-zA-Z0-9_~-]+$/.test(value) &&
  value.length < 512
    ? value
    : undefined;
const escape = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const decode = (s) =>
  s.replace(
    /&(amp|lt|gt|quot|apos|#39|#x27|#x2F|#47|nbsp);/g,
    (_, k) =>
      ({
        amp: "&",
        lt: "<",
        gt: ">",
        quot: '"',
        apos: "'",
        "#39": "'",
        "#x27": "'",
        "#x2F": "/",
        "#47": "/",
        nbsp: " ",
      })[k],
  );
const allowedRelay = new Set([
  "@aiprate:matrix.rainzt.cn",
  "@tearoom:matrix.0dm.cn",
]);
export function relay(sender, c) {
  if (sender === "@archive:matrix.0dm.cn") {
    const old = /^\*\*([^\n*]{1,80})\*\* · \d{4}-\d\d-\d\d\n([\s\S]*)$/.exec(
      c.body,
    );
    if (old) return { actor: old[1], name: old[1], body: old[2] };
  }
  if (!allowedRelay.has(sender)) return;
  const data = c["org.tea-room.bridge"];
  if (
    data?.version === 1 &&
    typeof data.actor?.id === "string" &&
    typeof data.actor.nick === "string" &&
    typeof data.text === "string"
  )
    return {
      actor: data.actor.id.slice(0, 120),
      name: data.actor.nick.slice(0, 80),
      body: data.text,
    };
  const match =
    /^(?:\[ID:([^\]\n]{1,80})\];\[URL:[^\]\n]*\]|\*\*([^\n*]{1,80})\*\*[:：]?)\s*([\s\S]*)$/.exec(
      c.body,
    );
  if (match)
    return {
      actor: match[1] || match[2],
      name: match[1] || match[2],
      body: match[3],
    };
}
// Never expose remote HTML to the DOM. Only text, line breaks, Matrix pills and MXC images survive.
export function fragments(c) {
  if (
    c.format !== "org.matrix.custom.html" ||
    typeof c.formatted_body !== "string"
  )
    return;
  const html = c.formatted_body
    .slice(0, 32000)
    .replace(/<mx-reply\b[^>]*>[\s\S]*?<\/mx-reply>/gi, "");
  const parts = [];
  let link,
    images = 0,
    rich = false;
  for (const piece of html.split(/(<[^>]+>)/g)) {
    if (!piece) continue;
    if (parts.length > 256) return;
    if (!piece.startsWith("<")) {
      parts.push({ text: decode(piece), mention: link });
      continue;
    }
    if (/^<(?:br\b|\/p>|\/div>)/i.test(piece)) parts.push({ text: "\n" });
    if (/^<\/a>/i.test(piece)) link = undefined;
    if (!/^<(?:img|a)\s/i.test(piece)) continue;
    const attrs = Object.fromEntries(
      [
        ...piece.matchAll(
          /\s([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g,
        ),
      ].map(([, k, a, b, d]) => [k.toLowerCase(), decode(a ?? b ?? d)]),
    );
    if (/^<a\b/i.test(piece)) {
      link = undefined;
      try {
        const id = decodeURIComponent(
          attrs.href?.match(/^https:\/\/matrix\.to\/#\/([^?]+)/)?.[1] || "",
        );
        if (/^@[^\s:]+:[^\s/]+$/.test(id)) {
          link = id;
          rich = true;
        }
      } catch {}
      continue;
    }
    if (!mxc(attrs.src) || ++images > 16) return;
    rich = true;
    parts.push({
      image: attrs.src,
      text: (attrs.alt || attrs.title || "表情").slice(0, 100),
      small: /\sdata-mx-emoticon(?:[\s=>/])/i.test(piece),
    });
  }
  return rich && parts.length ? parts : undefined;
}
export async function compose(body, ids, upload, label = (id) => id) {
  const mentions = new Set();
  const tokens = new Map([
    ...ids.map((id) => [id, id]),
    ...pack.map((s) => [markup(s), s]),
  ]);
  let plain = "",
    html = "",
    formatted = false;
  const text = (s) => {
    plain += s;
    html += escape(s).replaceAll("\n", "<br>");
  };
  const used = new Map();
  for (let at = 0; at < body.length;) {
    let token;
    if (body[at] === "@" || body[at] === ":")
      token = [...tokens.keys()].find((t) => body.startsWith(t, at));
    if (!token) {
      text(body[at++]);
      continue;
    }
    const item = tokens.get(token);
    at += token.length;
    if (typeof item === "string") {
      mentions.add(item);
      plain += item;
      html += `<a href="https://matrix.to/#/${encodeURIComponent(item)}">${escape(label(item))}</a>`;
    } else {
      if (!used.has(token)) used.set(token, await upload(item));
      plain += `![${item.name}](https://0dm.cn${item.src})`;
      html += `<img data-mx-emoticon src="${escape(used.get(token))}" alt="${item.name}" title="${item.name}" height="32">`;
    }
    formatted = true;
  }
  const c = {
    msgtype: "m.text",
    body: plain,
    "m.mentions": mentions.size ? { user_ids: [...mentions] } : {},
  };
  if (formatted)
    Object.assign(c, {
      format: "org.matrix.custom.html",
      formatted_body: html,
    });
  return c;
}
export function imageType(bytes) {
  if (bytes.length < 12) return;
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a")
    return "image/png";
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  if (/^GIF8[79]a/.test(bytes.toString("latin1", 0, 6))) return "image/gif";
  if (
    bytes.toString("latin1", 0, 4) === "RIFF" &&
    bytes.toString("latin1", 8, 12) === "WEBP"
  )
    return "image/webp";
}
