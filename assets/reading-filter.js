const filter = document.querySelector(".reading-filter");
const buttons = [...filter.querySelectorAll("button[data-filter]")];
const cards = [...document.querySelectorAll(".reading-cards .column-card:not([hidden])")];
const status = filter.querySelector(".reading-filter-status");
const categories = new Set(buttons.map((button) => button.dataset.filter));

if (cards.some((card) => !card.dataset.publication || !categories.has(card.dataset.publication))) {
  throw new Error("文章缺少有效的出版形式分類");
}

function selectFilter(selected = null) {
  let visible = 0;
  for (const card of cards) {
    card.hidden = selected !== null && card.dataset.publication !== selected;
    if (!card.hidden) visible += 1;
  }
  for (const button of buttons) {
    button.setAttribute("aria-pressed", String(button.dataset.filter === selected));
  }
  status.textContent = visible ? `顯示 ${visible} 篇文章` : "此分類目前沒有文章。";
}

for (const button of buttons) {
  button.addEventListener("click", () => {
    selectFilter(button.getAttribute("aria-pressed") === "true" ? null : button.dataset.filter);
  });
}
selectFilter();
filter.hidden = false;
