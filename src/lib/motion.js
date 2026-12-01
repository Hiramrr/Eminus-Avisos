// Muestreo de los resortes de Compose Material 3 Expressive con velocidad inicial cero.
const effect = "linear(0, .088, .259, .435, .587, .706, .795, .859, .904, .936, .957, .972, .981, .988, .992, 1)";
const tokens = {
  "--motion-fast": "280ms linear(0, .112, .350, .608, .824, .974, 1.059, 1.092, 1.091, 1.072, 1.048, 1.025, 1.008, .997, .992, 1)",
  "--motion-spatial-time": "390ms",
  "--motion-spatial-ease": "linear(0, .098, .297, .506, .684, .818, .909, .965, .996, 1.01, 1.015, 1.014, 1.012, 1.009, 1.006, 1)",
  "--motion-spatial": "var(--motion-spatial-time) var(--motion-spatial-ease)",
  "--motion-effect": `185ms ${effect}`,
  "--motion-effect-fast": `120ms ${effect}`,
};

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function setMotionTokens(element) {
  for (const [name, value] of Object.entries(tokens)) element.style.setProperty(name, value);
}

export function addRipples(root, selector) {
  const press = (event) => {
    if (reducedMotion() || !(event.target instanceof Element)) return;
    const button = event.target.closest(selector);
    if (!button || !root.contains(button) || button.disabled || button.closest("[inert]")) return;
    const { left, top, width, height } = button.getBoundingClientRect();
    if (!width || !height) return;
    const w = button.clientWidth;
    const h = button.clientHeight;
    const pointer = event.type === "pointerdown";
    const x = pointer ? (event.clientX - left) * w / width : w / 2;
    const y = pointer ? (event.clientY - top) * h / height : h / 2;
    const radius = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));

    button.querySelector(":scope > .motion-ripple")?.remove();
    const clip = document.createElement("span");
    clip.className = "motion-ripple";
    clip.setAttribute("aria-hidden", "true");
    clip.style.cssText = "position:absolute;inset:0;border-radius:inherit;overflow:hidden;pointer-events:none";
    const wave = document.createElement("span");
    wave.style.cssText = `position:absolute;left:${x - radius}px;top:${y - radius}px;width:${radius * 2}px;height:${radius * 2}px;border-radius:50%;background:currentColor`;
    clip.append(wave);
    button.append(clip);
    const animation = wave.animate(
      [{ transform: "scale(.12)", opacity: .16 }, { transform: "scale(1)", opacity: 0 }],
      { duration: 360, easing: "cubic-bezier(.2, 0, 0, 1)" },
    );
    animation.finished.then(() => clip.remove(), () => clip.remove());
  };

  root.addEventListener("pointerdown", (event) => {
    if (event.isPrimary && event.button === 0) press(event);
  }, true);
  root.addEventListener("click", (event) => {
    if (event.detail === 0) press(event);
  }, true);
}
