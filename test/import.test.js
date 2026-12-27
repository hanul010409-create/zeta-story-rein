const test = require("node:test");
const assert = require("node:assert");
const { buildPrompt, parseDesign, checkDesign } = require("../import.js");

const answer = JSON.stringify({
  endings: ["탈출"],
  steps: [
    { goal: "🏚 마을 탐방", clue: "녹슨 열쇠", words: ["열쇠"] },
    { goal: "⛪ 지하실로 숨기", clue: "붉은 문양", words: ["문양"] },
    { goal: "🏃 숲길로 탈출", clue: "접힌 지도", words: ["지도"] },
  ],
  secret: { clues: [1, "2", 9], scene: "그가 상자를 잠근다", title: "일기", diary: "열쇠를 버렸어야 했다." },
});

test("설계 읽기: 히든 장면과 조합할 단계를 채운다", () => {
  const { design } = parseDesign(answer);
  assert.deepStrictEqual(design.steps.map((s) => s.hidden), [true, true, false]);
  assert.strictEqual(design.secret.scene, "그가 상자를 잠근다");
  assert.ok(buildPrompt("p").includes('"secret"'));
});

test("설계 읽기: 히든 장면이 없는 예전 답도 읽는다", () => {
  const { design } = parseDesign('{"endings":["a"],"steps":[{"goal":"🏚 탐방"}]}');
  assert.deepStrictEqual(design.secret, { scene: "", title: "", diary: "" });
  assert.strictEqual(design.steps[0].hidden, false);
});

test("설계 확인: 문제가 없으면 안내하지 않는다", () => {
  const { design } = parseDesign(answer);
  assert.deepStrictEqual(checkDesign(design.steps, "외딴 마을 이야기", design.secret), []);
});

test("설계 확인: 흔한 말, 목표·플롯과 겹침, 단서와 어긋남, 스포일러를 알린다", () => {
  const steps = [
    { goal: "🏚 마을 탐방", clue: "낡은 꼬리표", words: ["그림자", "마을", "편지"], hidden: true },
    { goal: "🏃 탈출", clue: "접힌 지도", words: ["지도"], hidden: false },
  ];
  const text = checkDesign(steps, "편지가 도착했다", { title: "", diary: "지도를 숨겼다" }).join("\n");
  for (const part of ["하나도 없어요", "'그림자'", "1단계 목표", "플롯 설명", "2단계 단서 '지도'"]) {
    assert.ok(text.includes(part), part);
  }
});

test("설계 확인: 신체 낱말과 띄어 쓴 낱말을 알린다 (12-27 실제 AI 답)", () => {
  const steps = [{ goal: "🌿 따뜻함을 발견한다", clue: "그의 눈빛", words: ["그의 눈빛", "동공", "시선"], hidden: false }];
  const text = checkDesign(steps, "", {}).join("\n");
  assert.ok(text.includes("'동공'") && text.includes("'시선'") && text.includes("띄어 쓴 말"));
});
