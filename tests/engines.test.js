const test = require("node:test");
const assert = require("node:assert");
const { ENGINES, DrawError, explain, splitText, translate, drawImage } = require("../engines.js");

const SPACES = ENGINES.filter((e) => e.kind === "space");
const pollinations = ENGINES.find((e) => e.kind === "pollinations");

// سيرفر وهمي: يرد على نفس الطلبات اللي يرد عليها الـ Space الحقيقي
function fakeServer(events) {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    if (url.endsWith("/config"))
      return Response.json({ dependencies: SPACES.map((e, i) => ({ id: i + 5, api_name: e.fn })) });
    if (url.endsWith("/queue/join")) return Response.json({ event_id: "abc" });
    if (url.includes("/queue/data")) return new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""));
    return new Response("صورة", { headers: { "Content-Type": "image/webp" } });
  };
  return calls;
}

const finished = { msg: "process_completed", success: true, output: { data: [{ url: "https://x.test/a.webp" }, 7] } };

for (const engine of SPACES) {
  for (const shape of ["square", "wide", "tall"]) {
    test(`${engine.name} يرسم ${shape}`, async () => {
      const calls = fakeServer([{ msg: "estimation", rank: 2 }, { msg: "process_starts" }, finished]);
      const stages = [];
      const blob = await drawImage({ engine, prompt: "cat", style: "oil", shape, seed: 7, onStatus: (s) => stages.push(s) });
      assert.equal(blob.type, "image/webp");
      assert.deepEqual(stages, [{ stage: "queue", ahead: 2 }, { stage: "draw" }]);
      const { data } = JSON.parse(calls[1].body);
      assert.equal(data[0], "oil. cat");
      assert.ok(data.includes(7), "لازم ينرسل رقم الرسمة");
      assert.ok(!data.includes(undefined) && !data.includes(null), "كل الخيارات لازم تكون معبية");
      assert.equal(calls[0].headers.Authorization, undefined);
    });
  }
}

test("التوكن ينرسل بس إذا موجود", async () => {
  const calls = fakeServer([finished]);
  await drawImage({ engine: SPACES[0], prompt: "x", shape: "square", seed: 1, token: "hf_x" });
  assert.ok(calls.every((c) => c.headers.Authorization === "Bearer hf_x"));
});

test("خطأ الرصيد ينترجم ويه وقت الانتظار", async () => {
  const error = "You have exceeded your free ZeroGPU quota (60s requested vs. 0s left). Try again in 3:12:05";
  fakeServer([{ msg: "process_completed", success: false, output: { error } }]);
  await assert.rejects(
    drawImage({ engine: SPACES[0], prompt: "x", shape: "square", seed: 1 }),
    (e) => e instanceof DrawError && e.message.includes("3:12"),
  );
  assert.ok(explain(error).includes("توكن"));
  assert.ok(!explain(error, "hf_x").includes("توكن"));
});

test("إذا انقطع الاتصال قبل النتيجة يطلع خطأ مفهوم", async () => {
  fakeServer([{ msg: "process_starts" }]);
  await assert.rejects(drawImage({ engine: SPACES[0], prompt: "x", shape: "square", seed: 1 }), DrawError);
});

// يبدل fetch بدالة ويرجع قائمة الروابط المطلوبة
function fakeFetch(reply) {
  const urls = [];
  globalThis.fetch = async (url) => (urls.push(new URL(url)), reply(new URL(url), urls.length));
  return urls;
}
const translated = (text) => Response.json({ responseStatus: 200, responseData: { translatedText: text } });

test("الوصف العربي ينترجم قبل ما يروح لموديل ما يفهم عربي", async () => {
  const urls = fakeFetch((url) => (url.host.includes("mymemory") ? translated("a cat drinking tea") : new Response("صورة")));
  await drawImage({ engine: pollinations, prompt: "بزونة تشرب چاي", style: "oil", shape: "tall", seed: 3 });
  assert.equal(urls[0].searchParams.get("q"), "قطة تشرب شاي");
  assert.equal(decodeURIComponent(urls[1].pathname), "/prompt/oil. a cat drinking tea");
  assert.equal(urls[1].searchParams.get("seed"), "3");
});

test("الوصف الإنكليزي ما يمر بالترجمة", async () => {
  const urls = fakeFetch(() => new Response("صورة"));
  await drawImage({ engine: pollinations, prompt: "a cat", shape: "square", seed: 3 });
  assert.equal(urls.length, 1);
});

test("النص الطويل ينقطع عند نهاية الجملة وما يضيع منه شي", () => {
  const text = Array(12).fill("مدينة قديمة بيها نهر طويل وجسر خشبي.").join(" ");
  const chunks = splitText(text, 220);
  assert.ok(chunks.length > 1 && chunks.every((c) => c.length <= 220 && c.endsWith(".")));
  assert.equal(chunks.join(" "), text);
  const noStops = Array(80).fill("مدينة").join(" ");
  assert.equal(splitText(noStops, 220).join(" "), noStops);
  assert.equal(splitText("ا".repeat(500), 220).join("").length, 500);
});

test("نترجم بس الجزء اللي يقراه الموديل", async () => {
  const urls = fakeFetch((url) => (url.host.includes("mymemory") ? translated("ok") : new Response("صورة")));
  await drawImage({ engine: pollinations, prompt: "نخلة عالية جداً ".repeat(300), shape: "square", seed: 3 });
  const sent = urls.slice(0, -1).map((u) => u.searchParams.get("q")).join(" ");
  assert.ok(sent.length > pollinations.reads * 0.8 && sent.length <= pollinations.reads);
});

test("نفس الوصف ما ينترجم مرتين", async () => {
  const urls = fakeFetch(() => translated("a tall palm tree"));
  assert.equal(await translate("نخلة عالية بالحديقة"), "a tall palm tree");
  assert.equal(await translate("نخلة عالية بالحديقة"), "a tall palm tree");
  assert.equal(urls.length, 1);
});

test("إذا الترجمة وگفت يطلع خطأ مفهوم", async () => {
  fakeFetch(() => new Response("{}", { status: 429 }));
  await assert.rejects(drawImage({ engine: pollinations, prompt: "كلب", shape: "square", seed: 3 }), DrawError);
});

test("Pollinations ينتظر دوره ويعيد المحاولة", async () => {
  const stages = [];
  fakeFetch((_, n) =>
    n === 1
      ? Response.json({ error: { message: "Free limit reached. Retry after 0s" } }, { status: 402 })
      : new Response("صورة"),
  );
  await drawImage({ engine: pollinations, prompt: "cat", shape: "wide", seed: 3, onStatus: (s) => stages.push(s.stage) });
  assert.deepEqual(stages, ["draw", "wait", "draw"]);
});
