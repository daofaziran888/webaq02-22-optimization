# 测绘外业记录

登记测区控制点与观测手簿，管理仪器台账与坐标转换，生成测绘成果报告。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 测区登记 | `zone` | 测区登记 | 测区名称、坐标范围、作业日期 |
| 控制点记 | `control` | 控制点记 | 点号、X坐标、Y坐标 |
| 水准观测 | `leveling` | 水准观测 | 起点号、终点号、高差值 |
| 导线记录 | `traverse` | 导线记录 | 测站编号、前视点、水平角 |
| 碎部点记 | `detail` | 碎部点记 | 点号、地物名称、连接关系 |
| 外业草图 | `sketch` | 外业草图 | 图幅编号、草图名称、绘制人员 |
| 卫星定位 | `gnss` | 卫星定位 | 点号、卫星数量、定位精度 |
| 实地拍照 | `photo` | 实地拍照 | 照片编号、拍摄对象、拍摄方位 |
| 仪器台账 | `instrument` | 仪器台账 | 仪器编号、检定日期、精度等级 |
| 标石记录 | `monument` | 标石记录 | 点号、标石类型、埋设日期 |
| 坐标转换 | `transform` | 坐标转换 | 源坐标系、目标系、转换参数 |
| 界址记录 | `boundary` | 界址记录 | 界址点号、相邻宗地、边长距离 |
| 内业审查 | `review` | 内业审查 | 图幅编号、审查结论、审查人员 |
| 测绘报告 | `report` | 测绘报告 | 项目名称、完成日期、提交单位 |
| 成果归档 | `archive` | 成果归档 | 档案编号、归档日期、保管期限 |
| 平差计算 | `calc` | 平差计算 | 项目编号、平差方法、闭合精度 |
| 元数据录 | `metadata` | 元数据录 | 项目编号、采用基准、比例尺 |
| 外业交接 | `handover` | 外业交接 | 交出人员、接手人员、交接区域 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `survey-field-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 坐标来源核查 → 外业交接领用链路（WD-7 / K7 场景）

`/transform` 页面在通用筛选表之外内置「坐标来源核查 · 外业交接」工作台
（`src/components/CoordChainDesk.vue`，规则在 `src/domain/coord-chain.ts`，
场景种子与持久化在 `src/data/coord-scenario.ts`、`src/data/coord-chain-store.ts`，
独立 localStorage 键 `survey-field-desk:coord-chain:v1`）：

- 查询保留前缀包含语义：查 `WD-7` 命中 `TRAN-WD7-202609-01`（精确）与
  `TRAN-WD70-202609-01`（前缀近似）两条；查 `WD-70` 只命中一条。结果一律按
  **实际登记号** 区分，选择只能按登记号进行。
- 转换登记与物理控制点显式精确绑定：`TRAN-WD7-* → K7`、`TRAN-WD70-* → K70`，
  `K70` 不会作为 `K7` 的参考点；`/control` 的「控制点来源分析」面板
  （`src/components/ControlSourcePanel.vue`）同样按登记号展示同名前缀两份结果。
- 同一物理点 `K7` 有多个测量轮次（旧轮次 `K7-R1 / OBS-K7-20260828-R1` 与
  补测新轮次 `K7-R2 / OBS-K7-20261201-R2`，均核对通过），每轮同时给出观测编号与
  转换后目标坐标；只有「核对通过 + 有效 + 点位在用 + 登记号一致」的轮次可领取。
- 「进入外业交接确认」弹窗逐项核对依据并勾选后才能签收；签收凭证冻结当时的
  登记号 / 轮次 / 观测编号 / 源目标坐标，同一笔待领用单（todoId）至多一条签收，
  重复签收、撤回轮次后签收、登记号不一致的旧选择都会被领域规则拒绝。
- 轮次可在面板内撤回，也可「另一班补入合格重测轮次」；旧签收凭证在撤回 / 补测后
  仍可展开核对当时依据，并同步一条到 `handover` 模块（附注含观测编号与目标坐标）。
- 没有合格版本时（如 `WD-9 / K9-R1` 待核对）展示待核原因，并可从原查询入口
  （顶部 `filter-源坐标系`）继续核查。
- 布局上结果列表与轮次列表使用固定高度滚动区、关联操作坞固定在详情卡顶部，
  1 条 ↔ 2 条结果切换时交接操作按钮纵向位移为 0px（≤42px 要求）。

领域不变量由 `src/__tests__/coord-chain.test.ts` 覆盖（13 个用例）；
Chromium 端到端验收脚本在仓库外的验证目录中运行，覆盖查询计数、42px 位移、
交接确认、签收幂等、撤回补测审计与待核原因路径。
