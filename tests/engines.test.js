const test = require("node:test");
const assert = require("node:assert");
const { ENGINES, DrawError, explain, drawImage } = require("../engines.js");

// سيرفر وهمي: يرد على نفس الطلبات اللي يرد عليها الـ Space الحقيقي
function fakeServer(events) {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    if (url.endsWith("/config"))
      return Response.json({ dependencies: ENGINES.map((e, i) => ({ id: i + 5, api_name: e.fn })) });
    if (url.endsWith("/queue/join")) return Response.json({ event_id: "abc" });
    if (url.includes("/queue/data")) return new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""));
    return new Response("صورة", { headers: { "Content-Type": "image/webp" } });
  };
  return calls;
}

const finished = { msg: "process_completed", success: true, output: { data: [{ url: "https://x.test/a.webp" }, 7] } };

for (const engine of ENGINES) {
  for (const shape of ["square", "wide", "tall"]) {
    test(`${engine.name} يرسم ${shape}`, async () => {
      const calls = fakeServer([{ msg: "estimation", rank: 2 }, { msg: "process_starts" }, finished]);
      const stages = [];
      const blob = await drawImage({ engine, prompt: "قطة", shape, seed: 7, onStatus: (s) => stages.push(s) });
      assert.equal(blob.type, "image/webp");
      assert.deepEqual(stages, [{ stage: "queue", ahead: 2 }, { stage: "draw" }]);
      const { data } = JSON.parse(calls[1].body);
      assert.equal(data[0], "قطة");
      assert.ok(data.includes(7), "لازم ينرسل رقم الرسمة");
      assert.ok(!data.includes(undefined) && !data.includes(null), "كل الخيارات لازم تكون معبية");
      assert.equal(calls[0].headers.Authorization, undefined);
    });
  }
}

test("التوكن ينرسل بس إذا موجود", async () => {
  const calls = fakeServer([finished]);
  await drawImage({ engine: ENGINES[0], prompt: "x", shape: "square", seed: 1, token: "hf_x" });
  assert.ok(calls.every((c) => c.headers.Authorization === "Bearer hf_x"));
});

test("خطأ الرصيد ينترجم ويه وقت الانتظار", async () => {
  const error = "You have exceeded your free ZeroGPU quota (60s requested vs. 0s left). Try again in 3:12:05";
  fakeServer([{ msg: "process_completed", success: false, output: { error } }]);
  await assert.rejects(
    drawImage({ engine: ENGINES[0], prompt: "x", shape: "square", seed: 1 }),
    (e) => e instanceof DrawError && e.message.includes("3:12"),
  );
  assert.ok(explain(error).includes("توكن"));
  assert.ok(!explain(error, "hf_x").includes("توكن"));
});

test("إذا انقطع الاتصال قبل النتيجة يطلع خطأ مفهوم", async () => {
  fakeServer([{ msg: "process_starts" }]);
  await assert.rejects(drawImage({ engine: ENGINES[0], prompt: "x", shape: "square", seed: 1 }), DrawError);
});
