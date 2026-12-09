// @ts-nocheck
/**
 * 坐标来源核查 → 控制点轮次 → 外业交接签收 的业务不变量测试。
 * 覆盖：WD-7/WD-70 前缀查询与登记号区分、K7/K70 精确绑定、
 * 多轮次可选、签收快照冻结、单笔待领用唯一签收、撤回/补测后的审计与防冒充。
 */
import { describe, it, expect, beforeEach } from 'vitest'

import {
  querySources,
  analyzeControlPoints,
  registrationForPoint,
  signPickup,
  withdrawRound,
  addSupplementaryRound,
  pickupForTodo,
  listPickups,
  claimBlockReason,
  resetScenario,
} from '../domain/coord-chain'
import { mutateChainState, getChainState } from '../data/coord-chain-store'
import { listRows } from '../data/local-store'
import {
  REG_WD7,
  REG_WD70,
  REG_WD9,
  TODO_K7_NEW,
  TODO_K7_OLD,
  PICK_K7_OLD,
} from '../data/coord-scenario'

beforeEach(() => {
  // 每个用例从种子场景开始（resetScenario 会重建持久化状态）
  resetScenario()
})

describe('来源查询：WD-7 两条 / WD-70 一条，按登记号区分', () => {
  it('查询 WD-7 返回 WD-7 精确登记与 WD-70 前缀近似两条，且 WD-7 排第一', () => {
    const results = querySources('WD-7')
    expect(results).toHaveLength(2)
    expect(results[0].reg.regNo).toBe(REG_WD7)
    expect(results[0].matchType).toBe('exact')
    expect(results[0].reg.sourceSystem).toBe('WD-7')
    expect(results[1].reg.regNo).toBe(REG_WD70)
    expect(results[1].matchType).toBe('prefix')
    expect(results[1].reg.sourceSystem).toBe('WD-70')
    // 两条结果的实际登记号必须不同
    expect(new Set(results.map((r) => r.reg.regNo)).size).toBe(2)
  })

  it('查询 WD-70 只返回 WD-70 一条精确登记', () => {
    const results = querySources('WD-70')
    expect(results).toHaveLength(1)
    expect(results[0].reg.regNo).toBe(REG_WD70)
    expect(results[0].matchType).toBe('exact')
  })

  it('登记号本身也能精确检索到来源', () => {
    const results = querySources('TRAN-WD7-202609-01')
    expect(results).toHaveLength(1)
    expect(results[0].reg.pointNo).toBe('K7')
  })

  it('WD-9 登记没有合格轮次时给出可追溯的待核原因', () => {
    const results = querySources('WD-9')
    expect(results).toHaveLength(1)
    const wd9 = results[0]
    expect(wd9.claimable).toBe(false)
    expect(wd9.eligibleRounds).toHaveLength(0)
    expect(wd9.reason).toContain('待核对')
    expect(wd9.reason).toContain('OBS-K9-20261205-R1')
    expect(claimBlockReason(wd9.reg)).toContain('K9')
  })
})

describe('控制点分析：K7 与 K70 是两个物理点，禁止前缀串用', () => {
  it('分析 K7 同时看到 K7 精确结果与 K70 前缀同名结果，但绑定登记各自独立', () => {
    const analysis = analyzeControlPoints('K7')
    expect(analysis).toHaveLength(2)
    const k7 = analysis.find((a) => a.pointNo === 'K7')!
    const k70 = analysis.find((a) => a.pointNo === 'K70')!
    expect(k7.matchType).toBe('exact')
    expect(k70.matchType).toBe('prefix')
    expect(k7.prefixNeighbors).toContain('K70')
    expect(k7.boundReg?.regNo).toBe(REG_WD7)
    expect(k70.boundReg?.regNo).toBe(REG_WD70)
    expect(registrationForPoint('K7')?.regNo).toBe(REG_WD7)
    expect(registrationForPoint('K70')?.regNo).toBe(REG_WD70)
    // K7 的轮次里绝不允许出现 K70 的观测
    expect(k7.rounds.every((r) => r.pointNo === 'K7')).toBe(true)
    expect(k7.rounds.map((r) => r.roundId).sort()).toEqual(['K7-R1', 'K7-R2'])
    expect(k7.eligibleRounds).toHaveLength(2)
  })

  it('K70 的轮次坐标属于 WD-70 登记，不能作为 K7 的参考点', () => {
    const k70 = analyzeControlPoints('K70')[0]
    expect(k70.boundReg?.sourceSystem).toBe('WD-70')
    expect(k70.rounds[0].observationNo).toBe('OBS-K70-20260915-R1')
    expect(k70.rounds[0].regNo).toBe(REG_WD70)
  })
})

describe('交接签收：轮次选择与幂等', () => {
  it('新待领用单可凭旧轮次 K7-R1 签收，凭证同时冻结登记、观测编号与目标坐标', () => {
    const res = signPickup({ todoId: TODO_K7_NEW, roundId: 'K7-R1', signedBy: '何岸' })
    expect(res.ok).toBe(true)
    expect(res.pickup).toBeTruthy()
    const p = res.pickup!
    expect(p.todoId).toBe(TODO_K7_NEW)
    expect(p.regNo).toBe(REG_WD7)
    expect(p.pointNo).toBe('K7')
    expect(p.roundId).toBe('K7-R1')
    expect(p.observationNo).toBe('OBS-K7-20260828-R1')
    // 与种子构建的转换结果一致：500000*1.000002+123.456 / 3000000*1.000002-78.901
    expect(p.targetX).toBeCloseTo(500124.456, 3)
    expect(p.targetY).toBeCloseTo(2999927.099, 3)
    expect(p.basisSnapshot.round.observationNo).toBe('OBS-K7-20260828-R1')
    expect(pickupForTodo(TODO_K7_NEW)).toEqual(p)
    // 镜像到标准外业交接模块，原单可查
    const handoverRows = listRows('handover')
    const mirror = handoverRows.find((r) => String(r['登记编号']) === p.pickupId)
    expect(mirror).toBeTruthy()
    expect(String(mirror!['附注'])).toContain('OBS-K7-20260828-R1')
    expect(String(mirror!['附注'])).toContain('500124.456')
  })

  it('同一笔待领用不能变成两次已签收：第二次签收被拒绝且只有一条凭证', () => {
    const first = signPickup({ todoId: TODO_K7_NEW, roundId: 'K7-R2', signedBy: '何岸' })
    expect(first.ok).toBe(true)
    const second = signPickup({ todoId: TODO_K7_NEW, roundId: 'K7-R1', signedBy: '何岸' })
    expect(second.ok).toBe(false)
    expect(second.message).toContain('不能重复签收')
    const state = getChainState()
    expect(state.pickups.filter((p) => p.todoId === TODO_K7_NEW)).toHaveLength(1)
    expect(state.todos.find((t) => t.todoId === TODO_K7_NEW).status).toBe('已签收')
  })

  it('旧领用单 HD-K7-20260829-OLD 在种子里已签收，不能再签一次', () => {
    const res = signPickup({ todoId: TODO_K7_OLD, roundId: 'K7-R1', signedBy: '何岸' })
    expect(res.ok).toBe(false)
    expect(res.message).toContain('已由签收凭证')
    expect(pickupForTodo(TODO_K7_OLD)?.pickupId).toBe(PICK_K7_OLD)
  })

  it('不能用 K70 的轮次给 K7 待领用单签收（物理点不一致）', () => {
    const res = signPickup({ todoId: TODO_K7_NEW, roundId: 'K70-R1', signedBy: '何岸' })
    expect(res.ok).toBe(false)
    expect(res.message).toContain('K70')
    expect(pickupForTodo(TODO_K7_NEW)).toBeNull()
  })

  it('旧选择的登记号与本单实际登记不一致时拒绝，不能冒充新登记签收', () => {
    // 构造一张挂着 K7 点、却指向 WD-70 登记的异常待领用单
    mutateChainState((s) => {
      s.todos.push({
        todoId: 'HD-K7-MISMATCH',
        pointNo: 'K7',
        regNo: REG_WD70,
        outPerson: '周岭',
        inPerson: '何岸',
        zone: '异常单',
        status: '待签收',
        createdAt: '2026-12-09 09:00',
        note: '测试旧选择冒充新登记',
      })
    })
    const res = signPickup({ todoId: 'HD-K7-MISMATCH', roundId: 'K7-R1', signedBy: '何岸' })
    expect(res.ok).toBe(false)
    expect(res.message).toContain('不一致')
  })
})

describe('撤回 + 补测：旧凭证可审计，新轮次可采用', () => {
  it('旧轮次撤回后，已签收旧领用的冻结依据仍可核对；新合格轮次可用于新待办', () => {
    // 1) 历史旧领用凭证在任何变更前就存在且字段完整
    const oldPickup = pickupForTodo(TODO_K7_OLD)
    expect(oldPickup).toBeTruthy()
    expect(oldPickup!.observationNo).toBe('OBS-K7-20260828-R1')
    const frozenTarget = { x: oldPickup!.targetX, y: oldPickup!.targetY }

    // 2) 旧轮次被撤回，另一班补入合格重测坐标
    const wd = withdrawRound('K7-R1', '点位旧坐标被撤回')
    expect(wd.ok).toBe(true)
    const add = addSupplementaryRound({
      pointNo: 'K7',
      regNo: REG_WD7,
      observationNo: 'OBS-K7-20261210-R3',
      measurer: '陈岗',
      shift: '补测班（另一班）',
      sourceX: 500000.42,
      sourceY: 3000000.77,
      verify: '核对通过',
    })
    expect(add.ok).toBe(true)
    expect(add.round?.roundId).toBe('K7-R3')

    // 3) 旧凭证快照原样保留
    const stillOld = listPickups().find((p) => p.pickupId === PICK_K7_OLD)!
    expect(stillOld.observationNo).toBe('OBS-K7-20260828-R1')
    expect(stillOld.regNo).toBe(REG_WD7)
    expect({ x: stillOld.targetX, y: stillOld.targetY }).toEqual(frozenTarget)
    expect(stillOld.basisSnapshot.round.observationNo).toBe('OBS-K7-20260828-R1')

    // 4) 已撤回的 R1 不能再用于新待办签收
    const blockedOld = signPickup({ todoId: TODO_K7_NEW, roundId: 'K7-R1', signedBy: '何岸' })
    expect(blockedOld.ok).toBe(false)

    // 5) 新合格轮次 R3 可以让同一笔待办采用新一套并完成唯一签收
    const signNew = signPickup({ todoId: TODO_K7_NEW, roundId: 'K7-R3', signedBy: '何岸' })
    expect(signNew.ok).toBe(true)
    expect(signNew.pickup!.observationNo).toBe('OBS-K7-20261210-R3')
    expect(signNew.pickup!.roundId).toBe('K7-R3')
    // 新轮次目标坐标按 WD-7 参数计算：500000.42*1.000002+123.456
    expect(signNew.pickup!.targetX).toBeCloseTo(500124.876, 2)

    // 6) 再签被拒，待办仍只有一条签收
    const dup = signPickup({ todoId: TODO_K7_NEW, roundId: 'K7-R2', signedBy: '何岸' })
    expect(dup.ok).toBe(false)
    const state = getChainState()
    expect(state.pickups.filter((p) => p.todoId === TODO_K7_NEW)).toHaveLength(1)
  })

  it('补录待核对轮次不会立即成为可领取版本', () => {
    const add = addSupplementaryRound({
      pointNo: 'K9',
      regNo: REG_WD9,
      observationNo: 'OBS-K9-20261209-R2',
      measurer: '苏文',
      sourceX: 480201,
      sourceY: 2980101,
      verify: '待核对',
    })
    expect(add.ok).toBe(true)
    const results = querySources('WD-9')
    expect(results[0].claimable).toBe(false)
    expect(results[0].eligibleRounds).toHaveLength(0)
  })
})
