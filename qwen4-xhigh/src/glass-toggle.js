// Hand edit: show or hide the glass dome. Hiding it removes three.js's extra transmission render pass,
// which helps on slower GPUs and in smaller windows.
export function initGlassToggle(scene) {
  const glass = scene.getObjectByName("dome-glass");
  const btn = document.getElementById("orrery-glass");
  if (!glass || !btn) return;
  let on = true;
  const apply = () => {
    glass.visible = on;
    btn.setAttribute("aria-pressed", String(on));
    btn.title = on ? "Hide the glass dome" : "Show the glass dome";
  };
  btn.addEventListener("click", (e) => { e.stopPropagation(); on = !on; apply(); });
  apply();
}
