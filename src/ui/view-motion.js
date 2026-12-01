import { reducedMotion } from "../lib/motion.js";

let active;

export function moveView(kind, from, update) {
  if (active) {
    const previous = active;
    previous.transition.skipTransition();
    previous.commit();
    return update();
  }
  if (!kind || !from?.isConnected || reducedMotion() || !document.startViewTransition) return update();

  const page = document.documentElement;
  const isTab = kind.startsWith("tab");
  const name = isTab ? "tab-content" : "detail-surface";
  let to;
  let committed = false;
  const commit = () => {
    if (committed) return;
    committed = true;
    from.style.removeProperty("view-transition-name");
    to = update();
    if (to) {
      to.style.viewTransitionName = name;
      if (isTab) {
        const bottom = to.closest(".view").getBoundingClientRect().bottom;
        const height = Math.max(0, bottom - to.getBoundingClientRect().top);
        page.style.setProperty("--tab-visible-height", `${height}px`);
      }
    }
  };

  page.dataset.viewMotion = kind;
  from.style.viewTransitionName = name;
  const transition = document.startViewTransition(commit);
  active = { transition, commit };

  transition.ready.catch(() => {});
  const finish = () => {
    to?.style.removeProperty("view-transition-name");
    active = null;
    delete page.dataset.viewMotion;
    page.style.removeProperty("--tab-visible-height");
  };
  transition.finished.then(finish, finish);
}
