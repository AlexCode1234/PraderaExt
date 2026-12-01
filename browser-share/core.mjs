const MAX_HTML = 240_000;

export function withoutHash(raw) {
  try {
    const url = new URL(raw);
    url.hash = "";
    return url.href;
  } catch {
    return "";
  }
}

export function sameRequestedPage(requested, actual) {
  const a = withoutHash(requested);
  const b = withoutHash(actual);
  return !!a && a === b;
}

export function captureVisiblePage(doc = document, view = window, href = view.location.href) {
  // Kept self-contained because Chrome serializes this function for activeTab injection.
  const MAX = 240_000;
  const OMIT = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "IFRAME", "FRAME", "OBJECT", "EMBED", "INPUT", "TEXTAREA", "SELECT", "OPTION", "OUTPUT", "SVG", "CANVAS", "VIDEO", "AUDIO"]);
  const TAGS = new Set(["HTML", "BODY", "MAIN", "HEADER", "FOOTER", "NAV", "ARTICLE", "SECTION", "ASIDE", "DIV", "SPAN", "H1", "H2", "H3", "H4", "H5", "H6", "P", "BR", "HR", "STRONG", "B", "EM", "I", "U", "S", "SMALL", "MARK", "SUB", "SUP", "BLOCKQUOTE", "Q", "CITE", "PRE", "CODE", "UL", "OL", "LI", "DL", "DT", "DD", "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "TH", "TD", "CAPTION", "A", "IMG", "FIGURE", "FIGCAPTION", "TIME", "DETAILS", "SUMMARY"]);
  const VOID = new Set(["BR", "HR", "IMG"]);
  const selector = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/;
  const shown = el => {
    if (!el || el.nodeType !== 1 || el.hidden || el.isContentEditable || el.closest?.('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]')) return false;
    const style = view.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || Number(style.opacity) === 0) return false;
    const rects = el.getClientRects?.();
    return !rects || rects.length > 0;
  };
  const visibleEls = Array.from(doc.body.querySelectorAll("*")).filter(shown);
  if (visibleEls.some(el => el.tagName === "INPUT" && ((el.type || "").toLowerCase() === "password" || (el.getAttribute("autocomplete") ?? "").toLowerCase() === "username"))) return { blocked: "Hay un formulario de inicio de sesión visible. Resuelve esa pantalla y vuelve a compartir." };
  const otp = visibleEls.some(el => {
    if (el.tagName !== "INPUT") return false;
    const labels = Array.from(el.labels ?? []).map(label => label.textContent ?? "").join(" ").toLowerCase();
    const hint = `${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("name") ?? ""} ${el.id ?? ""} ${labels}`.toLowerCase();
    return (el.getAttribute("autocomplete") ?? "").toLowerCase() === "one-time-code" || /\b(otp|2fa|mfa|c[oó]digo de verificaci[oó]n|verification code|security code)\b/.test(hint);
  });
  if (otp) return { blocked: "Hay una verificación de código visible. Resuélvela y vuelve a compartir." };
  const widget = visibleEls.some(el => {
    const parts = `${el.id ?? ""} ${el.className ?? ""}`.trim().split(/\s+/);
    return parts.some(part => /^(?:g-recaptcha|recaptcha|h-captcha|hcaptcha|cf-turnstile|turnstile)(?:$|[-_])/i.test(part)) || /^(?:reCAPTCHA|hCaptcha|Cloudflare Turnstile)$/i.test(el.getAttribute("title") ?? "");
  });
  const captchaFrame = visibleEls.some(el => el.tagName === "IFRAME" && /recaptcha|hcaptcha|challenges\.cloudflare\.com\/.*turnstile|turnstile/i.test(el.getAttribute("src") ?? ""));
  const challengeText = visibleEls.some(el => {
    const text = String(el.innerText ?? el.textContent ?? "").trim();
    if (text.length > 180 || !/^(?:drag the puzzle piece into place|verify that you are human|verify you are human|confirm you are human|verifica que eres humano|comprueba que eres humano)[.!]?$/i.test(text)) return false;
    for (let parent = el; parent; parent = parent.parentElement) {
      if (parent.tagName === "ARTICLE" || parent.getAttribute?.("role") === "article") return false;
    }
    return true;
  });
  if (widget || captchaFrame || challengeText) return { blocked: "Hay una verificación humana visible. Resuélvela y vuelve a compartir." };
  const redact = value => String(value)
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, "Bearer [redactado]")
    .replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{30,})\b/g, "[secreto redactado]")
    .replace(/\b(password|passwd|secret|api[\s_-]?key|access[_\s-]?token)\s*[:=]\s*[^\s<>&]+/gi, "$1=[redactado]")
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[secreto redactado]");
  const esc = value => redact(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const safeUrl = raw => {
    try {
      const u = new URL(raw, href);
      if (!/^https?:$/.test(u.protocol) || u.username || u.password) return "";
      u.search = ""; u.hash = ""; return u.href;
    } catch { return ""; }
  };
  const budget = { used: 0 };
  const walk = el => {
    if (!shown(el) || OMIT.has(el.tagName) || el.matches?.("[type=password], [type=hidden], [contenteditable], [aria-hidden=true], [inert]")) return "";
    const tag = el.tagName;
    const outTag = TAGS.has(tag) ? tag.toLowerCase() : "div";
    let attrs = "";
    if (tag === "A" || tag === "IMG") {
      const raw = safeUrl(el.getAttribute(tag === "A" ? "href" : "src"));
      if (raw) attrs += ` ${tag === "A" ? "href" : "src"}="${esc(raw).replaceAll('"', "&quot;")}"`;
    }
    const safeTokens = value => String(value ?? "").split(/\s+/).filter(v => selector.test(v)).join(" ");
    const cls = safeTokens(el.getAttribute?.("class"));
    const id = safeTokens(el.getAttribute?.("id"));
    if (cls) attrs += ` class="${cls}"`;
    if (id && selector.test(id)) attrs += ` id="${id}"`;
    const open = `<${outTag}${attrs}>`, close = VOID.has(tag) ? "" : `</${outTag}>`;
    if (budget.used + open.length + close.length >= MAX) return "";
    budget.used += open.length;
    let inner = "";
    if (!VOID.has(tag)) {
      for (const child of Array.from(el.childNodes ?? [])) {
        if (budget.used >= MAX - close.length - 16) break;
        if (child.nodeType === 3) {
          const part = esc(child.nodeValue ?? "").slice(0, Math.max(0, MAX - budget.used - close.length));
          inner += part; budget.used += part.length;
        } else if (child.nodeType === 1) inner += walk(child);
      }
      budget.used += close.length;
    }
    return open + inner + close;
  };
  const clean = new URL(href); clean.hash = "";
  return { url: clean.href, titulo: String(doc.title ?? "").slice(0, 500), html: walk(doc.body).slice(0, MAX) };
}

export const MAX_HTML_LENGTH = MAX_HTML;
