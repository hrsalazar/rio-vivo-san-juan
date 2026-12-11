{
  /* ================= DATOS (editar aquí) ================= */
  const WHATSAPP = "https://chat.whatsapp.com/D2UX41I4ZqY35cYpdnfbaq";
  const SITE = /riovivosanjuan\.org$|github\.io$/.test(location.hostname) ? "https://riovivosanjuan.org/" : (location.protocol.startsWith("http") ? location.origin + location.pathname : "https://riovivosanjuan.org/");
  const TAG = "#RíoVivoSanJuan";

  const COMITES = [
    ["Ecología", "Proponemos y ejecutamos iniciativas ecológicas y tejemos relaciones con distintos sectores para proteger el ambiente."],
    ["Academia y ciencia", "Estrechamos lazos con UNAM-CEIEPAA, UAQ, CIDETEQ, el Instituto Educativo Narciso Bassols y otras instituciones para fortalecer la recuperación de las microcuencas aplicando el método científico."],
    ["Normatividad y vinculación con gobierno", "Vinculamos procesos y relaciones legales con los tres niveles de gobierno, examinamos leyes, programas y normas vigentes, y empujamos acciones concretas con estrategias regenerativas."],
    ["Medios de difusión y divulgación", "Creamos contenido en medios y redes para concientizar, difundir las acciones de rescate y mejorar nuestras prácticas de consumo de los recursos naturales."],
    ["Educación y cultura del agua", "Socializamos la cultura del agua con foros, ferias educativas e informativas en espacios públicos y privados."],
    ["Vinculación social", "Hacemos lazos con otros colectivos ciudadanos y ambientalistas para coordinar acciones en beneficio de la naturaleza y las comunidades."],
    ["Infraestructura", "Damos seguimiento a los compromisos del gobierno municipal de San Juan del Río con la ciudadanía tras las inundaciones de 2021."]
  ];

  const COMPROMISOS = [
    "No tiro nada al drenaje que no sea agua",
    "Voy a la próxima limpieza del río",
    "Cuido el agua en mi casa",
    "Enseño a los niños a querer su río",
    "Comparto para que más gente se sume"
  ];

  const POSTS = [
    ["WhatsApp", `¿Sabías que el agua del río San Juan llega a la presa Centenario, en Tequis, sin el tratamiento adecuado? Y que, si dejamos de enfermarlo, el río sabe sanar.\n\nEl Río San Juan necesita a su gente. Yo ya firmé el pacto “Yo soy Río”. Súmate aquí: ${SITE}`],
    ["Instagram y Facebook", `Este río le dio agua y sombra a nuestros abuelos. Hoy carga nuestra basura. En 2021 se desbordó y nos lo recordó.\n\nYo ya firmé el pacto “Yo soy Río”. ¿Y tú? Sigue a @riovivo.sanjuan y ven a la jornada mensual de limpieza.\n\n${TAG} #YoSoyRío #GuardianesDelRío #LosRíosNoSonBasurero #Tequisquiapan #SanJuanDelRío`],
    ["X / Threads", `El río San Juan nace vivo y sabe sanar, pero Tequis recibe su agua sin el tratamiento adecuado. Firmé el pacto “Yo soy Río” para rescatarlo. Súmate: ${SITE} ${TAG} #GuardianesDelRío`],
    ["Texto de denuncia ante la CONAGUA", "El río San Juan, ubicado en Querétaro, enfrenta una grave contaminación provocada por descargas de aguas residuales sin tratamiento adecuado provenientes de actividades agrícolas e industriales. El vertido constante de contaminantes ha generado eutroficación, afectando la calidad del agua, la biodiversidad y la salud de las comunidades locales en Amealco de Bonfil, San Juan del Río, Tequisquiapan, Ezequiel Montes y Cadereyta de Montes. El incumplimiento de las normas establecidas por la SEMARNAT y la falta de un tratamiento eficaz de las aguas residuales agravan el deterioro del ecosistema, poniendo en riesgo la disponibilidad de agua para consumo humano y agrícola. La contaminación también ha provocado la proliferación de enfermedades y la pérdida de hábitats acuáticos, lo que afecta la regeneración natural del río. Es urgente presentar una denuncia ante la CONAGUA para que se implementen medidas correctivas inmediatas, incluyendo sanciones a los responsables, mejora de las plantas de tratamiento y monitoreo."]
  ];
  // Formulario de Google para recibir ideas de la comunidad. Pega aquí el enlace (forms.gle/… o docs.google.com/forms/…).
  // Mientras esté vacío, el enlace no aparece en el sitio.
  const IDEAS_FORM = "";
  const DENUNCIA_URL = "https://www.instagram.com/riovivo.sanjuan/p/DHEeZ1gyGDF/";

  /* El viaje del agua en dos escalas.
     "local": nuestro tramo, como lo ha recorrido el equipo (nace bien, se enferma, se recupera).
     "cuenca": la vista grande, hasta el Golfo. Es un dato geográfico: no decimos que la contaminación llegue igual al mar. */
  const VISTAS = {
    local: {
      stations: [
        ["Amealco", "Nace con agua digna"],
        ["San Juan del Río", "Recibe descargas sin tratar"],
        ["Presa Centenario", "Tequis recibe el agua así"],
        ["Las Rosas", "Manantiales y quebradas lo oxigenan"]
      ],
      colors: ["#00e2c0", "#ff4f62", "#ff8a1f", "#00e2c0"],
      grad: [[0, "#00e2c0"], [.33, "#8a6d3b"], [.66, "#6b5a2e"], [1, "#00e2c0"]],
      sea: false,
      lead: "Entre Amealco y San Juan del Río, el agua todavía corre digna. Al cruzar la ciudad recibe descargas urbanas e industriales sin el tratamiento adecuado, y esa agua se queda en la presa Centenario, en Tequisquiapan. No es justo que Tequis la reciba así. Río abajo, los manantiales y las quebradas como la de Las Rosas lo vuelven a oxigenar: si dejamos de enfermarlo, el río se recupera.",
      label: "Nuestro tramo del río: nace en Amealco con agua digna, recibe descargas sin tratar en San Juan del Río, se estanca en la presa Centenario en Tequisquiapan y se oxigena en Las Rosas con manantiales y quebradas."
    },
    cuenca: {
      stations: [
        ["Amealco", "Aquí nace el San Juan"],
        ["Tequisquiapan", "Presa Centenario"],
        ["Se une al río Tula", "y nace el Moctezuma"],
        ["Río Pánuco", "Veracruz y Tamaulipas"],
        ["Golfo de México", "frente a Tampico"]
      ],
      colors: ["#00e2c0", "#ff8a1f", "#ffd23f", "#d95fd8", "#00c3f5"],
      grad: [[0, "#00e2c0"], [.25, "#6b5a2e"], [.5, "#00c3f5"], [1, "#00c3f5"]],
      sea: true,
      lead: "El San Juan no está solo: es parte de la cuenca del Pánuco, una de las más grandes de México. Se une al río Tula para formar el Moctezuma, que alimenta al Pánuco y desemboca en el Golfo de México, frente a Tampico. Cuidar nuestro tramo es cuidar una cuenca que da agua a varios estados.",
      label: "La gran cuenca: el río San Juan nace en Amealco, pasa por la presa Centenario en Tequisquiapan, se une al río Tula para formar el Moctezuma, que alimenta al río Pánuco y llega al Golfo de México frente a Tampico."
    }
  };
  let vista = location.hash === "#cuenca" ? "cuenca" : "local";

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (q) => document.querySelector(q);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ================= NAV ================= */
  const nav = $(".nav");
  const onScroll = () => nav.classList.toggle("solid", scrollY > 60);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const SPLASH = ["#00e2c0", "#ff4f62", "#ffd23f", "#d95fd8", "#00c3f5", "#ff8a1f"];

  /* ================= INSTAGRAM: feed, cifras y próxima jornada =================
     Todo viene de data/instagram.json, que actualiza la tarea programada. */
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const parseDay = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
  const fmtDay = (s) => { const d = parseDay(s); return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`; };
  const safeUrl = (u) => /^https:\/\/(www\.)?(instagram|threads)\.com\//.test(String(u)) ? String(u) : "https://www.instagram.com/riovivo.sanjuan/";
  const safeImg = (u) => /^img\/ig\/[\w-]+\.(jpg|jpeg|png|webp)$/.test(String(u)) ? String(u) : "";
  const feedSec = $("#instagram");

  /* Meses sin jornada (clave "AAAA-MM" → aviso). Si el último domingo del mes cae en uno de
     estos, la tarjeta muestra la siguiente jornada con su fecha y el aviso. */
  const SIN_JORNADA = {
    "2026-12": "En diciembre no hay jornada. Esta temporada, cuida el río en tus paseos por Tequis y nos vemos en enero."
  };
  const lastSunday = (y, m) => { const d = new Date(y, m + 1, 0); d.setDate(d.getDate() - d.getDay()); return d; };
  const pausa = (() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    let aviso = "";
    for (let k = 0; k < 4; k++) {
      const d = lastSunday(today.getFullYear(), today.getMonth() + k);
      if (d < today) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      if (SIN_JORNADA[key]) { aviso = SIN_JORNADA[key]; continue; }
      return aviso ? { date: d, aviso } : null;
    }
    return null;
  })();
  if (pausa) {
    const d = pausa.date;
    $("#next-date").textContent = `${DIAS[d.getDay()][0].toUpperCase() + DIAS[d.getDay()].slice(1)} ${d.getDate()} de ${MESES[d.getMonth()]}`;
    $("#next-note").textContent = pausa.aviso + " Confirma la fecha en Instagram o en el grupo de WhatsApp.";
  }

  fetch("data/instagram.json", { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw 0; return r.json(); })
    .then((data) => {
      const posts = (data.posts || []).slice(0, 6);
      const PH = [["#0b3cb4", "#00e2c0"], ["#00c3f5", "#0b3cb4"], ["#d95fd8", "#ffd23f"], ["#ff8a1f", "#0b3cb4"], ["#00e2c0", "#d95fd8"], ["#ff4f62", "#ffd23f"]];
      const placeholder = (i) => {
        const [bg, fg] = PH[i % PH.length];
        const drops = [[-60, 70, 1.6], [-10, 78, 1.2], [40, 72, 1.8], [100, 76, 1.1], [160, 70, 1.5], [220, 74, 1.3], [280, 72, 1.7]]
          .map(([a, r, s]) => `<g transform="translate(160 120) rotate(${a}) translate(0 -${r}) scale(${s})"><use href="#drop" fill="${fg}"/></g>`).join("");
        return `<div class="ig-media ph" style="background:${bg}"><svg viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${drops}</svg><span class="ph-play"></span>`;
      };
      $("#feed-grid").innerHTML = posts.map((p, i) => {
        const img = safeImg(p.image);
        const media = img ? `<div class="ig-media"><img src="${esc(img)}" alt="" loading="lazy">` : placeholder(i);
        return `<a class="ig" href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">
          ${media}<span class="ig-type">${p.type === "reel" ? "Video" : "Publicación"}</span></div>
          <div class="ig-body"><time datetime="${esc(p.date)}">${esc(fmtDay(p.date))}</time><h3>${esc(p.title)}</h3><p>${esc(p.excerpt)}</p></div>
        </a>`;
      }).join("");
      if (data.last_checked) $("#feed-src").textContent = `Actualizado desde Instagram el ${fmtDay(data.last_checked)}.`;

      const st = data.stats;
      if (st) {
        if (st.cleanups != null) $("#st-cleanups").textContent = st.cleanups;
        if (st.participants != null) $("#st-people").textContent = st.participants;
        if (st.tonnes != null) $("#st-tonnes").textContent = st.tonnes;
        if (st.as_of && !st.source_url) {
          $("#st-src").textContent = `Cifras del equipo al ${fmtDay(st.as_of)}.`;
        } else if (st.as_of) {
          const src = $("#st-src");
          src.textContent = `Cifras al ${fmtDay(st.as_of)}, publicadas en `;
          const a = document.createElement("a");
          a.href = safeUrl(st.source_url); a.target = "_blank"; a.rel = "noopener"; a.textContent = "nuestro Instagram";
          src.append(a, ".");
        }
      }

      const nx = data.next_cleanup;
      if (nx) {
        const today = new Date(); today.setHours(0, 0, 0, 0);
        if (nx.date && parseDay(nx.date) >= today) {
          const d = parseDay(nx.date);
          $("#next-date").textContent = `${DIAS[d.getDay()][0].toUpperCase() + DIAS[d.getDay()].slice(1)} ${d.getDate()} de ${MESES[d.getMonth()]}`;
          $("#next-note").textContent = "Fecha confirmada en nuestro Instagram.";
        } else if (nx.rule && !pausa) {
          $("#next-date").textContent = nx.rule;
        }
        if (nx.time) $("#next-time").textContent = nx.time;
        if (nx.place) $("#next-place").textContent = nx.place;
      }
    })
    .catch(() => { $("#feed-grid").hidden = true; });

  /* ================= COMITÉS ================= */
  const bend = '<svg viewBox="0 0 48 30" aria-hidden="true"><path d="M2 28C10 28 14 4 46 4"/></svg>';
  $("#tributaries").innerHTML = COMITES.map(([t, d]) => `<li>${bend}<h3>${esc(t)}</h3><p>${esc(d)}</p></li>`).join("");

  /* ================= VIAJE DEL AGUA ================= */
  const fig = $("#journey");
  const drawJourney = () => {
    const V = VISTAS[vista];
    const N = V.stations.length;
    const W = fig.clientWidth;
    const vertical = W < 720;
    const H = vertical ? 600 : 330;
    if (fig.clientHeight !== H) { fig.style.height = H + "px"; fig.style.minHeight = H + "px"; }
    const pts = [];
    let stations = [], sea = "", labels = "";
    const ts = V.stations.map((_, i) => i / (N - 1));

    if (!vertical) {
      const x0 = 24, x1 = V.sea ? W * .84 : W - 30, yc = H * .46, A = Math.min(46, H * .14);
      const f = (t) => [x0 + (x1 - x0) * t, yc + A * Math.sin(t * Math.PI * 3.1 + .4)];
      for (let i = 0; i <= 120; i++) pts.push(f(i / 120));
      stations = ts.map(f);
      if (V.sea) {
        const sx = x1 - 6;
        let d = `M${W} 0 L${sx} 0`;
        for (let y = 0; y < H; y += 60) d += ` Q${sx - 22} ${y + 30} ${sx} ${y + 60}`;
        sea = `<path d="${d} L${W} ${H} Z" fill="url(#seaG)"/>`;
      }
      labels = stations.map(([x, y], i) => {
        const up = i % 2 === 0;
        const last = i === N - 1;
        const anchor = i === 0 ? "start" : last ? "end" : "middle";
        const lx = last ? (V.sea ? Math.min(x + 10, W - 8) : W - 8) : x;
        const ly = up ? y - 56 : y + 50;
        return `<text x="${lx}" y="${ly}" text-anchor="${anchor}">${esc(V.stations[i][0])}</text><text class="sm" x="${lx}" y="${ly + 19}" text-anchor="${anchor}">${esc(V.stations[i][1])}</text>`;
      }).join("");
    } else {
      const y0 = 20, y1 = V.sea ? H * .86 : H - 40, xc = 46, A = 18;
      const f = (t) => [xc + A * Math.sin(t * Math.PI * 3 + .4), y0 + (y1 - y0) * t];
      for (let i = 0; i <= 120; i++) pts.push(f(i / 120));
      stations = ts.map(f);
      if (V.sea) {
        const sy = y1 - 4;
        let d = `M0 ${H} L0 ${sy}`;
        for (let x = 0; x < W; x += 60) d += ` Q${x + 30} ${sy - 18} ${x + 60} ${sy}`;
        sea = `<path d="${d} L${W} ${H} Z" fill="url(#seaG)"/>`;
      }
      labels = stations.map(([x, y], i) => {
        const ly = V.sea && i === N - 1 ? y - 26 : y;
        return `<text x="96" y="${ly}">${esc(V.stations[i][0])}</text><text class="sm" x="96" y="${ly + 19}">${esc(V.stations[i][1])}</text>`;
      }).join("");
    }

    const path = "M" + pts.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join(" L");
    const dots = stations.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === 0 ? 13 : 9}" fill="${V.colors[i]}" stroke="#fff" stroke-width="4"/>`).join("");
    const dir = vertical ? 'x1="0" y1="0" x2="0" y2="1"' : 'x1="0" y1="0" x2="1" y2="0"';
    const stops = V.grad.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("");
    const drip = `<g id="drip"><path d="M0-10C4.5-3.5 7 1 7 4.5A7 7 0 0 1-7 4.5C-7 1-4.5-3.5 0-10Z" fill="#ffffff" stroke="#051d5e" stroke-width="2"/></g>`;
    const motion = reduce ? "" : `<use href="#drip"><animateMotion dur="11s" repeatCount="indefinite"><mpath href="#riverPath"/></animateMotion></use>`;

    fig.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
      <defs>
        <linearGradient id="rivG" ${dir}>${stops}</linearGradient>
        <linearGradient id="seaG" ${dir}><stop offset="0" stop-color="#00c3f5"/><stop offset="1" stop-color="#0b3cb4"/></linearGradient>
        ${drip}
      </defs>
      ${sea}
      <path d="${path}" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="30" stroke-linecap="round"/>
      <path id="riverPath" d="${path}" fill="none" stroke="url(#rivG)" stroke-width="14" stroke-linecap="round"/>
      ${motion}
      ${dots}
      ${labels}
    </svg>`;
  };
  const setVista = (v) => {
    vista = v;
    document.querySelectorAll(".jt").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vista === v)));
    $("#viaje-lead").textContent = VISTAS[v].lead;
    fig.setAttribute("aria-label", VISTAS[v].label);
    drawJourney();
  };
  document.querySelectorAll(".jt").forEach((b) => b.addEventListener("click", () => setVista(b.dataset.vista)));
  setVista(vista);
  if (vista === "cuenca") $("#rio").scrollIntoView();
  const journeyObs = new ResizeObserver(drawJourney);
  journeyObs.observe(fig);

  /* ================= PACTO "YO SOY RÍO" ================= */
  const nameIn = $("#pledge-name");
  const chipsEl = $("#pledge-chips");
  chipsEl.innerHTML = COMPROMISOS.map((c, i) => `<label class="chip"><input type="radio" name="compromiso" id="comp-${i}" value="${i}" ${i === 0 ? "checked" : ""}><span>${esc(c)}</span></label>`).join("")
    + `<label class="chip chip-own"><input type="radio" name="compromiso" id="comp-own" value="own"><span>+ Escribo mi propia idea</span></label>`;
  const ownBox = $("#own-idea");
  const ownIn = $("#pledge-own");
  const canvas = $("#card");
  const ctx = canvas.getContext("2d");
  const note = $("#pledge-note");

  const splitLines = (text, maxW) => {
    const words = text.split(/\s+/);
    let line = "", lines = [];
    for (const w of words) {
      const test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
    }
    lines.push(line);
    return lines;
  };
  const wrap = (text, x, y, maxW, lh) => {
    const lines = splitLines(text, maxW);
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
    return y + lines.length * lh;
  };

  const drawCard = () => {
    const W = 1080, H = 1350, M = 90;
    const name = nameIn.value.trim();
    const pick = document.querySelector('input[name="compromiso"]:checked')?.value || "0";
    const own = pick === "own";
    const ownText = ownIn.value.trim().replace(/[.\s]+$/, "");
    const comp = own ? (ownText || "Escribe tu idea") : COMPROMISOS[+pick];
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0b3cb4"); g.addColorStop(1, "#072a86");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // ríos
    const ribbons = [["#00e2c0", 1000, 46], ["#00c3f5", 1075, 22], ["rgba(255,255,255,.25)", 1130, 10]];
    for (const [col, yb, lw] of ribbons) {
      ctx.beginPath();
      for (let x = -20; x <= W + 20; x += 10) {
        const y = yb + 50 * Math.sin(x / 150 + yb / 90);
        x === -20 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.stroke();
    }

    // logo con salpicaduras, arriba a la derecha
    const cx = W - 220, cy = 220, R = 150;
    [[-150, .9], [-110, 1.5], [-70, 1.1], [-30, 1.6], [10, 1.2], [50, 1.5], [90, 1], [130, 1.3], [170, .9], [210, 1.4]].forEach(([a, s], i) => {
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(a * Math.PI / 180); ctx.translate(0, -R); ctx.scale(s * 2.4, s * 2.4);
      ctx.fillStyle = SPLASH[i % SPLASH.length];
      ctx.beginPath(); ctx.moveTo(0, -16); ctx.bezierCurveTo(7, -6, 11, 2, 11, 7); ctx.arc(0, 7, 11, 0, Math.PI); ctx.bezierCurveTo(-11, 2, -7, -6, 0, -16); ctx.fill();
      ctx.restore();
    });
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(-.06);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-115, -115, 230, 230, 44) : ctx.rect(-115, -115, 230, 230); ctx.fill();
    if (logo.complete && logo.naturalWidth) ctx.drawImage(logo, -110, -110, 220, 220);
    ctx.restore();

    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#ffffff";
    ctx.font = '800 92px "Baloo 2", sans-serif';
    ctx.fillText("Yo soy", M, 300);
    ctx.fillStyle = "#00e2c0";
    ctx.font = '800 250px "Baloo 2", sans-serif';
    ctx.fillText("Río", M - 8, 520);

    ctx.fillStyle = name ? "#ffffff" : "rgba(255,255,255,.45)";
    ctx.font = '800 84px "Baloo 2", sans-serif';
    let y = wrap(name || "Tu nombre", M, 660, W - 2 * M, 84);
    ctx.fillStyle = "rgba(255,255,255,.8)";
    ctx.font = '400 38px "Nunito", sans-serif';
    ctx.fillText("me comprometo a:", M, y + 14);
    // el compromiso se achica si es largo, para no chocar con los ríos de abajo
    ctx.fillStyle = own && !ownText ? "rgba(255,255,255,.45)" : "#ffffff";
    const top = y + 90, bottom = 905;
    let size = 54;
    for (; size > 30; size -= 4) {
      ctx.font = `800 ${size}px "Nunito", sans-serif`;
      if (top + (splitLines(comp + ".", W - 2 * M).length - 1) * size * 1.22 <= bottom) break;
    }
    ctx.font = `800 ${size}px "Nunito", sans-serif`;
    wrap(comp + ".", M, top, W - 2 * M, Math.round(size * 1.22));

    ctx.fillStyle = "#ffd23f";
    ctx.font = '800 64px "Baloo 2", sans-serif';
    ctx.fillText(TAG, M, H - 110);
    ctx.fillStyle = "rgba(255,255,255,.85)";
    ctx.font = '700 30px "Nunito", sans-serif';
    ctx.fillText("Unid@s por el rescate del Río San Juan · Querétaro", M, H - 60);
  };

  const logo = new Image();
  logo.src = "img/logo.png";
  logo.onload = drawCard;
  Promise.all([
    document.fonts.load('800 92px "Baloo 2"', "Río"),
    document.fonts.load('800 54px "Nunito"'),
    document.fonts.load('400 38px "Nunito"'),
    document.fonts.load('700 30px "Nunito"')
  ]).catch(() => {}).finally(drawCard);
  drawCard();
  nameIn.addEventListener("input", drawCard);
  chipsEl.addEventListener("change", () => {
    const own = $("#comp-own").checked;
    ownBox.hidden = !own;
    if (own) ownIn.focus();
    drawCard();
  });
  ownIn.addEventListener("input", drawCard);

  const cardBlob = () => new Promise((res) => canvas.toBlob(res, "image/png"));
  const download = async () => {
    const blob = await cardBlob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "yo-soy-rio.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const shareText = `Yo soy Río. Me sumo al rescate del Río San Juan. ${TAG} ${SITE}`;

  $("#pledge-download").addEventListener("click", async () => {
    await download();
    note.textContent = "Listo. Súbela a tus historias y etiqueta " + TAG + ".";
  });
  $("#pledge-share").addEventListener("click", async () => {
    const blob = await cardBlob();
    const file = new File([blob], "yo-soy-rio.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: shareText, title: "Yo soy Río" }); note.textContent = "¡Gracias por sumarte! El río se escucha más lejos."; }
      catch (e) { /* cancelado */ }
    } else {
      await download();
      window.open("https://wa.me/?text=" + encodeURIComponent(shareText), "_blank", "noopener");
      note.textContent = "Descargamos tu tarjeta. Adjúntala en el mensaje o en tus historias.";
    }
  });

  if (/^https:\/\/(forms\.gle\/|docs\.google\.com\/forms\/)/.test(IDEAS_FORM)) {
    $("#idea-form-link").href = IDEAS_FORM;
    $("#idea-form").hidden = false;
  }

  /* ================= KIT DE DIFUSIÓN ================= */
  const copy = async (text, btn) => {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    const old = btn.textContent; btn.textContent = "¡Copiado!"; setTimeout(() => (btn.textContent = old), 1600);
  };
  $("#kit").innerHTML = POSTS.map(([t, m], i) => {
    const den = i === POSTS.length - 1;
    const body = den ? `${esc(m.slice(0, 260))}…` : esc(m);
    const more = den ? ` <a href="${DENUNCIA_URL}" target="_blank" rel="noopener" style="color:inherit;font-weight:800">Cómo la presentamos</a>` : "";
    return `<article class="post${den ? " post-denuncia" : ""}"><h3>${esc(t)}</h3><p>${body}${more}</p><button type="button" data-i="${i}">${den ? "Copiar texto de denuncia" : "Copiar mensaje"}</button></article>`;
  }).join("");
  $("#kit").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]");
    if (b) copy(POSTS[+b.dataset.i][1], b);
  });

  const u = encodeURIComponent(SITE), txt = encodeURIComponent("El río San Juan nace vivo y sabe sanar. Súmate a su rescate " + TAG);
  const shares = [
    ["WhatsApp", `https://wa.me/?text=${txt}%20${u}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ["X", `https://twitter.com/intent/tweet?text=${txt}&url=${u}`],
    ["Telegram", `https://t.me/share/url?url=${u}&text=${txt}`]
  ];
  $("#share-row").innerHTML = `<span>Comparte esta página:</span>` +
    shares.map(([n, h]) => `<a href="${h}" target="_blank" rel="noopener">${n}</a>`).join("") +
    `<button type="button" id="copy-link">Copiar enlace</button>`;
  $("#copy-link").addEventListener("click", (e) => copy(SITE, e.currentTarget));
}
