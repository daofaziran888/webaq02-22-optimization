/**
 * 坐标来源核查 · 外业交接领用 —— 业务场景种子数据
 *
 * 关键约定（对应业务核查要求）：
 * 1. 源坐标系按「实际登记号」区分：WD-7 与 WD-70 是两条不同的坐标转换登记，
 *    仅因字符串前缀相似会被模糊查询同时命中（查 WD-7 返回两条，查 WD-70 只返回一条）。
 * 2. 转换登记与物理控制点是「显式精确绑定」：TRAN-WD7-* 绑定 K7，
 *    TRAN-WD70-* 绑定 K70；K70 永远不能作为 K7 的参考点。
 * 3. 同一个物理点 K7 可以有多个测量轮次（旧轮次 R1 / 补测新轮次 R2），
 *    每一轮都带观测编号与转换后的目标坐标，核对通过后才允许领取。
 * 4. 签收时把「当时的登记号 + 轮次 + 观测编号 + 源/目标坐标」冻结进签收凭证，
 *    之后轮次撤回、补入新轮次都不影响旧领用的核对。
 */

/** 坐标转换登记（生产页面 transform 模块表中也有同登记号的镜像行） */
export interface ChainRegistration {
  /** 实际登记号 —— 区分来源的唯一依据 */
  regNo: string
  /** 源坐标系代码，如 WD-7（精确匹配） */
  sourceSystem: string
  /** 目标坐标系代码 */
  targetSystem: string
  /** 目标坐标系名称 */
  targetSystemName: string
  /** 对应 transform 种子行 id */
  moduleRowId: number
  /** 显式绑定的物理控制点号（精确，不做前缀匹配） */
  pointNo: string
  /** 转换模型说明 */
  model: string
  /** 简化七参数中的尺度与平移（目标坐标 = 源坐标 * scale + 平移） */
  scale: number
  dx: number
  dy: number
  status: '草稿' | '待确认' | '已确认' | '已撤回'
  registeredAt: string
  owner: string
  basisNote: string
}

export type RoundVerify = '核对通过' | '待核对' | '核对不通过'
export type RoundState = '有效' | '已撤回'

/** 控制点的一次测量轮次（观测成果） */
export interface MeasureRound {
  /** 轮次号，如 K7-R1 */
  roundId: string
  /** 所属物理控制点（精确点号） */
  pointNo: string
  /** 观测编号 —— 交接后必须与目标坐标一起从原单查到 */
  observationNo: string
  /** 作业班次 */
  shift: string
  /** 测量员 */
  measurer: string
  /** 观测日期 */
  observedAt: string
  /** 源坐标系下的坐标 */
  sourceX: number
  sourceY: number
  /** 采用对应转换登记计算出的目标坐标系坐标（种子构建时冻结到轮次） */
  targetX: number
  targetY: number
  /** 本次坐标采用的转换登记号 */
  regNo: string
  /** 内业核对结论 */
  verify: RoundVerify
  /** 轮次生命周期状态 */
  state: RoundState
  note: string
}

/** 物理控制点档案（K7 与 K70 是两个物理点） */
export interface ChainPoint {
  pointNo: string
  registerNo: string
  name: string
  status: '在用' | '已撤回'
  /** 唯一绑定的转换登记号 */
  regNo: string
}

/** 待领用 / 待交接单（一笔申请对应一个物理点的一次坐标领用） */
export interface HandoverTodo {
  todoId: string
  pointNo: string
  /** 申请时实际所选的来源转换登记号 */
  regNo: string
  outPerson: string
  inPerson: string
  zone: string
  status: '待签收' | '已签收' | '已取消'
  createdAt: string
  note: string
}

/** 签收凭证：签收瞬间冻结的完整依据，后续数据变化不得改写 */
export interface SignedPickup {
  pickupId: string
  /** 对应的待领用单 —— 同一 todoId 最多一条签收 */
  todoId: string
  pointNo: string
  regNo: string
  sourceSystem: string
  targetSystem: string
  targetSystemName: string
  roundId: string
  observationNo: string
  shift: string
  measurer: string
  observedAt: string
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  signedAt: string
  signedBy: string
  outPerson: string
  /** 签收时的依据快照（与上面的扁平字段同源，保留原始结构便于核对） */
  basisSnapshot: {
    registration: Pick<ChainRegistration, 'regNo' | 'sourceSystem' | 'targetSystem' | 'targetSystemName' | 'model'>
    round: Pick<MeasureRound, 'roundId' | 'observationNo' | 'shift' | 'measurer' | 'observedAt' | 'sourceX' | 'sourceY' | 'targetX' | 'targetY' | 'verify'>
  }
}

export interface ChainEvent {
  at: string
  type: '登记' | '核对' | '签收' | '撤回' | '补测' | '系统'
  text: string
}

export interface ChainState {
  version: 1
  registrations: ChainRegistration[]
  points: ChainPoint[]
  rounds: MeasureRound[]
  todos: HandoverTodo[]
  pickups: SignedPickup[]
  events: ChainEvent[]
}

/** 按登记参数做简化坐标转换（与轮次上冻结的目标坐标使用同一算法） */
export function applyRegistrationTransform(
  reg: Pick<ChainRegistration, 'scale' | 'dx' | 'dy'>,
  x: number,
  y: number,
): { x: number; y: number } {
  return {
    x: round3(x * reg.scale + reg.dx),
    y: round3(y * reg.scale + reg.dy),
  }
}

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

/* ------------------------------------------------------------------ */
/* 登记号 / 点号常量（界面与测试共用，避免手写不一致）                    */
/* ------------------------------------------------------------------ */

export const REG_WD7 = 'TRAN-WD7-202609-01'
export const REG_WD70 = 'TRAN-WD70-202609-01'
export const REG_WD9 = 'TRAN-WD9-202612-01'
export const POINT_K7 = 'K7'
export const POINT_K70 = 'K70'
export const POINT_K9 = 'K9'
export const TODO_K7_NEW = 'HD-K7-20261209-NEW'
export const TODO_K7_OLD = 'HD-K7-20260829-OLD'
export const PICK_K7_OLD = 'QS-K7-20260829-01'

export function buildSeedChainState(): ChainState {
  const regWd7: ChainRegistration = {
    regNo: REG_WD7,
    sourceSystem: 'WD-7',
    targetSystem: 'CGCS2000',
    targetSystemName: '2000国家大地坐标系',
    moduleRowId: 4,
    pointNo: POINT_K7,
    model: '七参数简化模型（尺度 + 平移）',
    scale: 1.000002,
    dx: 123.456,
    dy: -78.901,
    status: '已确认',
    registeredAt: '2026-09-01 09:20',
    owner: '林澄（内业）',
    basisNote: 'WD-7 源坐标系正式登记，转换基准点为物理控制点 K7（登记号 CONT-K7-2026-001）。',
  }
  const regWd70: ChainRegistration = {
    regNo: REG_WD70,
    sourceSystem: 'WD-70',
    targetSystem: 'CGCS2000',
    targetSystemName: '2000国家大地坐标系',
    moduleRowId: 5,
    pointNo: POINT_K70,
    model: '七参数简化模型（尺度 + 平移）',
    scale: 0.999998,
    dx: -256.789,
    dy: 321.012,
    status: '已确认',
    registeredAt: '2026-09-12 14:05',
    owner: '林澄（内业）',
    basisNote: 'WD-70 是另一个源坐标系登记，转换基准点为物理控制点 K70（CONT-K70-2026-001），与 K7 无关。',
  }
  const regWd9: ChainRegistration = {
    regNo: REG_WD9,
    sourceSystem: 'WD-9',
    targetSystem: 'CGCS2000',
    targetSystemName: '2000国家大地坐标系',
    moduleRowId: 6,
    pointNo: POINT_K9,
    model: '四参数简化模型',
    scale: 1,
    dx: 0,
    dy: 0,
    status: '待确认',
    registeredAt: '2026-12-05 16:40',
    owner: '苏文（内业）',
    basisNote: 'WD-9 登记尚在确认，唯一观测轮次仍待内业核对，暂无可领取版本。',
  }

  const r1Source = { x: 500000, y: 3000000 }
  const r1Target = applyRegistrationTransform(regWd7, r1Source.x, r1Source.y)
  const r2Source = { x: 500000.18, y: 3000000.32 }
  const r2Target = applyRegistrationTransform(regWd7, r2Source.x, r2Source.y)
  const k70Source = { x: 510000, y: 3010000 }
  const k70Target = applyRegistrationTransform(regWd70, k70Source.x, k70Source.y)
  const k9Source = { x: 480200.5, y: 2980100.25 }
  const k9Target = applyRegistrationTransform(regWd9, k9Source.x, k9Source.y)

  const rounds: MeasureRound[] = [
    {
      roundId: 'K7-R1',
      pointNo: POINT_K7,
      observationNo: 'OBS-K7-20260828-R1',
      shift: '第一作业班（旧轮次）',
      measurer: '周岭',
      observedAt: '2026-08-28',
      sourceX: r1Source.x,
      sourceY: r1Source.y,
      targetX: r1Target.x,
      targetY: r1Target.y,
      regNo: REG_WD7,
      verify: '核对通过',
      state: '有效',
      note: '旧班组原测成果，内业已核对通过；持有旧结果的外业员可凭原来的有效轮次继续领取。',
    },
    {
      roundId: 'K7-R2',
      pointNo: POINT_K7,
      observationNo: 'OBS-K7-20261201-R2',
      shift: '补测班（另一班）',
      measurer: '陈岗',
      observedAt: '2026-12-01',
      sourceX: r2Source.x,
      sourceY: r2Source.y,
      targetX: r2Target.x,
      targetY: r2Target.y,
      regNo: REG_WD7,
      verify: '核对通过',
      state: '有效',
      note: '另一班补入的合格重测坐标，2026-12-05 核对通过；本次待办也可以采用新一套。',
    },
    {
      roundId: 'K70-R1',
      pointNo: POINT_K70,
      observationNo: 'OBS-K70-20260915-R1',
      shift: '第二作业班',
      measurer: '周岭',
      observedAt: '2026-09-15',
      sourceX: k70Source.x,
      sourceY: k70Source.y,
      targetX: k70Target.x,
      targetY: k70Target.y,
      regNo: REG_WD70,
      verify: '核对通过',
      state: '有效',
      note: 'K70 自有观测轮次，只服务 WD-70 登记，不得作为 K7 的参考。',
    },
    {
      roundId: 'K9-R1',
      pointNo: POINT_K9,
      observationNo: 'OBS-K9-20261205-R1',
      shift: '第三作业班',
      measurer: '苏文',
      observedAt: '2026-12-05',
      sourceX: k9Source.x,
      sourceY: k9Source.y,
      targetX: k9Target.x,
      targetY: k9Target.y,
      regNo: REG_WD9,
      verify: '待核对',
      state: '有效',
      note: '观测手簿已提交，内业核对尚未完成，暂不具备可领取版本。',
    },
  ]

  const points: ChainPoint[] = [
    { pointNo: POINT_K7, registerNo: 'CONT-K7-2026-001', name: '北岭步道 7 号控制点（物理点）', status: '在用', regNo: REG_WD7 },
    { pointNo: POINT_K70, registerNo: 'CONT-K70-2026-001', name: '北岭步道 70 号控制点（另一物理点）', status: '在用', regNo: REG_WD70 },
    { pointNo: POINT_K9, registerNo: 'CONT-K9-2026-001', name: '东谷 9 号控制点（核对中）', status: '在用', regNo: REG_WD9 },
  ]

  const todos: HandoverTodo[] = [
    {
      todoId: TODO_K7_NEW,
      pointNo: POINT_K7,
      regNo: REG_WD7,
      outPerson: '周岭',
      inPerson: '何岸',
      zone: '北岭测区 · K7 控制点外业交接',
      status: '待签收',
      createdAt: '2026-12-09 08:30',
      note: '计划人员从实际所选 WD-7 登记发起的坐标领用；接手人尚未指定采用哪一次测量轮次。',
    },
    {
      todoId: TODO_K7_OLD,
      pointNo: POINT_K7,
      regNo: REG_WD7,
      outPerson: '周岭',
      inPerson: '何岸',
      zone: '北岭测区 · K7 控制点外业交接',
      status: '已签收',
      createdAt: '2026-08-29 08:10',
      note: '8 月旧领用，当时依据 K7-R1 轮次签收。',
    },
  ]

  const oldRound = rounds[0]
  const oldReg = regWd7
  const pickups: SignedPickup[] = [
    {
      pickupId: PICK_K7_OLD,
      todoId: TODO_K7_OLD,
      pointNo: POINT_K7,
      regNo: oldReg.regNo,
      sourceSystem: oldReg.sourceSystem,
      targetSystem: oldReg.targetSystem,
      targetSystemName: oldReg.targetSystemName,
      roundId: oldRound.roundId,
      observationNo: oldRound.observationNo,
      shift: oldRound.shift,
      measurer: oldRound.measurer,
      observedAt: oldRound.observedAt,
      sourceX: oldRound.sourceX,
      sourceY: oldRound.sourceY,
      targetX: oldRound.targetX,
      targetY: oldRound.targetY,
      signedAt: '2026-08-29 10:15',
      signedBy: '何岸',
      outPerson: '周岭',
      basisSnapshot: {
        registration: {
          regNo: oldReg.regNo,
          sourceSystem: oldReg.sourceSystem,
          targetSystem: oldReg.targetSystem,
          targetSystemName: oldReg.targetSystemName,
          model: oldReg.model,
        },
        round: {
          roundId: oldRound.roundId,
          observationNo: oldRound.observationNo,
          shift: oldRound.shift,
          measurer: oldRound.measurer,
          observedAt: oldRound.observedAt,
          sourceX: oldRound.sourceX,
          sourceY: oldRound.sourceY,
          targetX: oldRound.targetX,
          targetY: oldRound.targetY,
          verify: oldRound.verify,
        },
      },
    },
  ]

  const events: ChainEvent[] = [
    { at: '2026-09-01 09:20', type: '登记', text: '坐标转换登记 TRAN-WD7-202609-01（WD-7 → CGCS2000）确认，精确绑定控制点 K7。' },
    { at: '2026-08-29 10:15', type: '签收', text: `旧领用 HD-K7-20260829-OLD 凭 ${oldRound.observationNo}（K7-R1）签收，目标坐标 ${oldRound.targetX.toFixed(3)}, ${oldRound.targetY.toFixed(3)}。` },
    { at: '2026-09-12 14:05', type: '登记', text: '坐标转换登记 TRAN-WD70-202609-01（WD-70 → CGCS2000）确认，绑定控制点 K70。' },
    { at: '2026-12-05 10:00', type: '核对', text: '补测轮次 K7-R2（OBS-K7-20261201-R2）核对通过，允许本次申请采用。' },
    { at: '2026-12-09 08:30', type: '系统', text: '生成待领用单 HD-K7-20261209-NEW：K7 物理点可选 K7-R1 / K7-R2 两个合格轮次，尚未签收。' },
    { at: '2026-12-05 16:40', type: '登记', text: 'WD-9 登记 TRAN-WD9-202612-01 待确认，K9-R1 观测待核对，暂无可领取版本。' },
  ]

  return { version: 1, registrations: [regWd7, regWd70, regWd9], points, rounds, todos, pickups, events }
}
