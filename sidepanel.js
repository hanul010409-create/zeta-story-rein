// 크리에이터용 사이드 패널. 상태는 steps 배열 하나이고, 바뀔 때마다 저장하고 다시 그린다.
// 저장소 키: draft(플롯 내용·결말 원문), story(chat.js가 읽는 설계), enabled, rooms(대화방별 진행), currentRoom

const $ = (id) => document.getElementById(id);
let steps = []; // [{ goal, clue, words: [], minTurns, maxTurns }] — 턴이 비어 있으면 기본값

// ---------- 저장 ----------
function endingLines() {
  return $("endings").value.split("\n").map((e) => e.trim()).filter(Boolean);
}

function cleanSteps() {
  return steps.map((s) => ({
    goal: s.goal.trim(),
    clue: s.clue.trim(),
    words: s.words.map((w) => w.trim()).filter(Boolean),
    minTurns: toTurns(s.minTurns),
    maxTurns: toTurns(s.maxTurns),
  }));
}

// 빈 칸이나 숫자가 아니면 undefined(=기본값)로 둔다.
function toTurns(v) {
  const n = parseInt(v, 10);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}

function save() {
  chrome.storage.local.set({
    draft: { plot: $("plot").value, endings: $("endings").value },
    story: {
      endings: endingLines(),
      steps: cleanSteps(),
      character: $("character").value.trim(),
      totalTurns: toTurns($("total").value),
    },
  });
}

async function load() {
  const s = await chrome.storage.local.get(["draft", "story", "enabled"]);
  if (s.draft) {
    $("plot").value = s.draft.plot || "";
    $("endings").value = s.draft.endings || "";
    // 0.1 버전에서 저장한 퀘스트 문장 목록이 있으면 단계로 옮긴다.
    if (!s.story && Array.isArray(s.draft.quests)) {
      steps = s.draft.quests.map((q) => ({ goal: q, clue: "", words: [] }));
    }
  }
  if (s.story && Array.isArray(s.story.steps)) {
    steps = s.story.steps.map((x) => ({
      goal: x.goal || "",
      clue: x.clue || "",
      words: x.words || [],
      minTurns: x.minTurns,
      maxTurns: x.maxTurns,
    }));
  }
  $("enabled").checked = !!s.enabled;
  $("character").value = (s.story && s.story.character) || "";
  $("total").value = (s.story && s.story.totalTurns) ?? "";
}

// ---------- 화면 ----------
function renderErrors(listEl, messages) {
  listEl.innerHTML = "";
  messages.forEach((m) => {
    const li = document.createElement("li");
    li.textContent = m;
    listEl.appendChild(li);
  });
}

function field(labelText, value, placeholder, onInput) {
  const label = document.createElement("label");
  label.textContent = labelText;
  const input = document.createElement("input");
  input.type = "text";
  input.value = value;
  input.placeholder = placeholder;
  input.addEventListener("input", () => onInput(input.value));
  return [label, input];
}

// 단계 속도: 최소 턴(이보다 빨리 넘기지 않음), 최대 턴(이 턴에 강제 마무리)
function paceRow(s) {
  const row = document.createElement("div");
  row.className = "pace";
  const make = (text, key, fallback) => {
    const label = document.createElement("label");
    label.textContent = text;
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.max = "99";
    input.value = s[key] ?? "";
    input.placeholder = String(fallback);
    input.addEventListener("input", () => {
      s[key] = input.value;
      changed();
    });
    label.appendChild(input);
    return label;
  };
  // 비워 두면 "전체 턴 ÷ 단계 수"로 자동 계산된 값을 흐리게 보여 준다.
  const d = storyDefaults({ steps, totalTurns: toTurns($("total").value) });
  row.append(make("최소 턴", "minTurns", d.min), make("최대 턴", "maxTurns", d.max));
  return row;
}

function iconButton(label, onClick) {
  const b = document.createElement("button");
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

function render() {
  const errors = validateQuests(steps.map((s) => s.goal));
  const errorIndexes = new Set(errors.map((e) => e.index));
  const box = $("steps");
  box.innerHTML = "";

  steps.forEach((s, i) => {
    const card = document.createElement("div");
    card.className = "step" + (errorIndexes.has(i) ? " error" : "");

    const head = document.createElement("div");
    head.className = "head";
    const title = document.createElement("span");
    title.textContent = `${i + 1}단계`;
    head.append(title, iconButton("↑", () => move(i, -1)), iconButton("↓", () => move(i, 1)), iconButton("✕", () => remove(i)));

    const count = document.createElement("div");
    count.className = "count";
    count.textContent = `${questLength(s.goal.trim())}/${MAX_LENGTH}`;

    const [gl, gi] = field("목표 (제타 퀘스트로도 들어감)", s.goal, "예: 🏚 스프링힐 마을 탐방하기", (v) => {
      s.goal = v;
      count.textContent = `${questLength(v.trim())}/${MAX_LENGTH}`;
      changed();
    });
    gi.addEventListener("change", render);
    const [cl, ci] = field("반드시 드러날 단서", s.clue, "예: 노인이 빨간 실로 묶인 열쇠를 건넨다", (v) => {
      s.clue = v;
      changed();
    });
    const [wl, wi] = field("완료 단어 (쉼표로 구분)", s.words.join(", "), "예: 열쇠", (v) => {
      // 공백을 지워 둔다. 다시 그릴 때 ", "로 이어 붙여 공백이 계속 늘던 문제, 전각 쉼표·가운뎃점 (12-16 리뷰 L5)
      s.words = v.split(/[,，、]/).map((w) => w.trim());
      changed();
    });

    card.append(head, gl, gi, count, cl, ci, wl, wi, paceRow(s));
    box.appendChild(card);
  });

  $("add").disabled = steps.length >= MAX_QUESTS;
  renderValidation();
  renderProgress();
}

function renderValidation() {
  const errors = validateQuests(steps.map((s) => s.goal));
  const messages = errors.map((e) => (e.index === -1 ? e.message : `${e.index + 1}단계 목표: ${e.message}`));
  steps.forEach((s, i) => {
    if (s.goal.trim() && !s.clue.trim()) messages.push(`${i + 1}단계: 단서가 비어 있어요. 비워 두면 목표만으로 이끌어요.`);
    const min = toTurns(s.minTurns);
    const max = toTurns(s.maxTurns);
    if (min !== undefined && max !== undefined && max < min) messages.push(`${i + 1}단계: 최대 턴이 최소 턴보다 작아요. 최소 턴에 강제 마무리합니다.`);
  });
  if (!$("character").value.trim()) messages.push("캐릭터 이름이 비어 있어요. 비워 두면 다른 캐릭터와의 대화에도 지침이 붙어요.");
  renderErrors($("step-errors"), messages);
  renderErrors($("ending-errors"), $("endings").value.trim() ? validateEndings($("endings").value.split("\n")) : []);
  $("fill").disabled = errors.length > 0;
  $("copy").disabled = steps.length === 0;
}

function changed() {
  save();
  renderValidation();
  renderProgress(); // 단계 목표가 바뀌면 진행 표시도 다시 그린다
}

async function renderProgress() {
  // 진행은 대화방마다 따로 저장된다. 가장 최근에 플레이한 대화방의 진행을 보여준다.
  const { rooms, currentRoom } = await chrome.storage.local.get(["rooms", "currentRoom"]);
  const p = ((rooms || {})[currentRoom] || {}).progress || START_PROGRESS;
  const total = steps.length;
  $("progress").textContent =
    total === 0
      ? "진행: 단계를 먼저 정해 주세요."
      : p.stepIndex >= total
        ? `진행: 모든 단계를 지남 → 결말로 이끄는 중`
        : `진행: ${p.stepIndex + 1}/${total}단계 '${steps[p.stepIndex].goal}', 이 단계 ${p.turnsInStep}턴째` +
          (p.clueShown ? " (단서 나옴, 최소 턴을 채우는 중)" : "");
}
chrome.storage.onChanged.addListener((changes) => {
  if (changes.rooms || changes.currentRoom) renderProgress();
});

// ---------- 단계 편집 ----------
function move(i, delta) {
  const j = i + delta;
  if (j < 0 || j >= steps.length) return;
  [steps[i], steps[j]] = [steps[j], steps[i]];
  save();
  render();
}

function remove(i) {
  steps.splice(i, 1);
  save();
  render();
}

// ---------- 제타 탭과 통신 ----------
function setStatus(text, kind) {
  $("status").textContent = text;
  $("status").className = kind || "";
}

async function sendToZetaTab(message) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !tab.url.startsWith("https://zeta-ai.io/")) {
    return { ok: false, reason: "지금 보고 있는 탭이 제타가 아니에요." };
  }
  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch {
    return { ok: false, reason: "제타 페이지를 새로고침한 뒤 다시 눌러 주세요." };
  }
}

// ---------- 버튼 ----------
$("read").addEventListener("click", async () => {
  const res = await sendToZetaTab({ type: "READ_PLOT" });
  if (!res.ok) return setStatus(res.reason, "fail");
  const character = res.characterName || res.characterDescription ? `캐릭터 ${res.characterName}: ${res.characterDescription}` : "";
  $("plot").value = [res.title, res.description, character].filter(Boolean).join("\n\n");
  if (res.characterName && !$("character").value.trim()) $("character").value = res.characterName.trim();
  save();
  setStatus("플롯 내용을 읽어 왔어요.", "ok");
});

$("template").addEventListener("click", () => {
  const endingErrors = validateEndings($("endings").value.split("\n"));
  if (endingErrors.length) return renderErrors($("ending-errors"), endingErrors);
  if (steps.length && !confirm("지금 단계 목록을 틀로 바꿀까요?")) return;
  steps = buildTemplate(endingLines()).map((goal) => ({ goal, clue: "", words: [] }));
  save();
  render();
  renderProgress();
  setStatus("틀을 만들었어요. 단계마다 목표를 고치고 단서와 완료 단어를 적어 주세요.", "ok");
});

$("add").addEventListener("click", () => {
  if (steps.length >= MAX_QUESTS) return;
  steps.push({ goal: "", clue: "", words: [] });
  save();
  render();
});

$("endings").addEventListener("input", changed);
$("plot").addEventListener("input", save);

$("copy").addEventListener("click", async () => {
  await navigator.clipboard.writeText(cleanSteps().map((s) => s.goal).join("\n"));
  setStatus("목표를 복사했어요. 한 줄씩 붙여 넣어 주세요.", "ok");
});

$("fill").addEventListener("click", async () => {
  const goals = cleanSteps().map((s) => s.goal);
  if (validateQuests(goals).length) return;
  setStatus("넣는 중…");
  const res = await sendToZetaTab({ type: "FILL_QUESTS", quests: goals });
  if (!res.ok) return setStatus(res.reason, "fail");
  const extra = res.extra ? ` 기존 칸 ${res.extra}개가 아래에 남아 있어요.` : "";
  setStatus(`${res.filled}개를 넣었어요. 제작 화면에서 확인 후 '확인'을 눌러 주세요.${extra}`, "ok");
});

$("character").addEventListener("input", changed);
// 전체 턴이 바뀌면 단계별 자동값(흐린 글씨)도 다시 그린다.
$("total").addEventListener("input", () => {
  save();
  render();
});

$("enabled").addEventListener("change", async () => {
  await chrome.storage.local.set({ enabled: $("enabled").checked });
  setStatus($("enabled").checked ? "플레이에 적용했어요. 다음 메시지부터 반영돼요." : "적용을 껐어요.", "ok");
});

$("reset").addEventListener("click", async () => {
  // 마지막으로 메시지를 보낸 대화방(진행 표시에 나온 방)의 진행만 지운다. 새 대화방은 원래 1단계부터 시작한다.
  const { rooms, currentRoom } = await chrome.storage.local.get(["rooms", "currentRoom"]);
  const all = rooms || {};
  delete all[currentRoom];
  await chrome.storage.local.set({ rooms: all });
  // 값이 이미 처음 상태면 저장소 변경 알림이 오지 않으므로 직접 다시 그린다.
  renderProgress();
  setStatus("진행을 처음으로 되돌렸어요.", "ok");
});

load().then(() => {
  render();
  renderProgress();
});
