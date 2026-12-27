# 陆战军棋-AI战斗/行动指导原则

本文分为两部分：

1. **当前已实现的 AI 原则** — 现有 `src/engine/ai.ts` + `src/engine/belief.ts` 实际采用的行为与评估原则；自 v1.8.6 起 Master（名将）模式实现了第二节产品方指导原则的启发式版本，第六条（堵截对手进入己方行营）自 v1.8.19 起实现；
2. **产品方 AI 战斗/行动指导原则（原文保留）** — 六条均已作为 Master 模式的改进依据；Recruit / Veteran 尚未应用这些额外原则。

v1.8.7 起，AI 的布阵来源除随机构建外，也可从用户的「阵型库」范例中抽取（50/50，名将会过滤不符合大本营原则的范例）；自 v1.8.16 起，抽到范例后还有 50% 概率左右镜像；见第 2 节末尾。自 v1.8.20 起，各难度在评估中也会根据每方独立的无战斗步数上限提高求战紧迫性（详见第 3 节）。

> 暗棋公平性是所有 AI 原则的前提：AI 只能使用公开信息，不能读取未亮明棋子的真实种类或生命值。
> 实现或调整 AI 时，请同时阅读 [docs/MAINTENANCE.md](MAINTENANCE.md) 的 AI 实现说明与测试。

## 一、当前已实现的 AI 原则

实现位置：`src/engine/ai.ts`（决策/评估/搜索）、`src/engine/belief.ts`（暗子信息集与采样）、`src/engine/rules.ts`（合法着法与结算）。当前 AI 是**启发式 PIMC（Perfect-Information Monte Carlo）**，不是一套写死的战术规则库。

### 1. 只看公开信息，不偷看暗子

- 根据已亮明的敌方棋子与已公开阵亡、各兵种数量、棋子是否移动过，以及军旗/地雷/炸弹的布阵约束，随机生成多个合理的敌方暗子配置（determinization）。
- **不读取**真实隐藏棋子的 `kind` 或 `health`；暗子身份来自采样器生成，而不是真实状态。
- 每个候选着法使用**同一组**采样世界计算平均分，减少不同候选之间比较的随机波动。
- 现代规则中，采样到的隐藏常规棋子按生命 100% 初始化；特殊棋子没有生命值。
- 当 `revealOnCombat` 关闭时，未公开的阵亡敌方棋子以匿名“幽灵槽位”参与采样，仍不会把真实阵亡兵种泄露给 AI。
- 合法着法始终由规则引擎 `allLegalMoves()` 产生；AI 不会为了“好看”而忽略合法/非法规则。

### 2. 每个合法着法都在多个可能世界中模拟

- 对每个候选着法，在共享的采样世界中调用 `applyMove()` 模拟，取平均分；终局直接给胜负分。
- 如果走完后对方没有任何合法步，即使静态评估分支也会判该着法为胜（`WIN_SCORE`）。
- 新兵/老兵/名将使用同一套 PIMC 与搜索框架，区别是搜索预算和选择随机性；名将还额外启用第 6 小节的 Master 指导原则层：

| 难度 | 采样世界数 | 候选后的搜索 | 选择方式 |
|---|---:|---|---|
| 新兵 Recruit | 4 | 0 层（静态评估；另检查对方无子可动） | 前 3 名按 0.62 / 0.26 / 0.12 加权随机，会偶发失误 |
| 老兵 Veteran | 10 | 1 层（对手应手） | 期望值最高 |
| 名将 Master | 14 | 先用 1 层快速筛选全部合法着法，再对前 10 名做 2 层搜索 | 期望值最高 |

- 搜索是带 Alpha-Beta 剪枝的 negamax，只看指定深度的后续应手；深度越大越慢。
- 低难度会故意保留随机性（新兵从前三名加权选择），因此不是每一步都选评分最高的着法。
- 同一局面下分数相同/接近时也受洗牌和采样随机性影响，不是固定脚本。

**AI 布阵来源（v1.8.7）：** `chooseAIMove` 只负责行棋；开局布阵由 App 通过
`pickAILibraryFormation()` 选择：每局 50% 使用随机构建，50% 从阵型库抽取一个合法范例
（内置范例 + 用户在本机保存的阵型）。名将模式只抽符合大本营原则的范例（非军旗大本营为
排长或连长），无合格范例时回退随机构建。抽到范例后以 50% 概率左右镜像（`maybeFlipFormationCells()`；v1.8.16 起），镜像交换两座大本营位置并保持名将资格。Recruit / Veteran 可使用任意合法范例。

### 3. 评分函数：胜负 > 子力 > 位置

`evaluateFor(state, aiSide)` 采用零和评估（己方为正、对方为负）：

- **终局/胜负**：胜利 `+1,000,000`，失败 `-1,000,000`，和棋 `0`。夺旗、对方无子可动等规则结果优先于任何子力。
- **子力价值**：双方棋子按 `KIND_INFO.value` 相加（司令 100、军长 82、师长 62、炸弹 42、旅长 46、团长 35、营长 28、地雷 25、连长 21、工兵 17、排长 15、军旗 0）；己方为正、对方为负。
- **现代规则生命值**：常规棋子的子力分和位置分都乘以 `当前生命 / 100`；隐藏的未受伤棋子按满血采样。特殊棋子和经典规则生命系数为 1。
- **位置分**（只对可移动棋子且不在大本营时生效，乘以上述生命系数）：
  - 越过己方半场、向敌方推进：`advance × min(棋子价值, 48) × 0.013`（蓝方 `row - 5`，红方 `6 - row`；仍在己方半场时为负）；
  - 位于行营：额外 `+1.1`；
  - 靠近敌方军旗：按到“采样世界中对方军旗位置”的曼哈顿距离给 `(16 - distance) × 0.11`（距离越近分越高）；
  - 大本营中不能移动的棋子没有位置分；地雷/军旗没有位置分。
- **无战斗步数上限的压力项**（新对局默认上限 20，可在选项页调为 5–50；旧状态无该字段时不启用）：双方分别保存 `quietMoves`。当 `state.quietMoveLimit` 存在时，从 `limit − 4` 开始计算紧迫度：`urgency = max(0, 计数 - (limit − 4))`；`evaluateFor` 加上 `(对方 urgency − 己方 urgency) × (名将 ? 24 : 其他难度 16)`。这使所有难度在搜索视界内也会靠近上限时主动寻求战斗，而不是只看终局分数。真正达到上限时由规则引擎直接判负（`reason: 'passivity'`，终局分 ±`WIN_SCORE`）。有效战斗只清零**发起方**自己的计数；现代规则下必须造成任一方生命损失才算有效战斗；无生命损失的攻击仍增加攻击方计数。该压力项在采样世界中沿用同一组计数（`sampleWorld` 复制状态字段）。
- 以上是三种难度共用的基础零和评估；名将在其之上叠加第 6 小节的启发式原则分。它不是硬性的规则禁令，仍会与子力交换、胜负和对手应手综合比较。

### 4. 当前 AI 的实际行为特征

- **会优先夺取已亮明的军旗**：对方军旗若已公开，采样世界中的军旗位置就是已知的；夺旗会直接得到最高胜负分（也有“老兵/名将会立即夺已揭示军旗”的回归测试）。
- **重视子力交换**：丢大子会显著降低评估分；对暗子则按采样世界的平均结果选择，不会读取真实暗子身份。
- **会向敌方推进并靠近军旗**：位置分使棋子倾向于越过中线、靠近对方军旗；行营有小的安全加分，但不是硬性“必须进营/出营”规则。
- **现代规则按血量衡量价值**：受伤棋子价值下降，回血/退守/随机战力均通过引擎模拟纳入期望值。
- **没有独立的人工作战计划/欺骗意图**：不会专门“佯攻”“记牌”或制定多回合计划；名将的作战原则是评估项与根节点着法奖惩的启发式近似，不是硬规则，也不是求解器。

### 5. 已知局限

- 采样是近似均匀的合法阵型生成，不会像高手一样利用所有行为推断（例如某条铁路长距离直走的具体兵种概率）。
- 搜索深度与采样数是浏览器响应速度的平衡（新兵/老兵/名将 0/1/2 层应手；名将先粗筛），并非棋力保证。
- 名将的指导原则层会增加评估开销（基准脚本中名将单步通常比没有该层的版本慢约 2–3 倍，具体取决于局面与机器），因此仍受浏览器/Worker 延迟约束。
- 如果采样出现极端异常，存在 `deterministicWorld()` 兜底；这是防御性路径，不应在正常状态触发。
- 评测脚本/回归测试见 `src/engine/ai.test.ts`、`ai-master.test.ts`、`belief.test.ts` 与 `docs/MAINTENANCE.md`。

### 6. Master（名将）模式对六条指导原则的实现（v1.8.6+；第六条 v1.8.19）

Master 在原有 PIMC + 浅层搜索之上启用 `masterGuidelineScore()`（静态评估）和
`masterGuidelineMoveBonus()`（根节点战斗着法奖惩）。Recruit / Veteran 不启用。

| 指导原则 | Master 中的实现 |
|---|---|
| 大本营除了军旗只能用排长或连长 | 名将作为蓝方 AI 时：从阵型库抽到的范例必须满足另一个大本营为排长或连长（由 `pickAILibraryFormation(..., true, rng)` 过滤）；随机构建分支使用 `randomLayout('blue', rng, 'officer')`。`randomGameState(..., blueHqGuard: 'officer')` / `randomLayout(..., 'officer')` 仍可作为该规则的可测试入口。默认新兵/老兵及人类红方仍可用传统布阵（另一个大本营为地雷）。名将只约束自己的布阵，不假设人类对手也遵从该布阵原则。 |
| 炸弹优先追击司令/军长，其次师长、旅长、团长或地雷；避免与其它低阶兵种交战；反之低阶兵种与对手炸弹交换有利 | 在采样世界中，名将的炸弹会因靠近高优先目标（司令/军长权重最高，师长/旅长/团长/地雷次之）获得位置奖励，并因贴近低阶目标（营长/连长/排长/工兵）被扣分；根节点会奖励炸弹攻击高优先目标、惩罚攻击低阶目标，并奖励营长及以下兵种攻击对手炸弹。由于 AI 不偷看暗子，对隐藏目标只能在多个采样世界中按期望比较，不是硬性“必追”规则。 |
| 发现对方军旗位置就优先夺取军旗 | 若敌方军旗已公开亮明，除原有位置分和夺旗终局胜分之外，额外提高所有名将可动棋子对它的靠近奖励；如能一步夺旗，终局最高分优先。未公开的军旗仍只通过采样世界推断，不会被 AI 偷看。 |
| 优先用师长/旅长打前锋；炸弹、军长或司令紧跟其后支援 | 名将评估会给己方师长/旅长的推进额外加分（含己方半场向前推进的相对奖励）；给己方炸弹/军长/司令在师长或旅长后 1–3 排且距离较近时支援加分；若这些支援棋子跑到己方师长/旅长前锋之前则扣少量分。 |
| 己方某军种被消灭后，较小军种尽量避战 | 名将统计己方各常规兵种的在盘数量；若某个更高阶兵种已全部阵亡，则较低阶棋子在评估中会因向敌推进或贴近敌人被扣分，根节点还会惩罚它们主动对非炸弹目标发起战斗。若攻击对象是对手炸弹且自身是低阶棋子，则按“有利交换”例外处理；夺旗终局仍优先。 |
| 如发现对手有可能进入己方行营增加行动力，应优先用己方兵力先行进入堵着对手 | v1.8.19 起，`threatenedOwnCamps(state, aiSide)` 在采样世界中检查对手是否存在合法着法进入我方半场空行营（经典规则；现代规则对手不能进入我方行营，因此不会触发）。若候选着法能占据一个受威胁的我方行营，`masterGuidelineMoveBonus()` 额外加分（使堵截优先于一般位置着法）。该检测只使用采样世界中的合法着法，不读取真实暗子。 |

补充说明：

- 这些是**启发式加权项**，不是绝对禁令；如果子力战果、对手应手或胜负明显更重要，名将仍会选择战斗或其他着法。
- AI 布阵在随机构建与阵型库范例之间各 50% 随机选择；名将还会过滤掉不符合上述大本营配置的库内范例。`randomLayout(..., 'officer')` 也可供测试或其他模式使用。
- 回归测试：`src/engine/ai-master.test.ts` 覆盖上述原则中的大本营、优先夺旗、炸弹目标优先级、低阶炸弹交换、前锋推进、高阶阵亡后的谨慎评估与堵截受威胁行营；既有 `ai.test.ts` 覆盖三档合法着法与名将夺旗。

## 二、未来 AI 改进指导原则（原文保留）

> **状态（v1.8.6+，第六条 v1.8.19）：六条原则已作为 Master 模式的启发式原则实现，详见第一节第 6 小节；**
> Recruit / Veteran 保持原有 PIMC 评估与搜索行为。它们都是产品方的设计原则原文，
> 仍可作为后续继续推广、调参和增强的依据；实现必须继续保持暗棋公平性与合法着法规则。

- 大本营除了军旗只能用排长或连长
- 炸弹要优先追击司令或军长，其次是师长，旅长，团长或地雷；避免与其它的低阶兵种交战。反之用己方的低阶兵种与对手炸弹交换是有利的
- 发现了对手军旗的位置就要优先夺取军旗
- 优先利用师长或旅长打前锋；炸弹，军长或司令紧跟后面支援
- 当己方某个军种被消灭后，其它比他小的军种要尽量避战
- 如发现对手有可能进入己方行营增加行动力应该优先用己方兵力先行进入堵着对手·

## English reference translation (future principles)

> Since v1.8.6 all these principles are implemented as Master-mode heuristics; the sixth (camp blocking) was added in v1.8.19. Recruit and Veteran keep their original behavior. They remain the product-owner's source principles, not absolute hard rules.

- In the headquarters, apart from the flag, only the **Lieutenant (排长)** or **Captain (连长)** may be used.
- **Bombs** should preferentially pursue the enemy **Field Marshal (司令)** or **General (军长)**, then **Major General (师长)**, **Brigadier General (旅长)**, **Colonel (团长)** or a **Landmine (地雷)**; avoid engaging other lower-ranked pieces. Conversely, trading one of our low-ranking pieces for the opponent's Bomb is favorable.
- Once the opponent's **flag position is discovered**, prioritize capturing the flag.
- Prefer using the **Major General (师长)** or **Brigadier General (旅长)** as the vanguard; **Bombs, the General (军长) or Field Marshal (司令)** should follow closely behind in support.
- When one of our piece types has been eliminated, other pieces **lower than it** should try to avoid combat.
- If an opponent could enter one of our camps to gain mobility, prioritize moving our own force into that camp first to block the opponent.

## Notes for future implementation

- The principles must not weaken the existing hidden-information guarantees or legal-move rules. Hidden targets are handled only through sampled worlds, never by peeking at the real hidden state.
- The first principle is implemented for Master's Blue deployment: random fallback uses `randomLayout(..., 'officer')`, and library choices are filtered to officer-guard formations. Recruit/Veteran may use any legal library entry; human Red setups are unchanged. Future work could make deployment policies explicitly selectable.
- The remaining principles are implemented for Master as evaluation terms and root-move bonuses in `ai.ts`. Future refinements can tune their weights, extend them to other levels, or add deterministic tests for both Classic and Modern rules.
- The sixth principle (camp blocking) is implemented in Master as `threatenedOwnCamps()` + a root-move bonus in `masterGuidelineMoveBonus()`. Threat detection uses legal opponent moves in sampled worlds (never hidden real pieces); Classic camps can be entered by either side, while Modern rules forbid the opponent from entering our camps, so Modern naturally has no threat. Future refinements can consider multi-turn threats and more nuanced camp-blocking choices.
- The current implemented algorithm and levels are documented above and in [README.md](../README.md#ai-是怎么下的) / [README.en.md](../README.en.md#ai) and [docs/MAINTENANCE.md](MAINTENANCE.md).
