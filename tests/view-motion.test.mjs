import assert from "node:assert/strict";
import test from "node:test";
import { moveView } from "../src/ui/view-motion.js";

test("a skipped view transition commits once before the next navigation", async (t) => {
  const style = () => ({
    removeProperty(name) {
      if (name === "view-transition-name") delete this.viewTransitionName;
    },
  });
  const source = { isConnected: true, style: style() };
  const destination = { isConnected: true, style: style() };
  const page = { dataset: {}, style: style() };
  let commit;
  let skipped = false;
  const { promise, resolve } = Promise.withResolvers();
  globalThis.document = {
    documentElement: page,
    startViewTransition(update) {
      commit = update;
      return { ready: promise, finished: promise, skipTransition: () => { skipped = true; } };
    },
  };
  globalThis.matchMedia = () => ({ matches: false });
  t.after(() => {
    delete globalThis.document;
    delete globalThis.matchMedia;
  });

  const routes = [];
  moveView("open", source, () => {
    routes.push("detail");
    return destination;
  });
  moveView("back", destination, () => routes.push("list"));
  commit();
  resolve();
  await promise;

  assert.equal(skipped, true);
  assert.deepEqual(routes, ["detail", "list"]);
  assert.equal(page.dataset.viewMotion, undefined);
  assert.equal(destination.style.viewTransitionName, undefined);
});
