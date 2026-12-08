import { createInitialLedger, SCHEMA_VERSION, type LedgerState } from '@/domain/equipment-ledger'

/**
 * 设备卡台账的本地持久化文档。
 * 与通用模块的 `patrol-notes:entries` 分开存放：改挂/凭据是一套带对账语义的台账。
 * 浏览器走 localStorage；非浏览器环境（Node 校验脚本）退化为内存存储。
 */
export const LEDGER_STORAGE_KEY = 'patrol-notes:equipment-ledger:v1'

let memoryDocument: LedgerState | null = null

function hasLocalStorage(): boolean {
  return typeof window !== 'undefined' && !!window.localStorage
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function migrate(raw: string): LedgerState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<LedgerState>
    if (!parsed || typeof parsed !== 'object' || !parsed.cards || !parsed.accounts) return null
    // 后续版本迁移在这里补充；当前版本直接使用
    if (parsed.schemaVersion !== SCHEMA_VERSION) {
      return { ...createInitialLedger(), ...(parsed as LedgerState), schemaVersion: SCHEMA_VERSION }
    }
    return parsed as LedgerState
  } catch {
    return null
  }
}

export function loadLedgerDocument(): LedgerState {
  if (memoryDocument) return clone(memoryDocument)
  if (hasLocalStorage()) {
    const raw = window.localStorage.getItem(LEDGER_STORAGE_KEY)
    if (raw) {
      const doc = migrate(raw)
      if (doc) {
        memoryDocument = clone(doc)
        return clone(doc)
      }
    }
    const seed = createInitialLedger()
    saveLedgerDocument(seed)
    return clone(seed)
  }
  memoryDocument = createInitialLedger()
  return clone(memoryDocument)
}

/** 读取工作副本（引擎直接在其上修改，随后必须 saveLedgerDocument）。 */
export function openLedgerDocument(): LedgerState {
  if (!memoryDocument) {
    memoryDocument = loadLedgerDocument()
  }
  return memoryDocument
}

export function saveLedgerDocument(state: LedgerState): void {
  memoryDocument = clone(state)
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(memoryDocument))
    } catch (error) {
      // 存储空间不足等情况下至少保留内存态，页面本次会话仍可操作
      console.warn('设备卡台账写入 localStorage 失败', error)
    }
  }
}

export function resetLedgerDocument(): LedgerState {
  const seed = createInitialLedger()
  saveLedgerDocument(seed)
  return clone(seed)
}

/** 供测试 / 多标签同步使用：丢弃内存缓存并重新读取。 */
export function reloadLedgerDocument(): LedgerState {
  memoryDocument = null
  return loadLedgerDocument()
}
