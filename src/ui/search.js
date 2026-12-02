import { fold } from "../lib/util.js";
import { announce, h, icon } from "./dom.js";

let nextId = 0;

export function createSearch(onChange) {
  const id = `q-${++nextId}`;
  let query = "";
  let announceTimer;
  return {
    get query() {
      return query;
    },
    clear() {
      query = "";
      clearTimeout(announceTimer);
    },
    matches(...texts) {
      if (!query.trim()) return true;
      const hay = fold(texts.join(" "));
      return fold(query).split(/\s+/).filter(Boolean).every((word) => hay.includes(word));
    },
    announce(count, one, many) {
      clearTimeout(announceTimer);
      if (!query.trim()) return;
      announceTimer = setTimeout(() => {
        announce(count ? `${count} ${count === 1 ? one : many}` : "Sin resultados", "polite");
      }, 350);
    },
    box(placeholder) {
      return h(
        "label",
        { class: "search" },
        icon("search"),
        h("input", {
          id,
          type: "search",
          placeholder,
          value: query,
          autocomplete: "off",
          "aria-label": placeholder,
          oninput: (event) => {
            query = event.target.value;
            onChange();
          },
        }),
      );
    },
  };
}
