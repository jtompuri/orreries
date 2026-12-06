// Hand edit: minimise the control panel to a small tab (useful on a phone). The choice is remembered.
const KEY = "orrery-panel-min";
const btn = document.getElementById("orrery-panel-toggle");
if (btn) {
  let min = false;
  try { min = localStorage.getItem(KEY) === "1"; } catch { /* storage blocked: start open */ }
  const apply = () => {
    document.body.classList.toggle("panel-min", min);
    btn.textContent = min ? "\u2630" : "\u2013";
    btn.setAttribute("aria-expanded", String(!min));
    btn.title = min ? "Show controls" : "Hide controls";
  };
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    min = !min;
    try { localStorage.setItem(KEY, min ? "1" : "0"); } catch { /* ignore */ }
    apply();
  });
  apply();
}
