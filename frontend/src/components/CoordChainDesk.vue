<template>
  <section class="chain-desk" data-testid="coord-chain-desk" aria-label="坐标来源核查与外业交接">
    <header class="chain-head">
      <div class="chain-title">
        <h3>坐标来源核查 · 外业交接</h3>
        <p>
          按<b>实际登记号</b>区分来源：查询 <code>WD-7</code> 会同时命中前缀相似的
          <code>WD-70</code>（两条记录、两个登记号）。计划人员应选择实际所选 WD-7 登记
          <b class="mono">TRAN-WD7-202609-01</b> 精确绑定的物理控制点 <b>K7</b>，
          核对测量轮次、观测编号与目标坐标后，真实进入外业交接确认领取。
        </p>
      </div>
      <div class="chain-head-actions">
        <button class="btn ghost" type="button" data-testid="reset-chain" @click="onResetScenario">
          重置核查场景
        </button>
      </div>
    </header>

    <form class="chain-query-bar" @submit.prevent="runOwnQuery">
      <label class="chain-query-field">
        <span>来源坐标系 / 登记号</span>
        <input
          v-model="keyword"
          data-testid="chain-source-input"
          placeholder="例如 WD-7：命中 WD-7 与 WD-70 两条；WD-70 仅一条"
          aria-label="来源坐标系查询"
        />
      </label>
      <button class="btn primary" type="submit" data-testid="chain-source-query">查询来源</button>
      <button class="btn" type="button" data-testid="chain-source-clear" @click="clearOwnQuery">清空</button>
      <span v-if="query" class="chain-query-count" data-testid="chain-query-count" aria-live="polite">
        「{{ query }}」命中 {{ results.length }} 条登记：精确 {{ exactCount }} 条、前缀近似 {{ prefixCount }} 条
      </span>
    </form>

    <div
      v-if="message"
      class="chain-message"
      :class="message.ok ? 'ok' : 'err'"
      data-testid="chain-message"
      role="status"
    >
      {{ message.text }}
    </div>

    <div class="chain-grid">
      <!-- 左列：结果列表使用固定高度滚动区，1 条/2 条切换不会推动右列关联操作 -->
      <div class="chain-results-card">
        <div class="card-head">
          <h4>查询结果（按实际登记号区分来源）</h4>
          <span class="card-sub">点击登记号选择</span>
        </div>
        <div class="chain-result-list" data-testid="chain-results">
          <button
            v-for="item in results"
            :key="item.reg.regNo"
            type="button"
            class="chain-result-item"
            :class="{ active: selectedRegNo === item.reg.regNo }"
            :data-testid="`source-result-${item.reg.regNo}`"
            @click="selectResult(item)"
          >
            <div class="result-top">
              <span class="reg-no" :data-testid="`result-reg-${item.reg.regNo}`">{{ item.reg.regNo }}</span>
              <span class="match-chip" :class="item.matchType">{{ item.matchLabel }}</span>
            </div>
            <div class="result-route">
              {{ item.reg.sourceSystem }} <span class="arrow">→</span> {{ item.reg.targetSystem }}
            </div>
            <div class="result-meta">
              精确绑定物理点 <b :data-testid="`result-point-${item.reg.regNo}`">{{ item.reg.pointNo }}</b>
              <span class="meta-sep">｜</span>
              合格轮次 {{ item.eligibleRounds.length }}/{{ item.rounds.length }}
              <span class="claim-dot" :class="item.claimable ? 'yes' : 'no'">
                {{ item.claimable ? '可领取' : '待核 / 不可领' }}
              </span>
            </div>
            <div class="result-cta-hint">选择该登记并定位控制点 →</div>
          </button>
          <div v-if="!results.length" class="chain-empty" data-testid="chain-results-empty">
            输入源坐标系代码后查询；前缀相似的登记会一并列出，但必须以实际登记号为准选择。
          </div>
        </div>
      </div>

      <!-- 右列：选中登记的依据 + 固定位置的关联操作坞 -->
      <aside class="chain-detail-card" data-testid="chain-detail">
        <template v-if="selected">
          <div class="detail-head">
            <div class="detail-head-text">
              <span class="detail-kicker">本次实际采用的来源登记</span>
              <strong class="detail-reg" data-testid="selected-reg-no">{{ selected.reg.regNo }}</strong>
            </div>
            <span class="match-chip" :class="selected.matchType">{{ selected.matchLabel }}</span>
          </div>

          <div class="detail-route-line" data-testid="selected-route">
            <span class="route-text">
              {{ selected.reg.sourceSystem }} → {{ selected.reg.targetSystem }}（{{ selected.reg.targetSystemName }}）
            </span>
            <span class="route-binding">
              精确绑定物理控制点 <b data-testid="bound-point">{{ selected.reg.pointNo }}</b>
              <span class="point-status" :class="selected.pointStatus === '在用' ? 'yes' : 'no'">{{ selected.pointStatus }}</span>
            </span>
          </div>

          <div class="action-dock" data-testid="associated-operation">
            <span class="dock-label">关联操作</span>
            <button
              class="btn"
              type="button"
              data-testid="locate-control-point"
              @click="locateControl"
            >
              定位{{ selected.reg.pointNo }}控制点坐标
            </button>
            <button
              v-if="dockMode === 'open'"
              class="btn primary"
              type="button"
              data-testid="enter-handover-confirm"
              @click="openConfirm"
            >
              进入外业交接确认
            </button>
            <button
              v-else-if="dockMode === 'signed'"
              class="btn primary"
              type="button"
              data-testid="view-signed-voucher"
              @click="openSignedVoucher"
            >
              该待领用已签收 · 核对凭证
            </button>
            <button
              v-else
              class="btn primary"
              type="button"
              data-testid="enter-handover-confirm-disabled"
              disabled
            >
              暂无可领取版本
            </button>
          </div>
          <p v-if="dockMode === 'blocked'" class="dock-reason" data-testid="cta-disabled-reason">
            {{ selected.reason }}
          </p>
          <button
            v-if="dockMode === 'signed'"
            class="link new-application-link"
            type="button"
            data-testid="start-new-handover"
            @click="startNewApplication"
          >
            为新的领用申请发起交接（生成新的待领用单）
          </button>

          <div
            ref="roundsBlockRef"
            class="rounds-block"
            :class="{ 'locate-flash': locateFlash }"
            data-testid="rounds-block"
          >
            <h4>控制点 {{ selected.reg.pointNo }} 的测量轮次（挑选本次采用的一轮）</h4>
            <div class="round-list" data-testid="round-list">
              <div
                v-for="round in selected.rounds"
                :key="round.roundId"
                class="round-card"
                :class="{ selected: chosenRound?.roundId === round.roundId, disabled: !roundClaimable(round) }"
              >
                <label class="round-pick">
                  <input
                    type="radio"
                    name="chain-round"
                    :value="round.roundId"
                    :checked="chosenRound?.roundId === round.roundId"
                    :disabled="!roundClaimable(round)"
                    :data-testid="`round-radio-${round.roundId}`"
                    @change="chooseRound(round.roundId)"
                  />
                  <div class="round-body">
                    <div class="round-head">
                      <span class="round-id" :data-testid="`round-id-${round.roundId}`">轮次 {{ round.roundId }}</span>
                      <span class="verify-badge" :class="verifyClass(round.verify)">{{ round.verify }}</span>
                      <span class="state-badge" :class="round.state === '有效' ? 'yes' : 'no'">{{ round.state }}</span>
                    </div>
                    <div class="round-obs">
                      观测编号：<b class="mono" :data-testid="`obs-no-${round.roundId}`">{{ round.observationNo }}</b>
                    </div>
                    <div class="round-meta">{{ round.shift }} ｜ 测量员 {{ round.measurer }} ｜ {{ round.observedAt }}</div>
                    <div class="round-coords">
                      <span class="coord-item">
                        源坐标（{{ selected.reg.sourceSystem }}）：X {{ fmt(round.sourceX) }}，Y {{ fmt(round.sourceY) }}
                      </span>
                      <span class="coord-arrow" aria-hidden="true">→</span>
                      <span class="coord-item target">
                        目标坐标（{{ selected.reg.targetSystem }}）：
                        <b class="mono" :data-testid="`target-coords-${round.roundId}`">X {{ fmt(round.targetX) }}，Y {{ fmt(round.targetY) }}</b>
                      </span>
                    </div>
                    <p class="round-note">{{ round.note }}</p>
                  </div>
                </label>
                <div class="round-ops">
                  <button
                    v-if="round.state === '有效'"
                    class="link danger"
                    type="button"
                    :data-testid="`withdraw-round-${round.roundId}`"
                    @click="askWithdraw(round.roundId)"
                  >
                    撤回该轮次
                  </button>
                  <template v-if="withdrawConfirmId === round.roundId">
                    <span class="withdraw-confirm-text">确认撤回该旧轮次？</span>
                    <button class="link danger" type="button" data-testid="confirm-withdraw-round" @click="doWithdraw(round.roundId)">
                      确认撤回
                    </button>
                    <button class="link" type="button" data-testid="cancel-withdraw-round" @click="withdrawConfirmId = null">取消</button>
                  </template>
                </div>
              </div>
              <div v-if="!selected.rounds.length" class="chain-empty">该登记精确绑定的控制点下暂无轮次记录。</div>
            </div>

            <div class="add-round">
              <button class="btn ghost" type="button" data-testid="open-add-round" @click="toggleAddForm">
                {{ showAddForm ? '收起补录表单' : '另一班补入合格重测轮次' }}
              </button>
              <form v-if="showAddForm" class="add-round-form" data-testid="add-round-form" @submit.prevent="submitAddRound">
                <label>观测编号
                  <input v-model="addForm.observationNo" data-testid="add-obs-no" placeholder="如 OBS-K7-20261210-R3" required />
                </label>
                <label>测量员
                  <input v-model="addForm.measurer" data-testid="add-measurer" placeholder="补测人员" required />
                </label>
                <label>作业班次
                  <input v-model="addForm.shift" data-testid="add-shift" placeholder="如 补测班（另一班）" />
                </label>
                <label>源 X
                  <input v-model="addForm.sourceX" data-testid="add-source-x" inputmode="decimal" placeholder="500000.2" required />
                </label>
                <label>源 Y
                  <input v-model="addForm.sourceY" data-testid="add-source-y" inputmode="decimal" placeholder="3000000.4" required />
                </label>
                <label>核对结论
                  <select v-model="addForm.verify" data-testid="add-verify">
                    <option value="核对通过">核对通过（合格重测）</option>
                    <option value="待核对">待核对</option>
                    <option value="核对不通过">核对不通过</option>
                  </select>
                </label>
                <div class="add-form-actions">
                  <button class="btn primary" type="submit" data-testid="submit-add-round">补入轮次</button>
                  <button class="btn" type="button" @click="showAddForm = false">取消</button>
                </div>
              </form>
            </div>
          </div>

          <div v-if="dockMode === 'blocked'" class="reason-panel" data-testid="claim-reason">
            <h5>还未具备可领取的版本 · 待核原因</h5>
            <p>{{ selected.reason }}</p>
            <div class="reason-actions">
              <button class="btn" type="button" data-testid="back-to-query" @click="backToOriginalQuery">
                从坐标转换原查询入口继续核查
              </button>
            </div>
          </div>
        </template>

        <div v-else class="chain-detail-empty" data-testid="chain-detail-placeholder">
          请在左侧查询结果中点击一条<b>实际登记号</b>；仅前缀相似的记录（如查 WD-7 时的 WD-70）不会被当作所选来源。
        </div>
      </aside>
    </div>

    <!-- 签收记录：旧领用可随时核对当时的登记与目标坐标 -->
    <section class="pickup-history" data-testid="pickup-history">
      <div class="card-head">
        <h4>签收记录 · 原单核对</h4>
        <span class="card-sub">签收时冻结登记号 / 观测编号 / 目标坐标，后续撤回或补测不改写</span>
      </div>
      <div v-if="!pickups.length" class="chain-empty">暂无签收记录。</div>
      <article
        v-for="p in pickups"
        :key="p.pickupId"
        class="pickup-card"
        :data-testid="`pickup-card-${p.pickupId}`"
      >
        <div class="pickup-head">
          <span class="pickup-id mono" data-testid="pickup-id">{{ p.pickupId }}</span>
          <span class="signed-badge">已签收</span>
          <span class="pickup-time">{{ p.signedAt }} ｜ 接手 {{ p.signedBy }} ｜ 交出 {{ p.outPerson }}</span>
          <button
            class="link"
            type="button"
            :data-testid="`view-pickup-${p.todoId}`"
            @click="toggleVoucher(p.pickupId)"
          >
            {{ voucherOpenId === p.pickupId ? '收起当时依据' : '核对当时依据' }}
          </button>
        </div>
        <div
          v-if="voucherOpenId === p.pickupId"
          class="pickup-basis"
          :data-testid="`pickup-basis-${p.pickupId}`"
        >
          <dl class="basis-grid">
            <dt>待领用单</dt>
            <dd data-testid="history-todo-id">{{ p.todoId }}（同一笔待领用仅此一次签收）</dd>
            <dt>来源登记号</dt>
            <dd data-testid="history-reg">
              <b class="mono">{{ p.regNo }}</b>（{{ p.sourceSystem }} → {{ p.targetSystem }}）
            </dd>
            <dt>物理控制点</dt>
            <dd>{{ p.pointNo }} —— 按实际登记精确绑定，不是同名前缀的 {{ neighborOf(p.pointNo) }}</dd>
            <dt>测量轮次</dt>
            <dd>{{ p.roundId }}</dd>
            <dt>观测编号</dt>
            <dd class="mono" :data-testid="`history-obs-${p.pickupId}`">{{ p.observationNo }}</dd>
            <dt>观测班组 / 测量员</dt>
            <dd>{{ p.shift }} ｜ {{ p.measurer }} ｜ {{ p.observedAt }}</dd>
            <dt>签收时源坐标</dt>
            <dd class="mono">X {{ fmt(p.sourceX) }}，Y {{ fmt(p.sourceY) }}（{{ p.sourceSystem }}）</dd>
            <dt>签收时目标坐标</dt>
            <dd class="mono target" :data-testid="`history-target-${p.pickupId}`">
              X {{ fmt(p.targetX) }}，Y {{ fmt(p.targetY) }}（{{ p.targetSystem }}）
            </dd>
          </dl>
          <p class="snapshot-note">
            以上为签收瞬间从原单冻结的登记、观测编号与目标坐标。即使该轮次之后被撤回、另一班补入新合格轮次，
            这条旧领用仍按本凭证核对；旧选择不能冒充新登记签收，同一笔待领用也不会产生第二次已签收。
          </p>
        </div>
      </article>
    </section>

    <!-- 外业交接确认模态：查询后真实进入 -->
    <div
      v-if="confirmOpen && confirmTodo && chosenRound"
      class="modal-backdrop chain-modal-backdrop"
      data-testid="handover-modal"
      @click.self="closeConfirm"
    >
      <form class="modal chain-modal" data-testid="handover-confirm-form" @submit.prevent="submitSign">
        <h3>外业交接确认</h3>
        <p class="modal-sub">请逐项核对本次采用的控制点依据；确认后同一笔待领用单只生成一条已签收记录。</p>
        <div class="basis-table" data-testid="handover-basis">
          <div class="basis-row"><span>待领用单</span><b data-testid="confirm-todo-id">{{ confirmTodo.todoId }}</b></div>
          <div class="basis-row"><span>采用来源登记号</span><b class="mono" data-testid="confirm-reg-no">{{ selected?.reg.regNo }}</b></div>
          <div class="basis-row">
            <span>源坐标系 / 目标系</span>
            <b>{{ selected?.reg.sourceSystem }} → {{ selected?.reg.targetSystem }}（{{ selected?.reg.targetSystemName }}）</b>
          </div>
          <div class="basis-row">
            <span>控制点依据</span>
            <b data-testid="confirm-point">{{ selected?.reg.pointNo }}（实际所选登记精确绑定，非前缀同名点）</b>
          </div>
          <div class="basis-row"><span>测量轮次</span><b data-testid="confirm-round">{{ chosenRound.roundId }}</b></div>
          <div class="basis-row"><span>观测编号</span><b class="mono" data-testid="confirm-obs-no">{{ chosenRound.observationNo }}</b></div>
          <div class="basis-row"><span>观测班组 / 测量员</span><b>{{ chosenRound.shift }} ｜ {{ chosenRound.measurer }}</b></div>
          <div class="basis-row">
            <span>源坐标</span>
            <b class="mono">X {{ fmt(chosenRound.sourceX) }}，Y {{ fmt(chosenRound.sourceY) }}</b>
          </div>
          <div class="basis-row highlight">
            <span>交接目标坐标</span>
            <b class="mono" data-testid="confirm-target-coords">X {{ fmt(chosenRound.targetX) }}，Y {{ fmt(chosenRound.targetY) }}</b>
          </div>
        </div>
        <div class="party-row">
          <label>交出人员
            <input v-model="confirmOutPerson" data-testid="confirm-out-person" />
          </label>
          <label>接手人员
            <input v-model="confirmInPerson" data-testid="confirm-in-person" />
          </label>
        </div>
        <label class="check-line">
          <input type="checkbox" v-model="confirmChecked" data-testid="confirm-basis-check" />
          <span>我已逐项核对登记号、控制点、观测编号与目标坐标，确认采用该轮次办理外业领取</span>
        </label>
        <p v-if="confirmError" class="error-text" data-testid="confirm-error">{{ confirmError }}</p>
        <div class="page-actions modal-actions">
          <button class="btn" type="button" data-testid="cancel-handover" @click="closeConfirm">取消</button>
          <button
            class="btn primary"
            type="submit"
            data-testid="confirm-sign"
            :disabled="!confirmChecked || signing"
          >
            {{ signing ? '签收中…' : '确认签收并完成交接' }}
          </button>
        </div>
      </form>
    </div>

    <!-- 签收成功凭证 -->
    <div v-if="voucher" class="modal-backdrop chain-modal-backdrop" data-testid="voucher-modal">
      <div class="modal chain-modal voucher-modal" data-testid="pickup-voucher" role="dialog" aria-label="签收凭证">
        <h3>外业交接已签收</h3>
        <p class="modal-sub">本次采用的控制点依据已随凭证冻结，目标坐标与对应观测编号可一起从原单查到。</p>
        <dl class="basis-grid">
          <dt>签收凭证号</dt><dd class="mono" data-testid="voucher-pickup-id">{{ voucher.pickupId }}</dd>
          <dt>待领用单</dt><dd data-testid="voucher-todo-id">{{ voucher.todoId }}（该笔待领用仅此一次签收）</dd>
          <dt>来源登记号</dt>
          <dd><b class="mono" data-testid="voucher-reg">{{ voucher.regNo }}</b>（{{ voucher.sourceSystem }} → {{ voucher.targetSystem }}）</dd>
          <dt>控制点 / 轮次</dt><dd data-testid="voucher-point-round">{{ voucher.pointNo }} ｜ {{ voucher.roundId }}</dd>
          <dt>观测编号</dt><dd class="mono" data-testid="voucher-obs-no">{{ voucher.observationNo }}</dd>
          <dt>目标坐标</dt>
          <dd class="mono target" data-testid="voucher-target-coords">
            X {{ fmt(voucher.targetX) }}，Y {{ fmt(voucher.targetY) }}（{{ voucher.targetSystem }}）
          </dd>
          <dt>签收人 / 时间</dt><dd>{{ voucher.signedBy }} ｜ {{ voucher.signedAt }}</dd>
        </dl>
        <div class="page-actions modal-actions">
          <button class="btn primary" type="button" data-testid="close-voucher" @click="closeVoucher">完成</button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import {
  addSupplementaryRound,
  ensurePendingTodo,
  isRoundClaimable,
  listPickups,
  querySources,
  resetScenario,
  signPickup,
  withdrawRound,
} from '@/domain/coord-chain'
import type { SourceQueryResult } from '@/domain/coord-chain'
import { getChainState } from '@/data/coord-chain-store'
import {
  PICK_K7_OLD,
  type HandoverTodo,
  type MeasureRound,
  type SignedPickup,
} from '@/data/coord-scenario'

const props = defineProps<{ appliedKeyword?: string }>()
const route = useRoute()

/* ---------------- 查询与选择状态 ---------------- */
const keyword = ref('')
const query = ref('')
const results = ref<SourceQueryResult[]>([])
const selectedRegNo = ref<string | null>(null)
const selectedRoundId = ref<string | null>(null)
const pickups = ref<SignedPickup[]>(listPickups())
const message = ref<{ ok: boolean; text: string } | null>(null)
const locateFlash = ref(false)
const roundsBlockRef = ref<HTMLElement | null>(null)
let messageTimer: ReturnType<typeof setTimeout> | null = null

const withdrawConfirmId = ref<string | null>(null)
const showAddForm = ref(false)
const addForm = ref({
  observationNo: '',
  measurer: '',
  shift: '补测班（另一班）',
  sourceX: '',
  sourceY: '',
  verify: '核对通过' as MeasureRound['verify'],
  note: '',
})

/* ---------------- 交接确认模态状态 ---------------- */
const confirmOpen = ref(false)
const confirmChecked = ref(false)
const signing = ref(false)
const confirmError = ref('')
const confirmTodo = ref<HandoverTodo | null>(null)
const confirmOutPerson = ref('周岭')
const confirmInPerson = ref('何岸')
const voucher = ref<SignedPickup | null>(null)
const voucherOpenId = ref<string | null>(PICK_K7_OLD)

/* ---------------- 派生状态 ---------------- */
const selected = computed<SourceQueryResult | null>(
  () => results.value.find((item) => item.reg.regNo === selectedRegNo.value) ?? null,
)

const chosenRound = computed<MeasureRound | null>(() => {
  const rounds = selected.value?.rounds ?? []
  return rounds.find((r) => r.roundId === selectedRoundId.value) ?? selected.value?.eligibleRounds[0] ?? null
})

const exactCount = computed(() => results.value.filter((r) => r.matchType === 'exact').length)
const prefixCount = computed(() => results.value.filter((r) => r.matchType === 'prefix').length)

/** 选中登记/物理点对应的待签收单与最近签收凭证，决定关联操作坞的形态 */
const stateTick = ref(0)

const activeTodo = computed<HandoverTodo | null>(() => {
  // 依赖 stateTick：任何签收 / 建单 mutation 后刷新派生状态
  void stateTick.value
  if (!selected.value) return null
  return (
    getChainState().todos.find(
      (t) =>
        t.pointNo === selected.value!.reg.pointNo &&
        t.regNo === selected.value!.reg.regNo &&
        t.status === '待签收',
    ) ?? null
  )
})

const latestPickupForSelected = computed<SignedPickup | null>(() => {
  if (!selected.value) return null
  return (
    pickups.value
      .filter((p) => p.pointNo === selected.value!.reg.pointNo && p.regNo === selected.value!.reg.regNo)
      .sort((a, b) => b.signedAt.localeCompare(a.signedAt))[0] ?? null
  )
})

type DockMode = 'open' | 'signed' | 'blocked'
const dockMode = computed<DockMode>(() => {
  if (!selected.value) return 'blocked'
  if (!selected.value.claimable || !chosenRound.value) return 'blocked'
  if (activeTodo.value) return 'open'
  if (latestPickupForSelected.value) return 'signed'
  return 'open'
})

/* ---------------- 工具 ---------------- */
function fmt(value: number): string {
  return Number.isFinite(value) ? value.toFixed(3) : '—'
}

function roundClaimable(round: MeasureRound): boolean {
  return isRoundClaimable(round)
}

function verifyClass(verify: MeasureRound['verify']): string {
  if (verify === '核对通过') return 'ok'
  if (verify === '待核对') return 'warn'
  return 'bad'
}

function neighborOf(pointNo: string): string {
  if (pointNo === 'K7') return 'K70'
  if (pointNo === 'K70') return 'K7'
  return '同名前缀点'
}

function flash(payload: { ok: boolean; text: string }): void {
  message.value = payload
  if (messageTimer) clearTimeout(messageTimer)
  messageTimer = setTimeout(() => {
    message.value = null
  }, 6000)
}

function refreshResults(preserveSelection = true): void {
  const kw = query.value || keyword.value
  results.value = querySources(kw)
  pickups.value = listPickups()
  stateTick.value += 1
  if (preserveSelection && selectedRegNo.value && results.value.some((r) => r.reg.regNo === selectedRegNo.value)) {
    syncDefaultRound()
    return
  }
  const exact = results.value.filter((r) => r.matchType === 'exact')
  const next = exact.length === 1 ? exact[0] : results.value[0] ?? null
  selectedRegNo.value = next?.reg.regNo ?? null
  selectedRoundId.value = null
  syncDefaultRound()
}

function syncDefaultRound(): void {
  const rounds = selected.value?.rounds ?? []
  if (selectedRoundId.value && rounds.some((r) => r.roundId === selectedRoundId.value && isRoundClaimable(r))) {
    return
  }
  selectedRoundId.value = selected.value?.eligibleRounds[0]?.roundId ?? null
}

/* ---------------- 查询交互 ---------------- */
function runQuery(kw: string): void {
  const normalized = kw.trim()
  keyword.value = normalized
  query.value = normalized
  refreshResults(false)
}

function runOwnQuery(): void {
  runQuery(keyword.value)
}

function clearOwnQuery(): void {
  keyword.value = ''
  query.value = ''
  results.value = []
  selectedRegNo.value = null
  selectedRoundId.value = null
}

function selectResult(item: SourceQueryResult): void {
  selectedRegNo.value = item.reg.regNo
  selectedRoundId.value = null
  syncDefaultRound()
  message.value = null
}

function chooseRound(roundId: string): void {
  selectedRoundId.value = roundId
}

/** 与工作台顶部生产筛选框联动：外部（主查询）已应用的源坐标系条件 */
watch(
  () => props.appliedKeyword,
  (value) => {
    if (value && value.trim()) runQuery(value)
  },
)

onMounted(() => {
  const q = route.query
  if (typeof q.point === 'string' && q.point.trim()) {
    openPointFromControl(q.point.trim())
    return
  }
  if (typeof q.q === 'string' && q.q.trim()) {
    runQuery(q.q)
    return
  }
  if (props.appliedKeyword && props.appliedKeyword.trim()) {
    runQuery(props.appliedKeyword)
  }
})

/** 从控制点分析面板跳转过来：K7 → 定位 WD-7 登记并默认选中旧轮次 */
function openPointFromControl(pointNo: string): void {
  const reg = getChainState().registrations.find((r) => r.pointNo === pointNo)
  if (!reg) {
    runQuery(pointNo)
    return
  }
  runQuery(reg.sourceSystem)
  selectedRegNo.value = reg.regNo
  selectedRoundId.value = null
  syncDefaultRound()
  setTimeout(() => roundsBlockRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120)
}

function locateControl(): void {
  syncDefaultRound()
  locateFlash.value = true
  roundsBlockRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  setTimeout(() => {
    locateFlash.value = false
  }, 1600)
}

function backToOriginalQuery(): void {
  const input = document.querySelector<HTMLInputElement>('[data-testid="filter-源坐标系"]')
  if (input) {
    input.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setTimeout(() => input.focus(), 350)
  }
}

/* ---------------- 撤回 / 补录 ---------------- */
function askWithdraw(roundId: string): void {
  withdrawConfirmId.value = roundId
}

function doWithdraw(roundId: string): void {
  const result = withdrawRound(roundId)
  withdrawConfirmId.value = null
  flash({ ok: result.ok, text: result.message })
  if (!result.ok) return
  if (selectedRoundId.value === roundId) selectedRoundId.value = null
  refreshResults(true)
}

function toggleAddForm(): void {
  showAddForm.value = !showAddForm.value
  if (showAddForm.value) {
    addForm.value = {
      observationNo: '',
      measurer: '',
      shift: '补测班（另一班）',
      sourceX: '',
      sourceY: '',
      verify: '核对通过',
      note: '',
    }
  }
}

function submitAddRound(): void {
  if (!selected.value) return
  const result = addSupplementaryRound({
    pointNo: selected.value.reg.pointNo,
    regNo: selected.value.reg.regNo,
    observationNo: addForm.value.observationNo,
    measurer: addForm.value.measurer,
    shift: addForm.value.shift,
    sourceX: Number(addForm.value.sourceX),
    sourceY: Number(addForm.value.sourceY),
    verify: addForm.value.verify,
    note: addForm.value.note,
  })
  if (!result.ok || !result.round) {
    flash({ ok: false, text: result.message })
    return
  }
  flash({ ok: true, text: result.message })
  showAddForm.value = false
  refreshResults(true)
  selectedRoundId.value = result.round.roundId
}

function onResetScenario(): void {
  resetScenario()
  confirmOpen.value = false
  voucher.value = null
  voucherOpenId.value = PICK_K7_OLD
  withdrawConfirmId.value = null
  showAddForm.value = false
  flash({ ok: true, text: '核查场景已重置为初始种子状态。' })
  runQuery('WD-7')
}

/* ---------------- 交接确认 / 签收 ---------------- */
function openConfirm(): void {
  if (!selected.value || !chosenRound.value) {
    flash({ ok: false, text: '当前登记下没有核对通过的轮次，暂不能进入交接确认。' })
    return
  }
  const todo = activeTodo.value
  const ensured = todo ?? ensurePendingTodo({
    pointNo: selected.value.reg.pointNo,
    regNo: selected.value.reg.regNo,
    outPerson: confirmOutPerson.value,
    inPerson: confirmInPerson.value,
  })
  confirmTodo.value = ensured
  confirmOutPerson.value = ensured.outPerson
  confirmInPerson.value = ensured.inPerson
  confirmChecked.value = false
  confirmError.value = ''
  confirmOpen.value = true
}

function startNewApplication(): void {
  if (!selected.value) return
  const ensured = ensurePendingTodo({
    pointNo: selected.value.reg.pointNo,
    regNo: selected.value.reg.regNo,
    outPerson: confirmOutPerson.value,
    inPerson: confirmInPerson.value,
  })
  confirmTodo.value = ensured
  confirmOutPerson.value = ensured.outPerson
  confirmInPerson.value = ensured.inPerson
  confirmChecked.value = false
  confirmError.value = ''
  confirmOpen.value = true
}

function openSignedVoucher(): void {
  const pickup = latestPickupForSelected.value
  if (pickup) voucher.value = pickup
}

function closeConfirm(): void {
  confirmOpen.value = false
  confirmError.value = ''
}

function closeVoucher(): void {
  voucher.value = null
  refreshResults(true)
}

async function submitSign(): Promise<void> {
  if (!confirmTodo.value || !chosenRound.value || signing.value) return
  signing.value = true
  confirmError.value = ''
  try {
    const result = signPickup({
      todoId: confirmTodo.value.todoId,
      roundId: chosenRound.value.roundId,
      signedBy: confirmInPerson.value,
      outPerson: confirmOutPerson.value,
    })
    if (!result.ok || !result.pickup) {
      confirmError.value = result.message
      return
    }
    confirmOpen.value = false
    voucher.value = result.pickup
    voucherOpenId.value = result.pickup.pickupId
    refreshResults(true)
  } finally {
    signing.value = false
  }
}

/* ---------------- 历史凭证展开 ---------------- */
function toggleVoucher(pickupId: string): void {
  voucherOpenId.value = voucherOpenId.value === pickupId ? null : pickupId
}
</script>

<style scoped>
.chain-desk {
  margin: 14px 0 18px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #fff;
  padding: 16px 18px;
  box-shadow: 0 1px 2px rgb(16 24 40 / 4%);
}
.chain-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}
.chain-title h3 {
  margin: 0 0 6px;
  font-size: 17px;
  color: #163e32;
}
.chain-title p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--muted);
  max-width: 980px;
}
.chain-title code {
  background: #e6ede7;
  border-radius: 4px;
  padding: 0 5px;
  font-size: 12px;
  color: #163e32;
}
.chain-head-actions { flex-shrink: 0; }

.chain-query-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: flex-end;
  margin: 14px 0 12px;
  padding: 12px;
  background: #f6f9f4;
  border: 1px solid var(--border);
  border-radius: 10px;
}
.chain-query-field { display: flex; flex-direction: column; gap: 4px; flex: 1 1 280px; }
.chain-query-field span { font-size: 12px; color: var(--muted); }
.chain-query-field input {
  font: inherit;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 8px 10px;
  min-height: 40px;
}
.chain-query-count {
  font-size: 12px;
  color: #344e40;
  background: #e6ede7;
  border-radius: 999px;
  padding: 6px 12px;
  align-self: center;
}
.chain-message {
  border-radius: 8px;
  padding: 9px 12px;
  font-size: 13px;
  margin-bottom: 10px;
  line-height: 1.5;
}
.chain-message.ok { background: #dcfce7; color: #166534; border: 1px solid #9adcb0; }
.chain-message.err { background: #fee2e2; color: #991b1b; border: 1px solid #f3b4b4; }

.chain-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.02fr) minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}
.chain-results-card,
.chain-detail-card,
.pickup-history {
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #fff;
}
.chain-results-card { overflow: hidden; }
.card-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  padding: 11px 14px;
  border-bottom: 1px solid var(--border);
  background: #f3f7f2;
}
.card-head h4 { margin: 0; font-size: 14px; color: #192e27; }
.card-sub { font-size: 11.5px; color: var(--muted); }

/* 固定高度滚动列表：结果 1 条 vs 2 条只改变滚动内容，不改变右列操作位置，
   也不改变整个工作区的总高度（表格 / 分析入口等下方元素因此不发生纵向跳动）。 */
.chain-result-list {
  height: 318px;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.chain-result-item {
  text-align: left;
  width: 100%;
  border: 1px solid var(--border);
  background: #fbfdfb;
  border-radius: 9px;
  padding: 10px 12px;
  cursor: pointer;
  font: inherit;
  color: inherit;
  transition: border-color 0.12s, box-shadow 0.12s, background 0.12s;
}
.chain-result-item:hover { border-color: #708c70; background: #f4f8f2; }
.chain-result-item.active {
  border-color: var(--brand);
  box-shadow: 0 0 0 2px rgb(31 111 235 / 14%);
  background: #f2f7ff;
}
.result-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.reg-no { font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 13px; font-weight: 700; color: #163e32; }
.match-chip {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  white-space: nowrap;
  border: 1px solid transparent;
}
.match-chip.exact { background: #dcfce7; color: #166534; border-color: #9adcb0; }
.match-chip.prefix { background: #fef3c7; color: #92400e; border-color: #f0d488; }
.result-route { font-size: 13px; margin: 5px 0 3px; color: #192e27; }
.result-route .arrow, .coord-arrow { color: var(--brand); font-weight: 700; }
.result-meta { font-size: 12px; color: var(--muted); display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.result-meta b { color: #192e27; font-family: 'IBM Plex Mono', ui-monospace, monospace; }
.meta-sep { color: #c2ccc5; }
.claim-dot { margin-left: auto; font-size: 11px; padding: 1px 8px; border-radius: 999px; }
.claim-dot.yes { background: #dcfce7; color: #166534; }
.claim-dot.no { background: #fee2e2; color: #991b1b; }
.result-cta-hint { margin-top: 6px; font-size: 12px; color: var(--brand); font-weight: 600; }
.chain-empty { padding: 18px 12px; text-align: center; color: var(--muted); font-size: 13px; line-height: 1.7; }

.chain-detail-card { padding: 14px 16px 16px; }
.chain-detail-empty { padding: 30px 12px; text-align: center; color: var(--muted); font-size: 13px; line-height: 1.8; }
.detail-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; min-height: 44px; }
.detail-head-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.detail-kicker { font-size: 11.5px; color: var(--muted); }
.detail-reg { font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 16px; color: #163e32; word-break: break-all; }
.detail-route-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-height: 40px;
  font-size: 12.5px;
  color: #344e40;
  margin: 4px 0 8px;
}
.route-text { min-width: 0; }
.route-binding { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.route-binding b { font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 14px; color: var(--brand); }
.point-status { font-size: 11px; padding: 1px 8px; border-radius: 999px; }
.point-status.yes { background: #dcfce7; color: #166534; }
.point-status.no { background: #fee2e2; color: #991b1b; }

/* 关联操作坞：固定在详情卡顶部区域，按钮纵向位置不随结果条数变化 */
.action-dock {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 12px;
  margin-bottom: 10px;
  background: #f3f7f2;
  border: 1px solid var(--border);
  border-radius: 10px;
  min-height: 58px;
}
.dock-label {
  font-size: 12px;
  font-weight: 700;
  color: #344e40;
  background: #e6ede7;
  border-radius: 6px;
  padding: 4px 8px;
  margin-right: 2px;
}
.action-dock .btn { min-height: 40px; }
.dock-reason { margin: 0 0 10px; font-size: 12.5px; color: #92400e; background: #fef3c7; border: 1px solid #f0d488; border-radius: 8px; padding: 8px 10px; line-height: 1.6; }
.new-application-link { font-size: 12px; margin: 0 0 8px; }

.rounds-block { border-top: 1px dashed var(--border); padding-top: 10px; border-radius: 8px; transition: box-shadow 0.3s; }
.rounds-block.locate-flash { box-shadow: 0 0 0 3px rgb(171 110 41 / 35%); }
.rounds-block h4 { margin: 0 0 8px; font-size: 13.5px; color: #192e27; }
/* 轮次列表固定视窗高度并内部滚动：K7 两轮 vs K70 一轮时操作坞与卡片高度保持一致 */
.round-list {
  height: 330px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 2px;
}
.round-card {
  border: 1px solid var(--border);
  border-radius: 9px;
  padding: 10px 12px;
  background: #fbfdfb;
  flex-shrink: 0;
}
.round-card.selected { border-color: var(--brand); background: #f2f7ff; box-shadow: 0 0 0 2px rgb(31 111 235 / 12%); }
.round-card.disabled { background: #f6f7f6; opacity: 0.82; }
.round-pick { display: flex; gap: 10px; cursor: pointer; }
.round-pick input[type='radio'] { margin-top: 4px; width: 16px; height: 16px; accent-color: var(--brand); flex-shrink: 0; }
.round-body { min-width: 0; flex: 1; }
.round-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.round-id { font-weight: 700; font-size: 13px; color: #163e32; font-family: 'IBM Plex Mono', ui-monospace, monospace; }
.verify-badge, .state-badge { font-size: 11px; padding: 1px 8px; border-radius: 999px; }
.verify-badge.ok, .state-badge.yes { background: #dcfce7; color: #166534; }
.verify-badge.warn { background: #fef3c7; color: #92400e; }
.verify-badge.bad, .state-badge.no { background: #fee2e2; color: #991b1b; }
.round-obs { font-size: 12.5px; margin: 4px 0 2px; color: #192e27; }
.round-meta { font-size: 12px; color: var(--muted); margin-bottom: 4px; }
.round-coords { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: #344e40; }
.round-coords .coord-arrow { display: none; }
.coord-item.target b { color: #163e32; }
.round-note { margin: 6px 0 0; font-size: 11.5px; color: var(--muted); line-height: 1.6; }
.round-ops { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px; padding-left: 26px; }
.link.danger { color: #b42318; }
.withdraw-confirm-text { font-size: 12px; color: #991b1b; }

.add-round { margin-top: 4px; }
.add-round-form {
  margin-top: 8px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 12px;
  background: #f6f9f4;
  border: 1px solid var(--border);
  border-radius: 9px;
}
.add-round-form label { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: var(--muted); }
.add-round-form input, .add-round-form select {
  font: inherit;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 7px 8px;
  min-height: 36px;
}
.add-form-actions { grid-column: 1 / -1; display: flex; gap: 8px; }

.reason-panel {
  margin-top: 10px;
  border: 1px solid #f0d488;
  background: #fffbeb;
  border-radius: 10px;
  padding: 12px 14px;
}
.reason-panel h5 { margin: 0 0 6px; font-size: 13.5px; color: #92400e; }
.reason-panel p { margin: 0 0 10px; font-size: 12.5px; line-height: 1.7; color: #7c5a12; }

.pickup-history { margin-top: 14px; padding-bottom: 12px; }
.pickup-card { border-bottom: 1px solid #eef2ef; padding: 12px 14px; }
.pickup-card:last-child { border-bottom: none; }
.pickup-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.pickup-id { font-weight: 700; font-size: 13px; color: #163e32; }
.signed-badge { background: #dcfce7; color: #166534; font-size: 11px; padding: 2px 9px; border-radius: 999px; font-weight: 700; }
.pickup-time { font-size: 12px; color: var(--muted); }
.pickup-head .link { margin-left: auto; }
.pickup-basis { margin-top: 10px; background: #fafcf9; border: 1px solid var(--border); border-radius: 9px; padding: 10px 12px; }
.basis-grid {
  display: grid;
  grid-template-columns: 150px minmax(0, 1fr);
  gap: 6px 12px;
  margin: 0;
}
.basis-grid dt { font-size: 12px; color: var(--muted); }
.basis-grid dd { margin: 0; font-size: 12.5px; color: #192e27; line-height: 1.6; word-break: break-word; }
.basis-grid dd.target, .mono.target { color: #166534; font-weight: 700; }
.mono { font-family: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
.snapshot-note { margin: 10px 0 0; font-size: 12px; color: #50665e; line-height: 1.7; border-top: 1px dashed var(--border); padding-top: 8px; }

/* 模态 */
.chain-modal-backdrop { z-index: 40; }
.chain-modal { width: min(680px, 100%); }
.modal-sub { font-size: 12.5px; color: var(--muted); line-height: 1.7; margin: 4px 0 14px; }
.basis-table { border: 1px solid var(--border); border-radius: 10px; overflow: hidden; margin-bottom: 12px; }
.basis-row { display: flex; justify-content: space-between; gap: 14px; padding: 8px 12px; font-size: 12.5px; border-bottom: 1px solid #eef2ef; align-items: baseline; }
.basis-row:last-child { border-bottom: none; }
.basis-row span { color: var(--muted); flex-shrink: 0; }
.basis-row b { text-align: right; color: #192e27; font-weight: 600; }
.basis-row.highlight { background: #f2f7ff; }
.basis-row.highlight b { color: var(--brand); font-size: 14px; }
.party-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
.party-row label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
.party-row input { font: inherit; border: 1px solid #9eafa4; border-radius: 6px; padding: 8px; min-height: 40px; }
.check-line { display: flex; gap: 8px; align-items: flex-start; font-size: 12.5px; color: #344e40; line-height: 1.6; margin-bottom: 12px; }
.check-line input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--brand); flex-shrink: 0; }
.modal-actions { justify-content: flex-end; margin-top: 6px; }
.voucher-modal h3 { color: #166534; }
.voucher-modal .basis-grid { grid-template-columns: 130px minmax(0, 1fr); margin: 10px 0 16px; }

@media (max-width: 980px) {
  .chain-grid { grid-template-columns: 1fr; }
  .chain-result-list { height: 260px; }
  .round-list { height: 300px; }
  .basis-grid, .voucher-modal .basis-grid { grid-template-columns: 120px minmax(0, 1fr); }
}
</style>
