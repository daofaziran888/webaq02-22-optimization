/**
 * 坐标来源核查 → 控制点轮次 → 外业交接签收 的领域规则。
 *
 * 不变量：
 * - 来源查询保留与生产筛选一致的前缀包含语义（WD-7 同时命中 WD-7 / WD-70），
 *   但每条结果都带「实际登记号」与精确匹配标记，选择只能按登记号进行；
 * - 转换登记与物理控制点是显式精确绑定，K70 不会作为 K7 的参考点；
 * - 只有「核对通过 + 有效 + 点位在用 + 登记号一致」的轮次可领取；
 * - 一笔待领用单至多产生一条签收凭证（todoId 唯一），签收即冻结当时依据；
 * - 已签收凭证的快照不随后续撤回 / 补测变化，可随时核对当时的登记与目标坐标。
 */

import { listRows, saveRows } from '@/data/local-store'
import { getChainState, mutateChainState, resetChainState } from '@/data/coord-chain-store'
import {
  applyRegistrationTransform,
  round3,
  type ChainRegistration,
  type ChainState,
  type HandoverTodo,
  type MeasureRound,
  type SignedPickup,
} from '@/data/coord-scenario'
import type { ActionResult } from '@/data/types'

/* ------------------------------------------------------------------ */
/* 查询 DTO                                                            */
/* ------------------------------------------------------------------ */

export type SourceMatchType = 'exact' | 'prefix'

export interface SourceQueryResult {
  /** 结果序号（精确登记排最前） */
  index: number
  reg: ChainRegistration
  /** exact = 源坐标系代码与关键字完全相等；prefix = 仅前缀/包含相似 */
  matchType: SourceMatchType
  matchLabel: string
  pointStatus: '在用' | '已撤回' | '未知'
  /** 该登记精确绑定物理点下的全部轮次 */
  rounds: MeasureRound[]
  /** 当前可领取（核对通过且有效）的轮次 */
  eligibleRounds: MeasureRound[]
  claimable: boolean
  /** 不可领取时的待核 / 撤回原因（可从原入口继续查到） */
  reason: string
  /** 该物理点当前待签收的领用单（可能没有） */
  pendingTodo: HandoverTodo | null
  /** 该物理点最近一条签收凭证（历史领用核对入口） */
  latestPickup: SignedPickup | null
}

export interface ControlPointAnalysis {
  pointNo: string
  registerNo: string
  pointName: string
  status: '在用' | '已撤回' | '未知'
  /** 同名前缀命中方式：exact 或 prefix */
  matchType: SourceMatchType
  boundReg: ChainRegistration | null
  rounds: MeasureRound[]
  eligibleRounds: MeasureRound[]
  claimable: boolean
  reason: string
  /** 同名开头但属于其他物理点的记录（如查 K7 时的 K70） */
  prefixNeighbors: string[]
}

/* ------------------------------------------------------------------ */
/* 基础查询                                                            */
/* ------------------------------------------------------------------ */

export function chainState(): ChainState {
  return getChainState()
}

export function resetScenario(): ChainState {
  return resetChainState()
}

/** 按实际登记号精确取转换登记 */
export function getRegistration(regNo: string): ChainRegistration | null {
  return getChainState().registrations.find((r) => r.regNo === regNo) ?? null
}

/** 按精确点号取物理点档案 */
export function getPoint(pointNo: string) {
  return getChainState().points.find((p) => p.pointNo === pointNo) ?? null
}

/** 某物理点下的轮次（点号精确相等，绝不做前缀匹配） */
export function roundsForPoint(pointNo: string): MeasureRound[] {
  return getChainState().rounds.filter((r) => r.pointNo === pointNo)
}

/** 轮次是否当前可领取 */
export function isRoundClaimable(round: MeasureRound, state: ChainState = getChainState()): boolean {
  if (round.verify !== '核对通过' || round.state !== '有效') return false
  const point = state.points.find((p) => p.pointNo === round.pointNo)
  if (point && point.status !== '在用') return false
  const reg = state.registrations.find((r) => r.regNo === round.regNo)
  if (!reg || reg.status === '已撤回') return false
  return true
}

/** 不可领取原因（面向计划人员的可读说明） */
export function claimBlockReason(
  reg: ChainRegistration,
  state: ChainState = getChainState(),
): string {
  const rounds = state.rounds.filter((r) => r.pointNo === reg.pointNo && r.regNo === reg.regNo)
  const point = state.points.find((p) => p.pointNo === reg.pointNo)
  if (reg.status === '已撤回') {
    return `来源登记 ${reg.regNo}（${reg.sourceSystem}）已撤回，不能据此领取坐标。`
  }
  if (point?.status === '已撤回') {
    return `物理控制点 ${reg.pointNo} 已被撤回，且尚无重新核对通过的轮次；请从原查询入口继续跟进补测与核对。`
  }
  if (rounds.length === 0) {
    return `登记 ${reg.regNo} 精确绑定的控制点 ${reg.pointNo} 下没有任何测量轮次，暂无可领取版本。`
  }
  const eligible = rounds.filter((r) => isRoundClaimable(r, state))
  if (eligible.length > 0) return ''
  const pending = rounds.filter((r) => r.verify === '待核对')
  const rejected = rounds.filter((r) => r.verify === '核对不通过')
  const withdrawn = rounds.filter((r) => r.state === '已撤回')
  const parts: string[] = []
  if (pending.length) {
    parts.push(
      `轮次 ${pending.map((r) => `${r.roundId}（观测编号 ${r.observationNo}）`).join('、')} 仍在「待核对」，尚未取得核对通过结论`,
    )
  }
  if (rejected.length) {
    parts.push(`轮次 ${rejected.map((r) => r.roundId).join('、')} 核对不通过`)
  }
  if (withdrawn.length) {
    parts.push(`轮次 ${withdrawn.map((r) => r.roundId).join('、')} 已撤回`)
  }
  return `${reg.sourceSystem} 登记 ${reg.regNo} 绑定的控制点 ${reg.pointNo} 暂不具备可领取版本：${parts.join('；')}。可从坐标转换原查询入口查看各轮次待核原因，等待补测核对通过后再领取。`
}

/**
 * 来源查询：保留包含匹配（WD-7 → WD-7、WD-70 两条），
 * 但逐条标注实际登记号与精确/前缀匹配类型。
 */
export function querySources(keyword: string): SourceQueryResult[] {
  const kw = keyword.trim()
  const state = getChainState()
  const matched = kw
    ? state.registrations.filter((reg) => reg.sourceSystem.includes(kw) || reg.regNo.includes(kw))
    : [...state.registrations]

  const results: SourceQueryResult[] = matched.map((reg) => buildSourceResult(reg, kw, state))
  // 精确代码匹配排最前；其余按登记号排序，保证 WD-7 查询时 WD-7 在 WD-70 之前
  results.sort((a, b) => {
    if (a.matchType !== b.matchType) return a.matchType === 'exact' ? -1 : 1
    return a.reg.regNo.localeCompare(b.reg.regNo)
  })
  return results.map((item, index) => ({ ...item, index }))
}

function buildSourceResult(reg: ChainRegistration, kw: string, state: ChainState): SourceQueryResult {
  const exact = kw !== '' && reg.sourceSystem === kw
  const matchType: SourceMatchType = exact ? 'exact' : 'prefix'
  const rounds = state.rounds.filter((r) => r.pointNo === reg.pointNo && r.regNo === reg.regNo)
  const eligibleRounds = rounds.filter((r) => isRoundClaimable(r, state))
  const point = state.points.find((p) => p.pointNo === reg.pointNo)
  const pendingTodo = state.todos.find(
    (t) => t.pointNo === reg.pointNo && t.regNo === reg.regNo && t.status === '待签收',
  ) ?? null
  const pickup = state.pickups
    .filter((p) => p.pointNo === reg.pointNo && p.regNo === reg.regNo)
    .sort((a, b) => b.signedAt.localeCompare(a.signedAt))[0] ?? null
  const reason = eligibleRounds.length === 0 ? claimBlockReason(reg, state) : ''
  return {
    index: 0,
    reg,
    matchType,
    matchLabel: exact ? '源坐标系精确登记' : '同名前缀近似 · 不同登记号',
    pointStatus: point?.status ?? '未知',
    rounds,
    eligibleRounds,
    claimable: eligibleRounds.length > 0,
    reason,
    pendingTodo,
    latestPickup: pickup,
  }
}

/**
 * 控制点分析查询：点号包含匹配（K7 → K7、K70 两份），
 * 但每份结果通过显式绑定给出各自的转换登记，杜绝 K70 充当 K7 参考点。
 */
export function analyzeControlPoints(keyword: string): ControlPointAnalysis[] {
  const kw = keyword.trim()
  const state = getChainState()
  const points = kw ? state.points.filter((p) => p.pointNo.includes(kw)) : [...state.points]
  return points.map((point): ControlPointAnalysis => {
    const boundReg = state.registrations.find((r) => r.regNo === point.regNo) ?? null
    const rounds = state.rounds.filter((r) => r.pointNo === point.pointNo)
    const eligibleRounds = rounds.filter((r) => isRoundClaimable(r, state))
    const exact = kw !== '' && point.pointNo === kw
    const reason = boundReg ? claimBlockReason(boundReg, state) : `控制点 ${point.pointNo} 未绑定坐标转换登记。`
    const prefixNeighbors = kw
      ? state.points.filter((p) => p.pointNo.includes(kw) && p.pointNo !== point.pointNo).map((p) => p.pointNo)
      : []
    return {
      pointNo: point.pointNo,
      registerNo: point.registerNo,
      pointName: point.name,
      status: point.status,
      matchType: exact ? 'exact' : 'prefix',
      boundReg,
      rounds,
      eligibleRounds,
      claimable: eligibleRounds.length > 0,
      reason: eligibleRounds.length > 0 ? '' : reason,
      prefixNeighbors,
    }
  }).sort((a, b) => {
    if (a.matchType !== b.matchType) return a.matchType === 'exact' ? -1 : 1
    return a.pointNo.localeCompare(b.pointNo)
  })
}

/** 按物理点号找到其精确绑定的转换登记 */
export function registrationForPoint(pointNo: string): ChainRegistration | null {
  const point = getPoint(pointNo)
  if (!point) return null
  return getRegistration(point.regNo)
}

/* ------------------------------------------------------------------ */
/* 待领用单                                                            */
/* ------------------------------------------------------------------ */

/** 打开交接确认前确保存在一笔待签收单；已存在则复用（不会重复建单） */
export function ensurePendingTodo(input: {
  pointNo: string
  regNo: string
  outPerson: string
  inPerson: string
  zone?: string
}): HandoverTodo {
  const state = getChainState()
  const existing = state.todos.find(
    (t) => t.pointNo === input.pointNo && t.regNo === input.regNo && t.status === '待签收',
  )
  if (existing) {
    // 同步界面上填写的交接人员
    if (existing.outPerson !== input.outPerson || existing.inPerson !== input.inPerson) {
      mutateChainState((s) => {
        const todo = s.todos.find((t) => t.todoId === existing.todoId)
        if (todo) {
          todo.outPerson = input.outPerson
          todo.inPerson = input.inPerson
        }
      })
    }
    return getChainState().todos.find((t) => t.todoId === existing.todoId)!
  }
  const seq = String(state.todos.length + 1).padStart(2, '0')
  const todoId = `HD-${input.pointNo}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-NEW${seq}`
  const todo: HandoverTodo = {
    todoId,
    pointNo: input.pointNo,
    regNo: input.regNo,
    outPerson: input.outPerson || '交出外业员',
    inPerson: input.inPerson || '接手人',
    zone: input.zone ?? `北岭测区 · ${input.pointNo} 控制点外业交接`,
    status: '待签收',
    createdAt: nowText(),
    note: '查询来源后进入外业交接确认生成的待领用单。',
  }
  mutateChainState((s) => {
    s.todos.push(todo)
    s.events.push({ at: nowText(), type: '系统', text: `生成待领用单 ${todoId}：${input.pointNo} / ${input.regNo}。` })
  })
  return getChainState().todos.find((t) => t.todoId === todoId)!
}

export function listPickups(): SignedPickup[] {
  return [...getChainState().pickups].sort((a, b) => b.signedAt.localeCompare(a.signedAt))
}

export function getPickup(pickupId: string): SignedPickup | null {
  return getChainState().pickups.find((p) => p.pickupId === pickupId) ?? null
}

/** 某笔待领用单已有的签收凭证（用于幂等判断与凭证回看） */
export function pickupForTodo(todoId: string): SignedPickup | null {
  return getChainState().pickups.find((p) => p.todoId === todoId) ?? null
}

/* ------------------------------------------------------------------ */
/* 签收（核心状态机）                                                   */
/* ------------------------------------------------------------------ */

export interface SignInput {
  todoId: string
  roundId: string
  signedBy: string
  outPerson?: string
}

export interface SignResult extends ActionResult {
  pickup?: SignedPickup
}

/**
 * 确认签收并完成交接。
 * 任何不满足条件的选择都返回 ok:false，绝不落盘：
 * - 同一 todoId 已有签收 → 拒绝（同一笔待领用不能变成两次已签收）；
 * - 轮次不存在 / 点号不一致 / 登记号不一致（旧选择冒充新登记）→ 拒绝；
 * - 轮次未核对通过或已撤回 / 点位已撤回 → 拒绝。
 */
export function signPickup(input: SignInput): SignResult {
  const state = getChainState()
  const todo = state.todos.find((t) => t.todoId === input.todoId)
  if (!todo) {
    return { ok: false, message: `没有找到待领用单 ${input.todoId}` }
  }
  if (todo.status === '已签收' || state.pickups.some((p) => p.todoId === todo.todoId)) {
    const existed = state.pickups.find((p) => p.todoId === todo.todoId)
    return {
      ok: false,
      message: `待领用单 ${todo.todoId} 已由签收凭证 ${existed?.pickupId ?? '—'} 办结，不能重复签收；请核对原签收凭证。`,
    }
  }
  if (todo.status === '已取消') {
    return { ok: false, message: `待领用单 ${todo.todoId} 已取消，不能签收。` }
  }
  const round = state.rounds.find((r) => r.roundId === input.roundId)
  if (!round) {
    return { ok: false, message: `没有找到测量轮次 ${input.roundId}，请重新选择本次采用的轮次。` }
  }
  if (round.pointNo !== todo.pointNo) {
    return {
      ok: false,
      message: `轮次 ${round.roundId} 属于控制点 ${round.pointNo}，与待领用单绑定的 ${todo.pointNo} 不一致；K70 不能作为 K7 的参考点。`,
    }
  }
  if (round.regNo !== todo.regNo) {
    return {
      ok: false,
      message: `旧选择的依据登记 ${round.regNo} 与本单实际所选登记 ${todo.regNo} 不一致，不能用旧轮次冒充新登记签收，请重新选择当前登记下的合格轮次。`,
    }
  }
  if (!isRoundClaimable(round, state)) {
    const reg = state.registrations.find((r) => r.regNo === round.regNo)
    return { ok: false, message: reg ? claimBlockReason(reg, state) : `轮次 ${round.roundId} 当前不具备领取条件。` }
  }
  const reg = state.registrations.find((r) => r.regNo === round.regNo)
  if (!reg) {
    return { ok: false, message: `轮次引用的转换登记 ${round.regNo} 不存在。` }
  }
  const signedAt = nowText()
  const pickupId = `QS-${todo.pointNo}-${signedAt.replace(/[-: ]/g, '').slice(0, 12)}-${state.pickups.length + 1}`
  const pickup: SignedPickup = {
    pickupId,
    todoId: todo.todoId,
    pointNo: todo.pointNo,
    regNo: reg.regNo,
    sourceSystem: reg.sourceSystem,
    targetSystem: reg.targetSystem,
    targetSystemName: reg.targetSystemName,
    roundId: round.roundId,
    observationNo: round.observationNo,
    shift: round.shift,
    measurer: round.measurer,
    observedAt: round.observedAt,
    sourceX: round.sourceX,
    sourceY: round.sourceY,
    targetX: round.targetX,
    targetY: round.targetY,
    signedAt,
    signedBy: input.signedBy.trim() || todo.inPerson,
    outPerson: input.outPerson?.trim() || todo.outPerson,
    basisSnapshot: {
      registration: {
        regNo: reg.regNo,
        sourceSystem: reg.sourceSystem,
        targetSystem: reg.targetSystem,
        targetSystemName: reg.targetSystemName,
        model: reg.model,
      },
      round: {
        roundId: round.roundId,
        observationNo: round.observationNo,
        shift: round.shift,
        measurer: round.measurer,
        observedAt: round.observedAt,
        sourceX: round.sourceX,
        sourceY: round.sourceY,
        targetX: round.targetX,
        targetY: round.targetY,
        verify: round.verify,
      },
    },
  }

  mutateChainState((s) => {
    const targetTodo = s.todos.find((t) => t.todoId === todo.todoId)
    if (targetTodo) targetTodo.status = '已签收'
    s.pickups.push(pickup)
    s.events.push({
      at: signedAt,
      type: '签收',
      text: `待领用单 ${todo.todoId} 凭 ${reg.regNo} / ${round.roundId}（观测编号 ${round.observationNo}）签收，目标坐标 X=${round.targetX.toFixed(3)}，Y=${round.targetY.toFixed(3)}。`,
    })
  })

  // 同步一张标准「外业交接」记录到通用模块表，使 /handover 也能从原单查到目标坐标与观测编号。
  mirrorHandoverRow(pickup, todo)

  return { ok: true, message: `交接确认完成：${pickup.pickupId} 已签收，依据 ${reg.regNo} · ${round.observationNo}。`, pickup }
}

/** 把签收结果镜像为 handover 模块的一条已确认记录（幂等：同一 pickupId 不重复写） */
function mirrorHandoverRow(pickup: SignedPickup, todo: HandoverTodo): void {
  const rows = listRows('handover')
  if (rows.some((r) => String(r['登记编号']) === pickup.pickupId)) return
  const id = Math.max(0, ...rows.map((r) => Number(r.id) || 0)) + 1
  const row = {
    id,
    status: '已确认',
    pending: false,
    abnormal: false,
    交出人员: pickup.outPerson,
    接手人员: pickup.signedBy,
    交接区域: todo.zone,
    登记编号: pickup.pickupId,
    负责人: pickup.measurer,
    生效版本: pickup.roundId,
    附注: [
      `来源登记 ${pickup.regNo}（${pickup.sourceSystem}→${pickup.targetSystem}）`,
      `控制点 ${pickup.pointNo}`,
      `观测编号 ${pickup.observationNo}`,
      `目标坐标 X=${pickup.targetX.toFixed(3)} Y=${pickup.targetY.toFixed(3)}`,
      `待领用单 ${pickup.todoId}`,
    ].join('；'),
  }
  saveRows('handover', [...rows, row])
}

/* ------------------------------------------------------------------ */
/* 轮次撤回 / 补录合格重测                                              */
/* ------------------------------------------------------------------ */

export interface RoundMutationResult extends ActionResult {
  round?: MeasureRound
}

/** 撤回一个测量轮次（旧坐标作废）；已签收凭证不受影响 */
export function withdrawRound(roundId: string, reason = '轮次成果被撤回'): RoundMutationResult {
  const state = getChainState()
  const round = state.rounds.find((r) => r.roundId === roundId)
  if (!round) return { ok: false, message: `没有找到轮次 ${roundId}` }
  if (round.state === '已撤回') return { ok: false, message: `轮次 ${roundId} 已经是撤回状态。` }
  let updated: MeasureRound | undefined
  mutateChainState((s) => {
    const target = s.rounds.find((r) => r.roundId === roundId)
    if (target) {
      target.state = '已撤回'
      target.note = `${target.note}【${nowText()} 撤回：${reason}】`
      updated = target
    }
    s.events.push({ at: nowText(), type: '撤回', text: `轮次 ${roundId}（观测编号 ${round.observationNo}，控制点 ${round.pointNo}）被撤回：${reason}。` })
  })
  return { ok: true, message: `轮次 ${roundId} 已撤回；历史签收凭证仍可核对当时依据。`, round: updated }
}

export interface AddRoundInput {
  pointNo: string
  regNo: string
  observationNo: string
  measurer: string
  shift: string
  observedAt?: string
  sourceX: number
  sourceY: number
  verify?: MeasureRound['verify']
  note?: string
}

/** 另一班补入新的测量轮次（默认核对通过 = 合格重测坐标），目标坐标按登记参数计算 */
export function addSupplementaryRound(input: AddRoundInput): RoundMutationResult {
  const reg = getRegistration(input.regNo)
  if (!reg) return { ok: false, message: `转换登记 ${input.regNo} 不存在，无法补录轮次。` }
  if (reg.pointNo !== input.pointNo) {
    return { ok: false, message: `登记 ${input.regNo} 精确绑定的是 ${reg.pointNo}，不能给 ${input.pointNo} 补轮次。` }
  }
  const state = getChainState()
  if (state.rounds.some((r) => r.observationNo === input.observationNo.trim())) {
    return { ok: false, message: `观测编号 ${input.observationNo} 已存在，不能重复补录。` }
  }
  if (!Number.isFinite(input.sourceX) || !Number.isFinite(input.sourceY)) {
    return { ok: false, message: '源坐标必须是有效数字。' }
  }
  const existing = state.rounds.filter((r) => r.pointNo === input.pointNo).length
  const roundId = `${input.pointNo}-R${existing + 1}`
  const target = applyRegistrationTransform(reg, input.sourceX, input.sourceY)
  const round: MeasureRound = {
    roundId,
    pointNo: input.pointNo,
    observationNo: input.observationNo.trim(),
    shift: input.shift?.trim() || '补测班',
    measurer: input.measurer?.trim() || '补测员',
    observedAt: input.observedAt || nowText().slice(0, 10),
    sourceX: round3(input.sourceX),
    sourceY: round3(input.sourceY),
    targetX: target.x,
    targetY: target.y,
    regNo: reg.regNo,
    verify: input.verify ?? '核对通过',
    state: '有效',
    note: input.note?.trim() || '另一班补入的重测坐标。',
  }
  mutateChainState((s) => {
    s.rounds.push(round)
    // 补入合格轮次后，物理点恢复在用
    const point = s.points.find((p) => p.pointNo === input.pointNo)
    if (point && round.verify === '核对通过') point.status = '在用'
    s.events.push({
      at: nowText(),
      type: '补测',
      text: `控制点 ${input.pointNo} 补入新轮次 ${round.roundId}（观测编号 ${round.observationNo}，核对${round.verify}），目标坐标 ${round.targetX.toFixed(3)}, ${round.targetY.toFixed(3)}。`,
    })
  })
  return { ok: true, message: `已补入轮次 ${round.roundId}（${round.observationNo}），可在交接确认中采用。`, round }
}

/* ------------------------------------------------------------------ */
/* 事件日志                                                            */
/* ------------------------------------------------------------------ */

export function chainEvents(): ChainState['events'] {
  return [...getChainState().events].sort((a, b) => b.at.localeCompare(a.at))
}

function nowText(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
