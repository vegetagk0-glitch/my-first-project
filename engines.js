// هذا الملف يحچي ويه موديلات الرسم. عدنا نوعين:
//   space         صفحة على هگنغ فيس (ZeroGPU): جودة أعلى، وإلها رصيد يومي
//   pollinations  خدمة Pollinations المجانية: ماكو حد يومي، بس وحدة كل 45 ثانية
// تريد تضيف موديل من هگنغ فيس؟ ضيف عنصر بقائمة ENGINES وخلص.
// english: true يعني الموديل ما يفهم عربي، فنترجم الوصف قبل ما ندزه.
// reads: شگد حرف يقرا الموديل من الوصف تقريباً. الباقي يهمله بسكوت، فننبه المستخدم.

const ENGINES = [
  {
    id: "pollinations",
    name: "Pollinations",
    reads: 350,
    kind: "pollinations",
    english: true,
    note: "ابدي بيه، بلا حد يومي",
    page: "https://pollinations.ai",
  },
  {
    id: "z-image",
    name: "Z-Image",
    reads: 1000,
    kind: "space",
    note: "جودة أعلى",
    page: "https://huggingface.co/spaces/mcp-tools/Z-Image-Turbo",
    base: "https://mcp-tools-z-image-turbo.hf.space",
    fn: "generate",
    args: (prompt, shape, seed) => [
      prompt,
      { square: "1024x1024 ( 1:1 )", wide: "1280x720 ( 16:9 )", tall: "720x1280 ( 9:16 )" }[shape],
      seed,
      8, // عدد خطوات الرسم
      3, // shift
      false, // لا تختار seed عشوائي، إحنا نختاره
    ],
  },
  {
    id: "qwen",
    name: "Qwen-Image",
    reads: 1000,
    kind: "space",
    note: "للكتابة داخل الصورة",
    page: "https://huggingface.co/spaces/mcp-tools/Qwen-Image-Fast",
    base: "https://mcp-tools-qwen-image-fast.hf.space",
    fn: "generate_image",
    args: (prompt, shape, seed) => [
      prompt,
      seed,
      false,
      { square: "1:1", wide: "16:9", tall: "9:16" }[shape],
      1, // guidance
      8, // عدد الخطوات
    ],
  },
  {
    id: "flux",
    name: "FLUX schnell",
    reads: 1000,
    kind: "space",
    english: true,
    note: "خيالي وفنّي",
    page: "https://huggingface.co/spaces/black-forest-labs/FLUX.1-schnell",
    base: "https://black-forest-labs-flux-1-schnell.hf.space",
    fn: "infer",
    args: (prompt, shape, seed) => {
      const [w, h] = { square: [1024, 1024], wide: [1344, 768], tall: [768, 1344] }[shape];
      return [prompt, seed, false, w, h, 4];
    },
  },
];

// خطأ رسالته جاهزة تنعرض للمستخدم مثل ما هي
class DrawError extends Error {}

// المعاينات (مثل معاينة الملفات جوه التطبيقات) تمنع الصفحة من النت، فنعرفها من هنا
let blocked = false;
globalThis.addEventListener?.("securitypolicyviolation", () => (blocked = true));

async function inPreview() {
  await pause(0.1); // المتصفح يبلغنا بالمنع بعد الخطأ بلحظة
  return blocked || (typeof window !== "undefined" && window.self !== window.top);
}

async function unreachable(advice) {
  return new DrawError(
    (await inPreview())
      ? "إنت فاتح الأداة من معاينة، والمعاينة تمنعها من النت. نزّل الملف وافتحه بمتصفح Chrome."
      : advice,
  );
}

// يترجم أخطاء السيرفر لكلام مفهوم
function explain(raw, token) {
  const text = String(raw || "");
  if (/quota/i.test(text)) {
    const [, h = 0, m = 0] = text.match(/try again in (\d+):(\d+):\d+/i) || [];
    const wait = +h ? `بعد ${+h}:${m} ساعة` : +m ? `بعد ${+m} دقيقة` : "باچر";
    const tip = token ? "" : " وإذا عندك حساب هگنغ فيس، حط التوكن بـ «خيارات زيادة» حتى يزيد رصيدك.";
    return `خلص رصيدك المجاني لليوم على هگنغ فيس. اختار Pollinations وكمّل، أو ارجع ${wait}.${tip}`;
  }
  if (/queue is full|too many/i.test(text)) return "زحمة على هذا الموديل هسه. جرّب بعد دقيقة أو اختار موديل ثاني.";
  if (!text) return "الموديل وگف وما گال ليش. جرّب مرة ثانية أو اختار موديل ثاني.";
  return `الموديل رجّع خطأ: ${text.slice(0, 200)}`;
}

async function request(url, options) {
  let res;
  try {
    res = await fetch(url, options);
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw await unreachable("شبكتك ما توصل لهگنغ فيس. اختار Pollinations، أو جرّب شبكة ثانية.");
  }
  if (res.ok) return res;
  if (res.status === 401 || res.status === 403)
    throw new DrawError("هگنغ فيس رفض التوكن. تأكد منه من «خيارات زيادة»، أو امسحه وجرّب بدونه.");
  if (res.status === 404 || res.status >= 500)
    throw new DrawError("هذا الموديل نايم أو موگوف هسه. اختار موديل ثاني.");
  const body = await res.json().catch(() => ({}));
  throw new DrawError(explain(typeof body.detail === "string" ? body.detail : `HTTP ${res.status}`));
}

// يقرا رسائل السيرفر وحدة وحدة (Server-Sent Events)
async function* readEvents(res) {
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    const parts = buffer.split("\n\n");
    buffer = parts.pop();
    for (const part of parts) if (part.startsWith("data:")) yield JSON.parse(part.slice(5));
  }
}

const pause = (seconds, signal) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, seconds * 1000);
    signal?.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)), { once: true });
  });

// كلمات عراقية المترجم ما يعرفها، نبدلها بالفصحى قبل الترجمة
const FUSHA = {
  چاي: "شاي", گهوة: "قهوة", الگهوة: "المقهى", شط: "نهر", الشط: "النهر", المي: "الماء", مي: "ماء",
  جوه: "داخل", جوا: "داخل", فوگ: "فوق", يم: "بجانب", ويه: "مع", بيها: "فيها", بيه: "فيه", چبير: "كبير",
  چبيرة: "كبيرة", زغير: "صغير", زغيرة: "صغيرة", هواي: "كثير", مال: "", لابس: "يرتدي", لابسة: "ترتدي",
  بزون: "قط", بزونة: "قطة", چلب: "كلب", حلو: "جميل", حلوة: "جميلة", مشحوف: "قارب خشبي", طابوگ: "طوب",
  الطابوگ: "الطوب", سمچة: "سمكة", يسوگ: "يقود", يركض: "يجري", گاعد: "جالس", گاعدة: "جالسة", واگف: "واقف",
  گمر: "قمر", الگمر: "القمر", بالگمر: "على القمر", بالگهوة: "في المقهى", هسه: "الآن",
};

const ARABIC = /[\u0600-\u06ff]/;

// ياخذ أول جزء من النص بدون ما يگص كلمة بالنص
function firstPart(text, limit) {
  text = text.trim();
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit + 1).search(/\s+\S*$/);
  return cut > 0 ? text.slice(0, cut) : text.slice(0, limit);
}

// يقطع النص لقطع ما تعبر الحد، ويفضّل يگص عند نهاية الجملة حتى تطلع الترجمة أحسن
function splitText(text, limit) {
  const chunks = [];
  while (text) {
    let chunk = firstPart(text, limit);
    if (chunk.length < text.length) {
      const sentence = chunk.match(/^[\s\S]*[.،,؛؟!](?=\s|$)/)?.[0];
      if (sentence?.length > limit / 3) chunk = sentence;
    }
    chunks.push(chunk);
    text = text.slice(chunk.length).trim();
  }
  return chunks;
}

// الترجمات السابقة نخزنها، لأن خدمة الترجمة إلها حد يومي وحرام ينحرگ على نفس النص
const memory = {
  load() {
    try { return JSON.parse(localStorage.getItem("ersemli-translations")) || []; } catch { return this.list || []; }
  },
  get(text) {
    return this.load().find(([ar]) => ar === text)?.[1];
  },
  add(text, english) {
    this.list = [[text, english], ...this.load()].slice(0, 100);
    try { localStorage.setItem("ersemli-translations", JSON.stringify(this.list)); } catch {}
  },
};

// يترجم الوصف للإنكليزي بخدمة MyMemory المجانية
async function translate(text, signal) {
  const fusha = text
    .trim()
    .split(/\s+/)
    .map((w) => {
      const [, word, end] = w.match(/^(.*?)([،,.؟!]*)$/);
      return (Object.hasOwn(FUSHA, word) ? FUSHA[word] : word) + end;
    })
    .filter(Boolean)
    .join(" ");
  const parts = [];
  for (const chunk of splitText(fusha, 220)) {
    const known = ARABIC.test(chunk) ? memory.get(chunk) : chunk;
    if (known) {
      parts.push(known);
      continue;
    }
    const query = new URLSearchParams({ q: chunk, langpair: "ar|en" });
    const res = await fetch(`https://api.mymemory.translated.net/get?${query}`, { signal }).catch((err) => {
      if (signal?.aborted) throw err;
    });
    if (!res && (await inPreview())) throw await unreachable();
    const answer = res?.ok ? await res.json() : {};
    const english = answer.responseData?.translatedText;
    if (+answer.responseStatus !== 200 || !english || ARABIC.test(english))
      throw new DrawError(
        "هذا الموديل ما يفهم عربي، وخدمة الترجمة المجانية ما ردّت (يمكن خلص حدها اليومي). اكتب الوصف بالإنكليزي، أو اختار Z-Image.",
      );
    memory.add(chunk, english);
    parts.push(english);
  }
  return parts.join(" ");
}

// يطلب رسمة ويرجعها كملف صورة (Blob).
// onStatus تستلم وحدة من هاي:
//   {stage:"translated", text}  {stage:"wait", seconds}  {stage:"queue", ahead}  {stage:"draw", progress}
async function drawImage({ engine, prompt, style = "", ...rest }) {
  if (engine.english && ARABIC.test(prompt)) {
    // ما نترجم أكثر من اللي يقراه الموديل
    prompt = await translate(firstPart(prompt, engine.reads), rest.signal);
    rest.onStatus?.({ stage: "translated", text: prompt });
  }
  // الستايل بالبداية، لأن الموديل يهمل آخر الوصف إذا چان طويل
  const full = style ? `${style}. ${prompt}` : prompt;
  const run = engine.kind === "space" ? drawOnSpace : drawOnPollinations;
  return run({ engine, prompt: full, ...rest });
}

async function drawOnPollinations({ prompt, shape, seed, signal, onStatus = () => {} }) {
  const [width, height] = { square: [768, 768], wide: [1024, 576], tall: [576, 1024] }[shape];
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(firstPart(prompt, 1500))}?${new URLSearchParams({ width, height, seed, safe: "nsfw" })}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    onStatus({ stage: "draw" });
    let res;
    try {
      res = await fetch(url, { signal });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw await unreachable("ما گدرنا نوصل لـ Pollinations. تأكد من النت، أو جرّب شبكة ثانية.");
    }
    if (res.ok) return res.blob();
    const message = (await res.json().catch(() => ({}))).error?.message || "";
    const [, seconds] = message.match(/retry after (\d+)/i) || [];
    if (!seconds) throw new DrawError(explain(message || `HTTP ${res.status}`));
    // الخدمة تنطي صورة كل 45 ثانية، فننتظر دورنا ونعيد
    for (let left = +seconds + 1; left > 0; left--) {
      onStatus({ stage: "wait", seconds: left });
      await pause(1, signal);
    }
  }
  throw new DrawError("زحمة على Pollinations هسه. جرّب بعد دقيقة أو اختار موديل ثاني.");
}

async function drawOnSpace({ engine, prompt, shape, seed, token, signal, onStatus = () => {} }) {
  const auth = token ? { Authorization: `Bearer ${token}` } : {};
  const api = `${engine.base}/gradio_api`;
  const json = { ...auth, "Content-Type": "application/json" };

  const config = await (await request(`${engine.base}/config`, { headers: auth, signal })).json();
  const target = config.dependencies.find((d) => d.api_name === engine.fn);
  if (!target) throw new DrawError("صاحب الموديل غيّر طريقته وما عاد يشتغل ويانا. اختار موديل ثاني.");

  const session = Math.random().toString(36).slice(2);
  const join = await request(`${api}/queue/join`, {
    method: "POST",
    headers: json,
    signal,
    body: JSON.stringify({
      data: engine.args(prompt, shape, seed),
      fn_index: target.id,
      session_hash: session,
    }),
  });
  const { event_id } = await join.json();

  // إذا المستخدم وگف الرسم، نبلغ السيرفر حتى ما ينحرگ الرصيد
  const cancel = () =>
    fetch(`${api}/cancel`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ event_id, session_hash: session, fn_index: target.id }),
    }).catch(() => {});
  signal?.addEventListener("abort", cancel, { once: true });

  try {
    const stream = await request(`${api}/queue/data?session_hash=${session}`, { headers: auth, signal });
    for await (const msg of readEvents(stream)) {
      if (msg.msg === "estimation") onStatus({ stage: "queue", ahead: msg.rank || 0 });
      if (msg.msg === "process_starts") onStatus({ stage: "draw" });
      if (msg.msg === "progress") {
        const p = msg.progress_data?.at(-1);
        if (p?.length) onStatus({ stage: "draw", progress: p.index / p.length });
      }
      if (msg.msg === "unexpected_error") throw new DrawError(explain(msg.message, token));
      if (msg.msg === "process_completed") {
        if (!msg.success) throw new DrawError(explain(msg.output?.error, token));
        const file = msg.output.data[0];
        if (!file) throw new DrawError(explain(""));
        const url = file.url || `${api}/file=${file.path}`;
        return await (await request(url, { headers: auth, signal })).blob();
      }
    }
    throw new DrawError(explain(""));
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

if (typeof module !== "undefined") module.exports = { ENGINES, DrawError, explain, splitText, translate, drawImage };
