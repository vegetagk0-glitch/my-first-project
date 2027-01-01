// هذا الملف يحچي ويه موديلات الرسم على هگنغ فيس (Spaces مجانية تشتغل على ZeroGPU).
// تريد تضيف موديل جديد؟ ضيف عنصر بقائمة ENGINES وخلص.

const ENGINES = [
  {
    id: "z-image",
    name: "Z-Image",
    note: "السريع، ابدي بيه",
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
    note: "اكتبله بالإنكليزي",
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

// يترجم أخطاء السيرفر لكلام مفهوم
function explain(raw, token) {
  const text = String(raw || "");
  if (/quota/i.test(text)) {
    const [, h = 0, m = 0] = text.match(/try again in (\d+):(\d+):\d+/i) || [];
    const wait = +h ? `بعد ${+h}:${m} ساعة` : +m ? `بعد ${+m} دقيقة` : "باچر";
    const tip = token ? "" : "، أو حط توكن هگنغ فيس من «خيارات زيادة» حتى يزيد رصيدك";
    return `خلص رصيدك المجاني لليوم. جرّب ${wait}${tip}.`;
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
    throw new DrawError("ما گدرنا نوصل للموديل. شوف النت، أو اختار موديل ثاني.");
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

// يطلب رسمة ويرجعها كملف صورة (Blob).
// onStatus تستلم: {stage:"queue", ahead} أو {stage:"draw", progress}
async function drawImage({ engine, prompt, shape, seed, token, signal, onStatus = () => {} }) {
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

if (typeof module !== "undefined") module.exports = { ENGINES, DrawError, explain, drawImage };
