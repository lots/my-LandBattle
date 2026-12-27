# 陆战军棋-AI战斗/行动指导原则

本文分为两部分：

1. **当前已实现的 AI 原则** — 现有 `src/engine/ai.ts` + `src/engine/belief.ts` 实际采用的行为与评估原则；
2. **未来 AI 改进指导原则（原文保留）** — 产品方给出的后续战术目标，目前尚未作为硬规则实现。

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
- 新兵/老兵/名将使用同一套原则，区别是搜索预算和选择随机性：

| 难度 | 采样世界数 | 候选后的搜索 | 选择方式 |
|---|---:|---|---|
| 新兵 Recruit | 4 | 0 层（静态评估；另检查对方无子可动） | 前 3 名按 0.62 / 0.26 / 0.12 加权随机，会偶发失误 |
| 老兵 Veteran | 10 | 1 层（对手应手） | 期望值最高 |
| 名将 Master | 14 | 先用 1 层快速筛选全部合法着法，再对前 10 名做 2 层搜索 | 期望值最高 |

- 搜索是带 Alpha-Beta 剪枝的 negamax，只看指定深度的后续应手；深度越大越慢。
- 低难度会故意保留随机性（新兵从前三名加权选择），因此不是每一步都选评分最高的着法。
- 同一局面下分数相同/接近时也受洗牌和采样随机性影响，不是固定脚本。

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
- 该评估没有显式写死“保护大子/避战/炸弹追杀某阶”等条目；这些只能通过子力损失、推进、行营和接近军旗等分数自然间接影响，或尚未实现。

### 4. 当前 AI 的实际行为特征

- **会优先夺取已亮明的军旗**：对方军旗若已公开，采样世界中的军旗位置就是已知的；夺旗会直接得到最高胜负分（也有“老兵/名将会立即夺已揭示军旗”的回归测试）。
- **重视子力交换**：丢大子会显著降低评估分；对暗子则按采样世界的平均结果选择，不会读取真实暗子身份。
- **会向敌方推进并靠近军旗**：位置分使棋子倾向于越过中线、靠近对方军旗；行营有小的安全加分，但不是硬性“必须进营/出营”规则。
- **现代规则按血量衡量价值**：受伤棋子价值下降，回血/退守/随机战力均通过引擎模拟纳入期望值。
- **没有独立的人工作战计划/欺骗意图**：不会专门“佯攻”“记牌”或制定多回合计划；它是浅层搜索加静态评估的近似，不是求解器。

### 5. 已知局限

- 采样是近似均匀的合法阵型生成，不会像高手一样利用所有行为推断（例如某条铁路长距离直走的具体兵种概率）。
- 搜索深度与采样数是浏览器响应速度的平衡（新兵/老兵/名将 0/1/2 层应手；名将先粗筛），并非棋力保证。
- 如果采样出现极端异常，存在 `deterministicWorld()` 兜底；这是防御性路径，不应在正常状态触发。
- 评测脚本/回归测试见 `src/engine/ai.test.ts`、`belief.test.ts` 与 `docs/MAINTENANCE.md`。

## 二、未来 AI 改进指导原则（原文保留）

> **状态：以下是未来 AI 改进的设计目标，尚未作为硬规则实现。**
> 当前 AI 仍采用上文所述的 PIMC / 浅层搜索；未来改进时可逐条转化为评估项、搜索策略、
> 部署策略或测试用例。实现时必须继续保持暗棋公平性与合法着法规则。

- 大本营除了军旗只能用排长或连长
- 炸弹要优先追击司令或军长，其次是师长，旅长，团长或地雷；避免与其它的低阶兵种交战。反之用己方的低阶兵种与对手炸弹交换是有利的
- 发现了对手军旗的位置就要优先夺取军旗
- 优先利用师长或旅长打前锋；炸弹，军长或司令紧跟后面支援
- 当己方某个军种被消灭后，其它比他小的军种要尽量避战

## English reference translation (future principles)

> These are future AI-improvement principles, not yet implemented as hard rules.

- In the headquarters, apart from the flag, only the **Lieutenant (排长)** or **Captain (连长)** may be used.
- **Bombs** should preferentially pursue the enemy **Field Marshal (司令)** or **General (军长)**, then **Major General (师长)**, **Brigadier General (旅长)**, **Colonel (团长)** or a **Landmine (地雷)**; avoid engaging other lower-ranked pieces. Conversely, trading one of our low-ranking pieces for the opponent's Bomb is favorable.
- Once the opponent's **flag position is discovered**, prioritize capturing the flag.
- Prefer using the **Major General (师长)** or **Brigadier General (旅长)** as the vanguard; **Bombs, the General (军长) or Field Marshal (司令)** should follow closely behind in support.
- When one of our piece types has been eliminated, other pieces **lower than it** should try to avoid combat.

## Notes for future implementation

- Treat the future principles as design goals for behavior and evaluation; they must not weaken the existing hidden-information guarantees or legal-move rules.
- The first principle concerns deployment/placement: the current Blue AI uses a random layout, so implementing it requires an AI-aware deployment policy (or a constraint on sampled AI layouts), not only a move-selection evaluation.
- The other principles can become evaluation terms, move-ordering/search heuristics, or curated test positions. Prefer testing them with deterministic seeds and both Classic and Modern rules.
- The current implemented algorithm and levels are documented above and in [README.md](../README.md#ai-是怎么下的) / [README.en.md](../README.en.md#ai) and [docs/MAINTENANCE.md](MAINTENANCE.md).
