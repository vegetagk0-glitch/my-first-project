// الجدار: لوحة من الطابوگ المزجج.
// وهي فارغة تعرض منظر، ووقت الرسم تنبني طابوگة طابوگة، وبالأخير تتحول للصورة.

function createWall(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: false });
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const GLAZES = ["#0f8f92", "#14a3a1", "#1b3a93", "#2450b8", "#0d7377", "#2450b8", "#14a3a1", "#f7fbfa", "#ffc83d"];
  const MORTAR = "#08484c";

  let bricks = [];
  let W, H, cols, rows;
  let frame = 0;
  let mode = "scene"; // scene | build | image
  let goal = 0; // وين لازم يوصل البناء (0 إلى 1)
  let shown = 0; // وين واصل هسه
  let laid = 0; // عدد الطابوگ المبني
  let picture = null; // الصورة النهائية

  function layout() {
    const box = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = box.width;
    H = box.height;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Math.max(22, Math.round(W / 15));
    const bw = W / cols;
    rows = Math.round(H / (bw * 0.5));
    const bh = H / rows;
    bricks = [];
    for (let r = 0; r < rows; r++) {
      const line = [];
      for (let c = 0; c <= cols; c++) {
        const x = c * bw - (r % 2 ? bw / 2 : 0);
        if (x < W - 1) line.push({ x, y: H - (r + 1) * bh, w: bw, h: bh, r, c });
      }
      if (r % 2) line.reverse(); // البنّاء يروح ويرجع
      bricks.push(...line);
    }
  }

  function lay(b, color) {
    ctx.fillStyle = MORTAR;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    const x = b.x + 0.5, y = b.y + 0.5, w = b.w - 1, h = b.h - 1;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "rgba(255,255,255,.16)";
    ctx.fillRect(x, y, w, 1);
    ctx.fillStyle = "rgba(0,20,40,.16)";
    ctx.fillRect(x, y + h - 1, w, 1);
  }

  const glaze = (b) => GLAZES[Math.abs((b.r * 73856093) ^ (b.c * 19349663)) % GLAZES.length];

  // ياخذ صورة ويرجع دالة تنطي لون كل طابوگة منها
  function sample(source) {
    const small = document.createElement("canvas");
    small.width = cols * 2;
    small.height = rows;
    const s = small.getContext("2d", { willReadFrequently: true });
    s.imageSmoothingQuality = "high";
    s.drawImage(source, 0, 0, small.width, small.height);
    const px = s.getImageData(0, 0, small.width, small.height).data;
    return (b) => {
      const x = Math.min(small.width - 1, Math.max(0, b.c * 2 + (b.r % 2 ? -1 : 0)));
      const i = ((rows - 1 - b.r) * small.width + x) * 4;
      return `rgb(${px[i]},${px[i + 1]},${px[i + 2]})`;
    };
  }

  function redraw() {
    layout();
    ctx.fillStyle = MORTAR;
    ctx.fillRect(0, 0, W, H);
    if (mode === "build") {
      laid = 0;
      advance();
      return;
    }
    const color = sample(mode === "image" ? picture : paintScene(W, H));
    bricks.forEach((b) => lay(b, color(b)));
  }

  function advance() {
    const upTo = Math.floor(shown * bricks.length);
    for (; laid < upTo; laid++) lay(bricks[laid], glaze(bricks[laid]));
  }

  function tick() {
    if (mode !== "build") return;
    shown += (goal - shown) * 0.04;
    advance();
    frame = requestAnimationFrame(tick);
  }

  new ResizeObserver(() => {
    const box = canvas.getBoundingClientRect();
    if (box.width && (box.width !== W || box.height !== H)) redraw();
  }).observe(canvas);

  return {
    scene() {
      cancelAnimationFrame(frame);
      mode = "scene";
      redraw();
    },
    start() {
      cancelAnimationFrame(frame);
      mode = "build";
      goal = shown = 0;
      redraw();
      if (!calm.matches) tick();
    },
    progress(p) {
      goal = Math.max(goal, Math.min(p, 1));
      if (calm.matches && mode === "build") {
        shown = goal;
        advance();
      }
    },
    // يلوّن الطابوگ بألوان الصورة من جوه ليفوگ
    reveal(img, animate) {
      cancelAnimationFrame(frame);
      mode = "image";
      picture = img;
      if (!animate || calm.matches || document.hidden) {
        redraw();
        return Promise.resolve();
      }
      const color = sample(img);
      const begin = performance.now();
      let done = 0;
      return new Promise((resolve) => {
        const step = (now) => {
          if (picture !== img || mode !== "image") return resolve();
          const upTo = Math.floor(Math.min(1, (now - begin) / 900) * bricks.length);
          for (; done < upTo; done++) lay(bricks[done], color(bricks[done]));
          if (done < bricks.length) frame = requestAnimationFrame(step);
          else resolve();
        };
        frame = requestAnimationFrame(step);
      });
    },
  };
}

// المنظر الافتتاحي: ملوية سامراء ونخل على الشط. ينرسم هنا ناعم، وبعدها الجدار يحوله طابوگ.
function paintScene(W, H) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  const u = Math.min(W, H) / 100;
  const shore = H * 0.72;
  const poly = (color, ...points) => {
    g.fillStyle = color;
    g.beginPath();
    points.forEach(([x, y]) => g.lineTo(x, y));
    g.fill();
  };

  const sky = g.createLinearGradient(0, 0, 0, shore);
  sky.addColorStop(0, "#1b3a93");
  sky.addColorStop(0.55, "#2f6fd0");
  sky.addColorStop(1, "#7fd6d2");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);

  // الشمس
  const sunX = W * 0.27, sunY = H * 0.36;
  g.fillStyle = "#ffe08a";
  g.beginPath();
  g.arc(sunX, sunY, 15 * u, 0, 7);
  g.fill();
  g.fillStyle = "#ffc83d";
  g.beginPath();
  g.arc(sunX, sunY, 11.5 * u, 0, 7);
  g.fill();

  // الضفة البعيدة
  g.fillStyle = "#0b5f63";
  g.fillRect(0, shore - 4 * u, W, 5 * u);

  // الملوية: قاعدة عريضة وفوگها طوابق تصغر، والدرج يلتف بنفس الاتجاه
  const mx = W * 0.63;
  let y = shore - 2 * u;
  const block = (half, tall) => {
    const top = y - tall * u, a = half * u;
    poly("#f3dfae", [mx - a, y], [mx + a, y], [mx + a, top], [mx - a, top]);
    poly("#d3a061", [mx + a * 0.3, y], [mx + a, y], [mx + a, top], [mx + a * 0.3, top]);
    return top;
  };
  y = block(29, 6);
  [[23, 11], [18.5, 10.5], [14, 10], [9.5, 9.5]].forEach(([half, tall]) => {
    const top = block(half, tall), a = half * u;
    poly("#8a5527", [mx - a, top], [mx + a, top + 5 * u], [mx + a, top + 8.5 * u], [mx - a, top + 2.5 * u]);
    y = top;
  });
  y = block(5, 7);

  // الشط وانعكاس الشمس
  const river = g.createLinearGradient(0, shore, 0, H);
  river.addColorStop(0, "#14a3a1");
  river.addColorStop(1, "#1b3a93");
  g.fillStyle = river;
  g.fillRect(0, shore, W, H - shore);
  for (let i = 0; i < 7; i++) {
    const w = (20 - i * 1.6) * u;
    g.fillStyle = i % 2 ? "#ffe08a" : "#ffc83d";
    g.fillRect(sunX - w / 2 + (i % 3) * 2 * u, shore + (2 + i * 3.6) * u, w, 1.7 * u);
  }

  // النخل
  const palm = (x, base, tall, lean) => {
    const tx = x + lean * u, ty = base - tall * u;
    g.strokeStyle = "#07373c";
    g.lineCap = "round";
    g.lineWidth = 3 * u;
    g.beginPath();
    g.moveTo(x, base);
    g.quadraticCurveTo(x, (base + ty) / 2, tx, ty);
    g.stroke();
    // سعف يطلع من الراس ويتدلى
    [[-17, 9], [-19, -1], [-13, -10], [-4, -14], [6, -14], [14, -9], [19, 0], [16, 10]].forEach(([dx, dy], i) => {
      g.lineWidth = 2.3 * u;
      g.strokeStyle = i % 2 ? "#12805a" : "#0a4a40";
      g.beginPath();
      g.moveTo(tx, ty);
      g.quadraticCurveTo(tx + dx * 0.55 * u, ty + (dy - 7) * u, tx + dx * u, ty + (dy + 2) * u);
      g.stroke();
    });
  };
  palm(W * 0.1, H * 0.86, 44, 4);
  palm(W * 0.93, H * 0.9, 34, -3);
  poly("#07373c", [0, H], [0, H * 0.84], [W * 0.16, H * 0.86], [W * 0.3, H]);
  poly("#07373c", [W, H], [W, H * 0.87], [W * 0.86, H * 0.89], [W * 0.72, H]);
  return c;
}
