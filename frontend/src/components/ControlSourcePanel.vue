<template>
  <section class="control-source-panel" data-testid="control-source-panel" aria-label="控制点来源分析">
    <header class="csp-head">
      <div>
        <h3>控制点来源分析 · 同名开头按登记号区分</h3>
        <p>
          查询 <code>K7</code> 会同时看到同名开头的 <code>K7</code> 与 <code>K70</code> 两份结果；
          它们是两个物理点，分别由不同的坐标转换登记精确绑定，<b>K70 不能作为 K7 的参考点</b>。
        </p>
      </div>
    </header>

    <form class="csp-query" @submit.prevent="runQuery">
      <label>
        <span>控制点号</span>
        <input v-model="keyword" data-testid="control-analysis-input" placeholder="例如 K7（返回 K7、K70 两份）" />
      </label>
      <button class="btn primary" type="submit" data-testid="control-analysis-query">分析控制点</button>
      <span v-if="query" class="csp-count" data-testid="control-analysis-count">
        「{{ query }}」分析到 {{ analyses.length }} 个控制点
      </span>
    </form>

    <div class="csp-list" data-testid="control-analysis-results">
      <article
        v-for="item in analyses"
        :key="item.pointNo"
        class="csp-card"
        :class="{ exact: item.matchType === 'exact' }"
        :data-testid="`control-analysis-${item.pointNo}`"
      >
        <div class="csp-card-head">
          <span class="csp-point" :data-testid="`control-point-${item.pointNo}`">{{ item.pointNo }}</span>
          <span class="match-chip" :class="item.matchType">
            {{ item.matchType === 'exact' ? '点号精确匹配' : '同名开头前缀命中' }}
          </span>
          <span class="csp-reg-no mono" :data-testid="`control-register-${item.pointNo}`">登记号 {{ item.registerNo }}</span>
          <span class="claim-dot" :class="item.claimable ? 'yes' : 'no'">
            {{ item.claimable ? `合格轮次 ${item.eligibleRounds.length} 个` : '暂无可领取版本' }}
          </span>
        </div>
        <p class="csp-name">{{ item.pointName }}（状态：{{ item.status }}）</p>
        <div v-if="item.boundReg" class="csp-binding" :data-testid="`control-binding-${item.pointNo}`">
          精确绑定转换登记
          <b class="mono">{{ item.boundReg.regNo }}</b>
          （{{ item.boundReg.sourceSystem }} → {{ item.boundReg.targetSystem }}）
          <template v-if="item.prefixNeighbors.length">
            ；同名开头的 {{ item.prefixNeighbors.join('、') }} 属于其他物理点与其他登记，不得互作参考
          </template>
        </div>
        <div class="csp-rounds">
          <span v-for="round in item.rounds" :key="round.roundId" class="csp-round-tag" :class="round.verify === '核对通过' && round.state === '有效' ? 'ok' : 'bad'">
            {{ round.roundId }} · {{ round.observationNo }} · {{ round.verify }}/{{ round.state }}
          </span>
          <span v-if="!item.rounds.length" class="csp-no-round">暂无轮次</span>
        </div>
        <p v-if="!item.claimable" class="csp-reason" :data-testid="`control-reason-${item.pointNo}`">{{ item.reason }}</p>
        <div class="csp-actions">
          <button
            class="btn primary"
            type="button"
            :data-testid="`goto-transform-${item.pointNo}`"
            @click="goHandover(item.pointNo)"
          >
            从该控制点进入坐标转换与外业交接
          </button>
        </div>
      </article>
      <div v-if="!analyses.length" class="chain-empty">输入控制点号（如 K7）开始分析。</div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { analyzeControlPoints } from '@/domain/coord-chain'
import type { ControlPointAnalysis } from '@/domain/coord-chain'

const props = defineProps<{ appliedKeyword?: string }>()
const router = useRouter()

const keyword = ref('K7')
const query = ref('K7')
const analyses = ref<ControlPointAnalysis[]>(analyzeControlPoints('K7'))

function runQuery(): void {
  const kw = keyword.value.trim()
  query.value = kw
  analyses.value = analyzeControlPoints(kw)
}

watch(
  () => props.appliedKeyword,
  (value) => {
    if (value && value.trim()) {
      keyword.value = value.trim()
      runQuery()
    }
  },
)

onMounted(() => {
  if (props.appliedKeyword && props.appliedKeyword.trim()) {
    keyword.value = props.appliedKeyword.trim()
    runQuery()
  }
})

function goHandover(pointNo: string): void {
  void router.push({ path: '/transform', query: { point: pointNo } })
}
</script>

<style scoped>
.control-source-panel {
  margin: 14px 0 18px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #fff;
  padding: 16px 18px;
  box-shadow: 0 1px 2px rgb(16 24 40 / 4%);
}
.csp-head h3 { margin: 0 0 6px; font-size: 17px; color: #163e32; }
.csp-head p { margin: 0; font-size: 12.5px; line-height: 1.7; color: var(--muted); }
.csp-head code { background: #e6ede7; border-radius: 4px; padding: 0 5px; font-size: 12px; color: #163e32; }
.csp-query { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; margin: 14px 0 12px; }
.csp-query label { display: flex; flex-direction: column; gap: 4px; flex: 1 1 260px; font-size: 12px; color: var(--muted); }
.csp-query input { font: inherit; border: 1px solid #9eafa4; border-radius: 6px; padding: 8px 10px; min-height: 40px; }
.csp-count { font-size: 12px; color: #344e40; background: #e6ede7; border-radius: 999px; padding: 6px 12px; align-self: center; }
.csp-list { display: flex; flex-direction: column; gap: 10px; }
.csp-card { border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; background: #fbfdfb; }
.csp-card.exact { border-color: #708c70; box-shadow: 0 0 0 2px rgb(112 140 112 / 12%); }
.csp-card-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.csp-point { font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 18px; font-weight: 700; color: #163e32; }
.csp-reg-no { font-size: 12px; color: #344e40; }
.match-chip { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 1px solid transparent; }
.match-chip.exact { background: #dcfce7; color: #166534; border-color: #9adcb0; }
.match-chip.prefix { background: #fef3c7; color: #92400e; border-color: #f0d488; }
.claim-dot { margin-left: auto; font-size: 11px; padding: 2px 9px; border-radius: 999px; }
.claim-dot.yes { background: #dcfce7; color: #166534; }
.claim-dot.no { background: #fee2e2; color: #991b1b; }
.csp-name { margin: 6px 0 4px; font-size: 12.5px; color: var(--muted); }
.csp-binding { font-size: 12.5px; color: #192e27; line-height: 1.7; }
.csp-binding b { color: var(--brand); font-family: 'IBM Plex Mono', ui-monospace, monospace; }
.csp-rounds { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.csp-round-tag { font-size: 11.5px; border-radius: 6px; padding: 3px 8px; border: 1px solid var(--border); background: #fff; color: #344e40; }
.csp-round-tag.ok { border-color: #9adcb0; background: #f0fdf4; color: #166534; }
.csp-round-tag.bad { border-color: #f3b4b4; background: #fef2f2; color: #991b1b; }
.csp-no-round { font-size: 12px; color: var(--muted); }
.csp-reason { margin: 4px 0 8px; font-size: 12.5px; color: #7c5a12; background: #fffbeb; border: 1px solid #f0d488; border-radius: 8px; padding: 8px 10px; line-height: 1.7; }
.csp-actions { display: flex; justify-content: flex-end; }
.mono { font-family: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
.chain-empty { padding: 18px 12px; text-align: center; color: var(--muted); font-size: 13px; }
@media (max-width: 720px) {
  .claim-dot { margin-left: 0; }
  .csp-actions .btn { width: 100%; }
}
</style>
