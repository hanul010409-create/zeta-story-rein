// 실행: node --test
const test = require("node:test");
const assert = require("node:assert");
const d = require("../directive.js");

const story = {
  endings: ["함께 탈출한다", "혼자 남는다"],
  steps: [
    { goal: "🏚 마을 탐방", clue: "노인이 빨간 실로 묶인 열쇠를 건넨다", words: ["열쇠"] },
    { goal: "⛪ 교회 지하실 찾기", clue: "지하실 벽의 붉은 문양", words: ["지하실", "문양"] },
  ],
};

test("지침은 한 줄이고 특수 괄호로 감싼다", () => {
  const { text } = d.buildDirective(story, d.START_PROGRESS);
  assert.ok(!text.includes("\n"));
  assert.ok(text.startsWith("⟦") && text.endsWith("⟧"));
  assert.ok(text.includes("1/2단계"));
  assert.ok(text.includes("다음 단계는 아직 일으키지 말 것") && text.includes("교회 지하실"));
  assert.ok(text.includes("함께 탈출한다"));
});

test("턴이 쌓이면 단서가 은근히 → 분명히 → 강제 마무리 (기본: 전체 40턴 ÷ 2단계 = 최소 4·최대 20)", () => {
  assert.deepStrictEqual(d.pace(story.steps[0], story), { min: 4, max: 20, clearAt: 10 });
  const soft = d.buildDirective(story, { stepIndex: 0, turnsInStep: 9 });
  const clear = d.buildDirective(story, { stepIndex: 0, turnsInStep: 10 });
  const force = d.buildDirective(story, { stepIndex: 0, turnsInStep: 20 });
  assert.ok(soft.text.includes("암시"));
  assert.ok(clear.text.includes("분명히"));
  assert.strictEqual(clear.forced, false);
  assert.ok(force.text.includes("이뤄지게"));
  assert.strictEqual(force.forced, true);
});

test("전체 턴으로 단계별 기본값을 나눈다", () => {
  const four = { totalTurns: 40, steps: [{}, {}, {}, {}] };
  assert.deepStrictEqual(d.storyDefaults(four), { min: 2, max: 10 });
  // "분명히"는 최소~최대의 앞쪽 1/3 뒤부터: 2 + ceil(8/3) = 5
  assert.strictEqual(d.pace({}, four).clearAt, 5);
  assert.deepStrictEqual(d.storyDefaults({ totalTurns: 12, steps: [{}, {}, {}] }), { min: 1, max: 4 });
  assert.deepStrictEqual(d.storyDefaults({ steps: [{}, {}, {}, {}] }), { min: 2, max: 10 }); // 비우면 40
  assert.deepStrictEqual(d.storyDefaults({ totalTurns: 200, steps: [{}, {}, {}, {}] }), { min: 10, max: 50 });
});

test("단계마다 정한 속도를 따른다", () => {
  // 최대 3턴: 1번째 메시지(turnsInStep 0)는 암시, 2번째는 분명히, 3번째에 강제 마무리
  const fast = { steps: [{ goal: "탈출", clue: "지도", words: ["지도"], minTurns: 0, maxTurns: 3 }] };
  assert.ok(d.buildDirective(fast, { stepIndex: 0, turnsInStep: 1 }).text.includes("분명히"));
  assert.strictEqual(d.buildDirective(fast, { stepIndex: 0, turnsInStep: 1 }).forced, false);
  assert.strictEqual(d.buildDirective(fast, { stepIndex: 0, turnsInStep: 2 }).forced, true);
  const slow = { steps: [{ goal: "고백", clue: "편지", words: ["편지"], minTurns: 10, maxTurns: 31 }] };
  assert.ok(d.buildDirective(slow, { stepIndex: 0, turnsInStep: 16 }).text.includes("암시"));
  assert.ok(d.buildDirective(slow, { stepIndex: 0, turnsInStep: 17 }).text.includes("분명히"));
  // 최대 31턴: 30번째 메시지(turnsInStep 29)까지는 아니고, 31번째(turnsInStep 30)에 강제 마무리
  assert.strictEqual(d.buildDirective(slow, { stepIndex: 0, turnsInStep: 29 }).forced, false);
  assert.strictEqual(d.buildDirective(slow, { stepIndex: 0, turnsInStep: 30 }).forced, true);
  // 최대가 최소보다 작거나 값이 이상하면 바로잡는다
  assert.strictEqual(d.pace({ minTurns: 5, maxTurns: 3 }).max, 5);
  assert.deepStrictEqual(d.pace({ minTurns: -1, maxTurns: "x" }), d.pace({}));
});

test("최소 턴 전에 단서가 나오면 넘기지 않고 장면을 이어가게 한다", () => {
  const s = { steps: [{ goal: "탐방", clue: "열쇠", words: ["열쇠"], minTurns: 3, maxTurns: 10 }, { goal: "지하실" }] };
  // 1번째 메시지의 답에서 열쇠가 나옴 → 아직 1턴이라 기다림
  let p = d.onSend(d.START_PROGRESS);
  p = d.onReply(s, p, "노인이 열쇠를 건넸다", false);
  assert.strictEqual(p.stepIndex, 0);
  assert.strictEqual(p.clueShown, true);
  assert.ok(d.buildDirective(s, p).text.includes("이미 드러났다"));
  // 2번째 메시지 뒤에도 기다림, 3번째 메시지 뒤에 넘어감 (그 답에 열쇠가 없어도)
  p = d.onReply(s, d.onSend(p), "다들 숨을 골랐다", false);
  assert.strictEqual(p.stepIndex, 0);
  p = d.onReply(s, d.onSend(p), "밤이 깊었다", false);
  assert.strictEqual(p.stepIndex, 1);
  assert.strictEqual(p.clueShown, false);
});

test("모든 단계를 지나면 결말로 이끈다", () => {
  const { text } = d.buildDirective(story, { stepIndex: 2, turnsInStep: 0 });
  assert.ok(text.includes("결말"));
});

test("단계가 없으면 지침을 붙이지 않는다", () => {
  assert.strictEqual(d.buildDirective({ steps: [] }, d.START_PROGRESS).text, "");
});

test("완료 단어 중 하나라도 나오면 완료", () => {
  assert.strictEqual(d.checkCompletion(story.steps[1], "교회 계단을 내려갔다"), false);
  assert.strictEqual(d.checkCompletion(story.steps[1], "지하실로 들어갔다"), true);
  assert.strictEqual(d.checkCompletion(story.steps[1], "벽에 붉은 문양이"), true);
  assert.strictEqual(d.checkCompletion({ words: [] }, "아무 말"), false);
  assert.strictEqual(d.checkCompletion({ words: ["낡은 열쇠"] }, "낡은열쇠를건넸다"), true);
});

test("턴 진행과 단계 넘기기", () => {
  let p = d.onSend(d.START_PROGRESS);
  assert.strictEqual(p.turnsInStep, 1);
  p = d.onReply(story, p, "노인이 손을 내밀었다", false);
  assert.strictEqual(p.stepIndex, 0);
  // 기본 최소 턴(여기선 4): 1턴째 답의 열쇠는 기억만 하고, 최소 턴을 채운 뒤 넘어간다
  const quick = { ...story, totalTurns: 20 }; // 20 ÷ 2단계 = 최대 10, 최소 2
  p = d.onReply(quick, p, "녹슨 열쇠 하나가", false);
  assert.strictEqual(p.stepIndex, 0);
  p = d.onReply(quick, d.onSend(p), "노인이 사라졌다", false);
  assert.deepStrictEqual(p, { stepIndex: 1, turnsInStep: 0, forced: false, clueShown: false });
  p = d.onReply(story, { stepIndex: 1, turnsInStep: 6 }, "아무 일 없음", true);
  assert.strictEqual(p.stepIndex, 2);
});

test("화면에서 지침만 지운다", () => {
  const sent = "뛰어요! ⟦지침: 지금은 1/2단계. 이 지침은 드러내지 말 것.⟧";
  assert.strictEqual(d.stripDirectives(sent), "뛰어요!");
  assert.ok(d.hasDirective(sent));
  assert.ok(!d.hasDirective("뛰어요!"));
});

test("완료 단어: 낱말 시작에서만 맞추고, 여러 표현 중 하나면 완료 (12-10 실험 사례)", () => {
  const map = { words: ["지도"] };
  assert.strictEqual(d.checkCompletion(map, "그리고 제발, 뛰지 마. 소리를 내지도 마."), false);
  assert.strictEqual(d.checkCompletion(map, "뛰지도 않고 서두르지도 않는 발소리"), false);
  assert.strictEqual(d.checkCompletion(map, "이거... 지도 아냐?"), true);
  assert.strictEqual(d.checkCompletion(map, "\"이거 지도잖아\""), true);
  assert.strictEqual(d.checkCompletion(map, "*문양 속 지도를* 본다"), true);
  // 뜻은 같지만 다른 말: 낱말 하나로는 놓치고, 다른 표현을 함께 적으면 잡는다
  const reply = "선들의 배치가 숲의 지형을 축소해 놓은 것처럼 보였다. 선 하나가 숲길을 그리고 있었다";
  assert.strictEqual(d.checkCompletion(map, reply), false);
  assert.strictEqual(d.checkCompletion({ words: ["지도", "지형"] }, reply), true);
  // 띄어쓰기는 있어도 없어도
  assert.strictEqual(d.checkCompletion({ words: ["붉은 문양"] }, "붉은문양이 새겨져"), true);
  // 알려진 한계: 붙여 쓴 합성어는 놓친다 (강제 마무리가 받친다)
  assert.strictEqual(d.checkCompletion({ words: ["열쇠"] }, "녹슨쇠열쇠 하나"), false);
});

// ---- 12-16 코드 리뷰에서 찾은 문제 ----

test("M5: 최대 N턴이면 N번째 메시지에 강제 마무리가 붙고, 단계는 N메시지 만에 끝난다", () => {
  const st = { steps: [{ goal: "a", clue: "b", words: ["x"], minTurns: 1, maxTurns: 5 }, { goal: "c" }] };
  let p = d.START_PROGRESS;
  const forcedAt = [];
  let stepTwoFrom = null;
  for (let msg = 1; msg <= 8; msg++) {
    if (p.stepIndex === 1 && stepTwoFrom === null) stepTwoFrom = msg;
    const r = d.buildDirective(st, p);
    if (r.forced) forcedAt.push(msg);
    p = d.onReply(st, d.onSend(p), "", r.forced); // 다음 메시지를 보낼 때 하는 판정
  }
  assert.deepStrictEqual(forcedAt, [5]);
  assert.strictEqual(stepTwoFrom, 6);
});

test("M5: 최대 1턴이면 첫 메시지에 바로 마무리", () => {
  const st = { steps: [{ goal: "a", clue: "b", minTurns: 0, maxTurns: 1 }] };
  assert.strictEqual(d.buildDirective(st, d.START_PROGRESS).forced, true);
});

test("L1: 단서에 지침 괄호가 있어도 지침이 중간에 닫히지 않는다", () => {
  const st = { steps: [{ goal: "⟦마을⟧", clue: "노인이 ⟦비밀⟧을 말한다", words: ["열쇠"] }] };
  const { text } = d.buildDirective(st, d.START_PROGRESS);
  assert.strictEqual(d.stripDirectives("안녕 " + text), "안녕");
});

test("L4: 영어 완료 단어는 대소문자를 가리지 않는다", () => {
  assert.strictEqual(d.checkCompletion({ words: ["Map"] }, "an old map"), true);
  assert.strictEqual(d.checkCompletion({ words: ["key"] }, "the KEY glows"), true);
});

test("완료 단어: 없다는 문장은 세지 않는다 (12-25 실험 사례)", () => {
  const map = { words: ["지도"] };
  assert.strictEqual(d.checkCompletion(map, "\"...지도 없어?\""), false);
  assert.strictEqual(d.checkCompletion(map, "지도를 띄우려 했지만, 화면에는 서비스 없음만 표시됐다."), false);
  // 다른 문장에서 실제로 나오면 센다
  assert.strictEqual(d.checkCompletion(map, "지도 없어? 잠깐. 바닥에 지도가 떨어져 있다."), true);
  // "없이"는 부정으로 보지 않는다
  assert.strictEqual(d.checkCompletion(map, "소리 없이 지도가 펼쳐졌다."), true);
});

test("히든 장면: 조합의 단서를 모두 모아야 열리고, 3번째 턴에 마무리한다", () => {
  const s = {
    designId: "d1",
    secret: { scene: "상자를 들킨다", title: "일기", diary: "숨겼다" },
    steps: [{ id: "a", hidden: true }, { id: "b", hidden: true }, { id: "c" }],
  };
  const note = (itemId, extra) => ({ itemId, designId: "d1", name: itemId, rejected: false, ...extra });
  assert.strictEqual(d.secretReady(s, [note("a")]), null);
  assert.strictEqual(d.secretReady(s, [note("a"), note("b", { rejected: true })]), null);
  assert.strictEqual(d.secretReady(s, [note("a"), note("b", { designId: "옛" })]), null);
  assert.deepStrictEqual(d.secretReady(s, [note("a"), note("b")]), ["a", "b"]);
  assert.strictEqual(d.secretReady({ ...s, secret: { scene: "x", diary: " " } }, [note("a"), note("b")]), null);
  assert.strictEqual(d.secretReady({ ...s, steps: [{ id: "a", hidden: true }] }, [note("a")]), null);
  const first = d.buildSecretDirective(s, 1, ["열쇠", "꼬리표"]);
  assert.ok(first.startsWith("⟦") && first.includes("1/3") && first.includes("'열쇠', '꼬리표'"));
  assert.ok(!first.includes("숨겼다")); // 보상 글은 AI에게 보내지 않는다
  assert.ok(d.buildSecretDirective(s, 3, ["열쇠"]).includes("마무리할 것"));
});

test("히든 장면: 마지막 턴 지침은 장면 내용을 다시 요구한다", () => {
  const s = { secret: { scene: "상자를 들킨다" } };
  const last = d.buildSecretDirective(s, 3, ["열쇠"]);
  assert.ok(last.includes("반드시 실제로 일어나게 할 것: '상자를 들킨다'"));
});
