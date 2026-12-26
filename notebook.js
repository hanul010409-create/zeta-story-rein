// 채팅 화면의 단서 카드와 수첩. 화면만 다루고 저장은 chat.js가 한다.
// body 바깥(documentElement)에 붙인다: chat.js가 body의 글자를 AI 답으로 읽으므로, 안에 두면 카드 글자를 답으로 착각한다.

const Notebook = (() => {
  let root = null;
  let open = false;
  let notes = [];
  let diary = null;

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, sans-serif; }
    button { font-size: 12px; padding: 5px 10px; border-radius: 14px; border: 1px solid #6c3cf4; background: #221b38; color: #fff; cursor: pointer; }
    /* 위쪽은 광고 배너와 머리글, 본문이 있어 입력창 위의 빈 줄 가운데에 둔다. */
    .toggle { position: fixed; bottom: 70px; left: 50%; transform: translateX(-50%); z-index: 2147483646; }
    .box { position: fixed; right: 8px; z-index: 2147483647; width: min(300px, calc(100vw - 16px)); background: #1c1b22; color: #fff;
      border: 1px solid #6c3cf4; border-radius: 12px; padding: 12px; font-size: 13px; line-height: 1.5; }
    .list { bottom: 108px; max-height: 55vh; overflow: auto; }
    .card { bottom: 108px; animation: pop .45s ease-out; }
    .card { max-height: 55vh; overflow: auto; }
    .diary { white-space: pre-wrap; margin: 0 0 8px; }
    .title { font-weight: 700; margin-bottom: 4px; }
    .sentence { color: #cfcbe0; margin: 0 0 8px; }
    .row { display: flex; gap: 6px; justify-content: flex-end; }
    .item + .item { border-top: 1px solid #393645; margin-top: 8px; padding-top: 8px; }
    [hidden] { display: none; }
    @keyframes pop { from { transform: translateY(12px) rotateX(70deg); opacity: 0; } to { transform: none; opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
  `;

  // 글자는 항상 textContent로 넣는다 (AI 답을 HTML로 해석하지 않는다).
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function mount() {
    if (root && root.host.isConnected) return root;
    const host = el("div");
    host.id = "zed-notebook";
    document.documentElement.appendChild(host);
    root = host.attachShadow({ mode: "open" });
    const toggle = el("button", "toggle");
    toggle.addEventListener("click", () => {
      open = !open;
      draw();
    });
    root.append(el("style", "", CSS), toggle, el("div", "box list"));
    return root;
  }

  function entry(note) {
    const item = el("div", "item");
    item.append(
      el("div", "title", `${note.icon} ${note.name} · ${note.evidence.turn}번째 대화`),
      el("p", "sentence", note.evidence.sentence)
    );
    return item;
  }

  function diaryEntry(d) {
    const item = el("div", "item");
    item.append(el("div", "title", `📔 ${d.title}`), el("p", "diary", d.text));
    return item;
  }

  // 확인 버튼 하나짜리 카드.
  function plainCard(content) {
    removeCard();
    const card = el("div", "box card");
    const row = el("div", "row");
    const ok = el("button", "", "확인");
    ok.addEventListener("click", () => card.remove());
    row.append(ok);
    card.append(content, row);
    mount().appendChild(card);
  }

  function draw() {
    const r = mount();
    r.querySelector(".toggle").textContent = `수첩 ${notes.length}`;
    const list = r.querySelector(".list");
    list.hidden = !open;
    const items = notes.length ? notes.map(entry) : [el("div", "", "아직 찾은 단서가 없어요.")];
    list.replaceChildren(...items, ...(diary ? [diaryEntry(diary)] : []));
  }

  function removeCard() {
    if (root) root.querySelectorAll(".card").forEach((c) => c.remove());
  }

  return {
    render(on, next, reward) {
      if (!on) {
        if (root) root.host.remove();
        root = null;
        open = false;
        return;
      }
      notes = next;
      diary = reward || null;
      draw();
    },
    notice(title, text) {
      const item = el("div", "item");
      item.append(el("div", "title", `🔒 ${title}`), el("p", "sentence", text));
      plainCard(item);
    },
    diary(d) {
      plainCard(diaryEntry(d));
    },
    card(note, onReject) {
      removeCard();
      const card = el("div", "box card");
      const row = el("div", "row");
      const no = el("button", "", "이건 아니에요");
      no.addEventListener("click", () => {
        card.remove();
        onReject();
      });
      const yes = el("button", "", "확인");
      yes.addEventListener("click", () => card.remove());
      row.append(no, yes);
      card.append(entry(note), row);
      mount().appendChild(card);
    },
  };
})();
