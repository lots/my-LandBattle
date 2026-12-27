# 陆战军棋-AI战斗/行动指导原则

> **状态：未来 AI 改进的设计原则，尚未在现有 AI 中作为硬规则实现。**
>
> 截至 v1.8.3，`src/engine/ai.ts` 仍采用 PIMC（Perfect-Information Monte Carlo）采样 +
> 子力/位置评估 + 浅层 Alpha-Beta 搜索；它没有写死的“保护大子”“追击军旗”“避战”
> 等硬编码战术规则。下面记录的是产品方给出的后续 AI 战斗/行动指导原则，供未来改进
> 时逐条转化为评估项、搜索策略或测试用例。实现时必须继续保持暗棋公平性：AI 只能使用
> 公开信息，不能读取未亮明棋子的真实种类或生命值。

## 指导原则（原文保留）

- 大本营除了军旗只能用排长或连长
- 炸弹要优先追击司令或军长，其次是师长，旅长，团长或地雷；避免与其它的低阶兵种交战。反之用己方的低阶兵种与对手炸弹交换是有利的
- 发现了对手军旗的位置就要优先夺取军旗
- 优先利用师长或旅长打前锋；炸弹，军长或司令紧跟后面支援
- 当己方某个军种被消灭后，其它比他小的军种要尽量避战

## English reference translation

> These are future AI-improvement principles, not yet implemented as hard rules.

- In the headquarters, apart from the flag, only the **Lieutenant (排长)** or **Captain (连长)** may be used.
- **Bombs** should preferentially pursue the enemy **Field Marshal (司令)** or **General (军长)**, then **Major General (师长)**, **Brigadier General (旅长)**, **Colonel (团长)** or a **Landmine (地雷)**; avoid engaging other lower-ranked pieces. Conversely, trading one of our low-ranking pieces for the opponent's Bomb is favorable.
- Once the opponent's **flag position is discovered**, prioritize capturing the flag.
- Prefer using the **Major General (师长)** or **Brigadier General (旅长)** as the vanguard; **Bombs, the General (军长) or Field Marshal (司令)** should follow closely behind in support.
- When one of our piece types has been eliminated, other pieces **lower than it** should try to avoid combat.

## Notes for future implementation

- Treat these as design goals for behavior and evaluation; they must not weaken the existing hidden-information guarantees or legal-move rules.
- The first principle concerns deployment/placement: the current Blue AI uses a random layout, so implementing it requires an AI-aware deployment policy (or a constraint on sampled AI layouts), not only a move-selection evaluation.
- The other principles can become evaluation terms, move-ordering/search heuristics, or curated test positions. Prefer testing them with deterministic seeds and both Classic and Modern rules.
- The current AI algorithm and levels are documented in [README.md](../README.md#ai-是怎么下的) / [README.en.md](../README.en.md#ai) and [docs/MAINTENANCE.md](MAINTENANCE.md).
