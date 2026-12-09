import { buildSeedChainState, type ChainState } from './coord-scenario'

/**
 * 坐标来源核查 / 外业交接领用的独立持久化层。
 * 与通用模块表（survey-field-desk:entries）分开存放轮次、待领用单与签收凭证，
 * 首次打开用 coord-scenario 的业务场景播种，之后所有流转都落盘。
 */
const CHAIN_STORAGE_KEY = 'survey-field-desk:coord-chain:v1'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStorage(): ChainState {
  const fallback = buildSeedChainState()
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(CHAIN_STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(CHAIN_STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as ChainState
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.registrations)) {
      throw new Error('bad chain state')
    }
    // 以种子为底，补齐可能缺失的集合，避免旧版本数据导致页面崩溃
    return { ...fallback, ...parsed }
  } catch {
    window.localStorage.setItem(CHAIN_STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

let cache: ChainState | null = null

export function getChainState(): ChainState {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function saveChainState(state: ChainState): void {
  cache = state
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(CHAIN_STORAGE_KEY, JSON.stringify(state))
  }
}

/** 在当前状态上执行变更并落盘，返回最新状态 */
export function mutateChainState(mutator: (state: ChainState) => void): ChainState {
  const state = clone(getChainState())
  mutator(state)
  saveChainState(state)
  return state
}

export function resetChainState(): ChainState {
  const fresh = buildSeedChainState()
  saveChainState(fresh)
  return clone(fresh)
}

export function chainStorageKey(): string {
  return CHAIN_STORAGE_KEY
}
