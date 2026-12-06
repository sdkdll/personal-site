/* ============================================================
   sdk.dll — JavaScript
   ============================================================ */

(() => {
  "use strict";

  // ---------- Navbar activo según la ruta ----------
  const setActiveNav = () => {
    const path = window.location.pathname.split("/").pop() || "index.html";
    const links = document.querySelectorAll(".nav-links a");
    links.forEach((a) => {
      const href = a.getAttribute("href").split("/").pop();
      if (href === path) {
        a.classList.add("is-active");
      } else {
        a.classList.remove("is-active");
      }
    });
  };

  // ---------- Fondo: lluvia de partículas (canvas) ----------
  // Tres capas de profundidad, canvas a la resolucion de la pantalla y
  // pausa cuando la pestana no se ve.
  const initRain = () => {
    const canvas = document.getElementById("canvas-bg");
    if (!canvas) return;

    // Si el usuario pide menos movimiento, no dibujamos nada.
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      canvas.remove();
      return;
    }

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    // El color de la lluvia sale del acento del tema: si cambias --accent
    // en css/style.css, la lluvia cambia con el.
    const accent = (getComputedStyle(document.documentElement)
      .getPropertyValue("--accent") || "#d8c5a1").trim();
    const rgb = hexToRgb(accent);

    let width = 0;
    let height = 0;
    let dpr = 1;
    let drops = [];
    let raf = 0;
    let running = false;

    const MAX_DROPS = 260;
    const LAYERS = [
      { depth: 0.35, count: 0.5, width: 0.8, alpha: 0.26 },
      { depth: 0.65, count: 0.32, width: 1.05, alpha: 0.38 },
      { depth: 1.0, count: 0.18, width: 1.5, alpha: 0.58 }
    ];

    class Drop {
      constructor(layer) {
        this.layer = layer;
        this.reset(true);
      }

      reset(spread) {
        const l = this.layer;
        this.x = Math.random() * width;
        this.y = spread ? Math.random() * height : Math.random() * -height * 0.4;
        this.len = (12 + Math.random() * 30) * l.depth;
        this.speed = (2.2 + Math.random() * 2.6) * l.depth + l.depth * 1.4;
        this.drift = (Math.random() - 0.5) * 0.9;
        this.alpha = l.alpha * (0.55 + Math.random() * 0.45);
      }

      update() {
        this.y += this.speed;
        this.x += this.drift;
        if (this.y > height + this.len) {
          this.x = Math.random() * width;
          this.reset(false);
        }
      }

      draw() {
        ctx.beginPath();
        ctx.moveTo(this.x, this.y);
        ctx.lineTo(this.x - this.len * 0.22, this.y + this.len);
        ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${this.alpha})`;
        ctx.lineWidth = this.layer.width;
        ctx.lineCap = "round";
        ctx.stroke();
      }
    }

    function hexToRgb(hex) {
      const h = String(hex).replace("#", "").trim();
      const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
      const n = parseInt(full.slice(0, 6), 16);
      if (Number.isNaN(n)) return { r: 216, g: 197, b: 161 };
      return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    }

    const build = () => {
      drops = [];
      const area = width * height;
      const density = Math.min(1, area / (1280 * 720));
      LAYERS.forEach((layer) => {
        const n = Math.round(area / 7000 * layer.count * density);
        for (let i = 0; i < n && drops.length < MAX_DROPS; i++) {
          drops.push(new Drop(layer));
        }
      });
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
    };

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 180);
    });

    const frame = () => {
      ctx.clearRect(0, 0, width, height);
      for (const d of drops) {
        d.update();
        d.draw();
      }
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(frame);
    };

    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    // No gastamos CPU con la pestana en segundo plano.
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stop(); else start();
    });

    resize();
    if (document.hidden) stop(); else start();
  };

  // ---------- Reveal al scroll ----------
  let revealObserver = null;

  const initReveal = () => {
    if (revealObserver) revealObserver.disconnect();
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) entry.target.classList.add("visible");
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -60px 0px" }
    );
    document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));
  };

  // ---------- Imagenes con placeholder (skeleton) ----------
  // Una foto dentro de .sk-img permanece oculta hasta que carga de verdad.
  const revealImage = (img) => {
    if (!img) return;
    const done = () => {
      img.classList.add('is-loaded');
      if (img.parentElement) img.parentElement.classList.add('is-loaded');
    };
    if (img.complete && img.naturalWidth > 0) {
      done();
      return;
    }
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  };

  const initSkeletons = () => {
    document.querySelectorAll('.sk-img > img').forEach(revealImage);
  };

  document.addEventListener("DOMContentLoaded", () => {
    setActiveNav();
    initRain();
    initReveal();
    initSkeletons();
  });

  // Al navegar sin recarga hay que repintar lo que depende del DOM
  document.addEventListener("page:change", () => {
    setActiveNav();
    initReveal();
    initSkeletons();
  });
})();

