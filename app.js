// يربط الصفحة ويه الموديلات (engines.js) والجدار (wall.js)
{
  const $ = (id) => document.getElementById(id);

  const STYLES = [
    ["none", "بدون", ""],
    ["photo", "صورة واقعية", "realistic photograph, natural light, sharp detail"],
    ["cartoon", "كارتون", "playful cartoon illustration, bold outlines, flat bright colors"],
    ["anime", "أنمي", "anime style illustration, clean line art, vivid colors"],
    ["watercolor", "ألوان مائية", "watercolor painting, soft washes, visible paper texture"],
    ["oil", "زيتي", "oil painting on canvas, thick visible brush strokes"],
    ["pencil", "قلم رصاص", "detailed graphite pencil sketch on white paper"],
    ["pixel", "بكسل", "pixel art, 16-bit video game style"],
    ["3d", "مجسّم", "cute 3D render, soft studio lighting, clay material"],
  ];

  const SHAPES = [
    ["square", "مربع", 1],
    ["wide", "عرضي", 16 / 9],
    ["tall", "طولي", 9 / 16],
  ];

  const IDEAS = [
    "قطة برتقالية تشرب چاي على شط دجلة وقت الغروب",
    "رجل فضاء يبيع لبلبي على سطح القمر",
    "سوق بغدادي قديم بالليل، مليان فوانيس ملونة",
    "ديناصور صغير لابس نظارات ويقرا كتاب بالمكتبة",
    "مدينة بابل بالمستقبل، بيها سيارات طايرة وجنائن معلقة",
    "مشحوف بأهوار الجنوب الصبح، والضباب على المي",
    "روبوت عجوز يلعب طاولي بالگهوة",
    "سمكة چبيرة تسبح بين الغيوم فوگ نخيل البصرة",
    "بيت صغير مبني جوه فنجان گهوة",
    "ثور مجنح من الطابوگ الأزرق يمشي بشارع ممطور",
  ];

  const wall = createWall($("wall"));
  let job = null; // الرسمة اللي دتنرسم هسه
  let current = null; // الرسمة المعروضة
  let drawings = [];

  // ---------- الخزن: الصور بـ IndexedDB والإعدادات بـ localStorage ----------

  const settings = {
    load() {
      try { return JSON.parse(localStorage.getItem("ersemli")) || {}; } catch { return {}; }
    },
    save() {
      const values = {
        prompt: $("prompt").value,
        token: $("token").value.trim(),
        style: picked("style"),
        shape: picked("shape"),
        engine: picked("engine"),
      };
      try { localStorage.setItem("ersemli", JSON.stringify(values)); } catch {}
    },
  };

  const database = new Promise((resolve) => {
    try {
      const open = indexedDB.open("ersemli", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("drawings", { keyPath: "id" });
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  async function store(mode, action) {
    const db = await database;
    if (!db) return null;
    return new Promise((resolve) => {
      const tx = db.transaction("drawings", mode);
      const req = action(tx.objectStore("drawings"));
      tx.oncomplete = () => resolve(req.result ?? true);
      tx.onerror = tx.onabort = () => resolve(null);
    });
  }

  // ---------- الواجهة ----------

  const picked = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value;

  function options(box, name, list, selected) {
    const known = list.some((o) => o.value === selected);
    list.forEach((o, i) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = name;
      input.value = o.value;
      input.checked = known ? o.value === selected : i === 0;
      label.append(input, ...o.content);
      box.append(label);
    });
  }

  function make(tag, text) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    return el;
  }

  const ratioOf = (shape) => SHAPES.find(([id]) => id === shape)[2];

  function say(text, bad = false) {
    if ($("status").textContent !== text) $("status").textContent = text; // حتى قارئ الشاشة ما يعيدها كل ثانية
    $("status").parentElement.classList.toggle("bad", bad);
  }

  // إذا الوصف أطول من اللي يقراه الموديل، نگوله قبل ما يرسم
  function checkLength() {
    const engine = ENGINES.find((e) => e.id === picked("engine"));
    const length = $("prompt").value.trim().length;
    const best = ENGINES.reduce((a, b) => (b.reads > a.reads ? b : a));
    const long = length > engine.reads;
    $("length").hidden = !long;
    if (!long) return;
    const tip = best.reads > engine.reads ? `، أو اختار ${best.name} لأن يقرا لحد ${best.reads}` : "";
    const text = `وصفك ${length} حرف، و${engine.name} يقرا أول ${engine.reads} تقريباً ويهمل الباقي. اختصره لأهم شي تريده بالصورة${tip}.`;
    if ($("length").textContent !== text) $("length").textContent = text;
  }

  function showShape(shape) {
    $("frame").style.setProperty("--ratio", ratioOf(shape));
  }

  function markCurrent() {
    for (const button of $("gallery").querySelectorAll("button"))
      button.setAttribute("aria-current", button.dataset.id === String(current?.id));
  }

  // يعرض رسمة على الجدار
  async function show(drawing, animate) {
    current = drawing;
    showShape(drawing.shape);
    const img = $("picture");
    img.classList.remove("show");
    img.hidden = true;
    img.src = drawing.url;
    img.alt = drawing.prompt;
    await img.decode().catch(() => {});
    if (current !== drawing) return;
    await wall.reveal(img, animate);
    if (current !== drawing) return;
    img.hidden = false;
    img.offsetWidth; // حتى يشتغل الانتقال
    img.classList.add("show");

    const ext = (drawing.blob.type.split("/")[1] || "png").replace("jpeg", "jpg");
    $("download").href = drawing.url;
    $("download").download = `ersemli-${drawing.seed}.${ext}`;
    $("actions").hidden = false;
    markCurrent();
  }

  function clearStage() {
    current = null;
    $("picture").hidden = true;
    $("picture").classList.remove("show");
    $("actions").hidden = true;
    markCurrent();
  }

  function renderGallery() {
    $("empty").hidden = drawings.length > 0;
    $("gallery").replaceChildren(
      ...drawings.map((d) => {
        const li = make("li");
        li.style.setProperty("--ratio", ratioOf(d.shape));
        const button = make("button");
        button.type = "button";
        button.dataset.id = d.id;
        button.title = d.prompt;
        const img = make("img");
        img.src = d.url;
        img.alt = d.prompt;
        img.loading = "lazy";
        button.append(img);
        button.onclick = () => {
          if (job) return say("خل الرسمة تخلص أول، أو وگفها.");
          fillForm(d);
          say(`رقم الرسمة ${d.seed}`);
          show(d);
          $("frame").scrollIntoView({ block: "center", behavior: "smooth" });
        };
        li.append(button);
        return li;
      }),
    );
    markCurrent();
  }

  // يرجّع إعدادات رسمة قديمة للفورم حتى تعدل عليها
  function fillForm(d) {
    $("prompt").value = d.prompt;
    for (const name of ["style", "shape", "engine"]) {
      const input = document.querySelector(`input[name="${name}"][value="${d[name]}"]`);
      if (input) input.checked = true;
    }
    settings.save();
    checkLength();
  }

  // ---------- الرسم ----------

  async function draw() {
    const prompt = $("prompt").value.trim();
    if (!prompt) return $("prompt").focus();
    settings.save();

    const shape = picked("shape");
    const style = picked("style");
    const engine = ENGINES.find((e) => e.id === picked("engine"));
    const fixed = $("seed").value.trim();
    const seed = fixed ? +fixed : Math.floor(Math.random() * 1e6);
    const suffix = STYLES.find(([id]) => id === style)[2];

    const mine = (job = new AbortController());
    clearStage();
    showShape(shape);
    wall.start();
    $("go").textContent = "وگف";
    $("go").classList.add("busy");
    say("دنتصل بالموديل…");
    wall.progress(0.05);
    $("frame").scrollIntoView({ block: "nearest", behavior: "smooth" });

    // إذا السيرفر ما گال وين وصل، نخلي البناء يمشي شوية شوية
    const begin = Date.now();
    let drawingSince = 0;
    let waiting = 0; // ثواني الانتظار إذا الخدمة تريد دور
    let english = ""; // الوصف بعد الترجمة، إذا انترجم
    const timer = setInterval(() => {
      const now = Date.now();
      $("clock").textContent = waiting ? `باقي ${waiting} ث` : `${Math.round((now - begin) / 1000)} ث`;
      if (drawingSince) wall.progress(0.12 + 0.78 * (1 - Math.exp(-(now - drawingSince) / 9000)));
    }, 500);

    try {
      const blob = await drawImage({
        engine,
        prompt,
        style: suffix,
        shape,
        seed,
        token: $("token").value.trim(),
        signal: mine.signal,
        onStatus({ stage, ahead, progress, seconds, text }) {
          waiting = stage === "wait" ? seconds : 0;
          if (stage === "translated") {
            english = text;
            wall.progress(0.1);
          } else if (stage === "wait") {
            drawingSince = 0;
            say("ننتظر دورنا بالسره");
          } else if (stage === "queue") {
            say(ahead > 0 ? `بالسره، گدامك ${ahead}` : "إجه سرهك");
            wall.progress(0.08);
          } else {
            if (!drawingSince) {
              drawingSince = Date.now();
              say(english ? `ديرسم: ${english}` : "ديرسم…");
            }
            if (progress) wall.progress(0.12 + progress * 0.83);
          }
        },
      });
      const drawing = { id: Date.now(), prompt, style, shape, engine: engine.id, seed, blob };
      const saved = await store("readwrite", (s) => s.put(drawing));
      drawing.url = URL.createObjectURL(blob);
      drawings.unshift(drawing);
      renderGallery();
      say(saved ? `خلصت. رقم الرسمة ${seed}` : "خلصت، بس المتصفح ما خلانا نحفظها. نزّلها قبل ما تسد الصفحة.");
      await show(drawing, true);
    } catch (err) {
      wall.scene();
      if (err.name === "AbortError") say("وگفنا الرسم.");
      else if (err instanceof DrawError) say(err.message, true);
      else {
        console.error(err);
        say("صار خطأ بالصفحة نفسها. حدّثها وجرّب مرة ثانية.", true);
      }
    } finally {
      clearInterval(timer);
      $("clock").textContent = "";
      $("go").textContent = "ارسم";
      $("go").classList.remove("busy");
      job = null;
    }
  }

  // ---------- البداية ----------

  const saved = settings.load();
  options($("styles"), "style", STYLES.map(([value, name]) => ({ value, content: [name] })), saved.style);
  options(
    $("shapes"),
    "shape",
    SHAPES.map(([value, name, ratio]) => {
      const icon = make("i");
      icon.style.setProperty("--ratio", ratio);
      return { value, content: [icon, name] };
    }),
    saved.shape,
  );
  options(
    $("engines"),
    "engine",
    ENGINES.map((e) => ({ value: e.id, content: [make("span", e.name), make("small", e.note)] })),
    saved.engine,
  );
  $("prompt").value = saved.prompt || "";
  $("token").value = saved.token || "";
  ENGINES.forEach((e, i) => {
    const link = make("a", e.name);
    link.href = e.page;
    link.target = "_blank";
    link.rel = "noopener";
    $("credits").append(i ? "، " : "", link);
  });

  showShape(picked("shape"));
  checkLength();
  wall.scene();

  // نعتمد على ضغطة الزر مو على إرسال الفورم، لأن بعض المعاينات تمنع الإرسال
  $("go").onclick = () => (job ? job.abort() : draw());
  $("form").addEventListener("submit", (e) => e.preventDefault());
  $("form").addEventListener("change", (e) => {
    settings.save();
    checkLength();
    // غيّر شكل الجدار مباشرة إذا ماكو رسمة معروضة
    if (e.target.name === "shape" && !job && !current) showShape(e.target.value);
  });
  $("prompt").addEventListener("input", () => {
    settings.save();
    checkLength();
  });
  $("prompt").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !job) draw();
  });
  // نقبل أرقام عربية (٠-٩) ونشيل أي شي مو رقم
  $("seed").addEventListener("input", (e) => {
    e.target.value = e.target.value.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\D/g, "");
  });
  $("idea").onclick = () => {
    const others = IDEAS.filter((idea) => idea !== $("prompt").value);
    $("prompt").value = others[Math.floor(Math.random() * others.length)];
    settings.save();
    checkLength();
  };
  $("again").onclick = () => {
    fillForm(current);
    $("seed").value = ""; // رقم جديد حتى تطلع نسخة مختلفة
    draw();
  };
  $("remove").onclick = async () => {
    const gone = current;
    await store("readwrite", (s) => s.delete(gone.id));
    drawings = drawings.filter((d) => d !== gone);
    URL.revokeObjectURL(gone.url);
    clearStage();
    wall.scene();
    renderGallery();
    say("انمسحت.");
  };

  store("readonly", (s) => s.getAll()).then((rows) => {
    if (!Array.isArray(rows)) return;
    const old = rows.reverse().map((d) => ({ ...d, url: URL.createObjectURL(d.blob) }));
    drawings = [...drawings, ...old];
    renderGallery();
  });
}
