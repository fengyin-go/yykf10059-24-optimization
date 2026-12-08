/**
 * 设备卡 · 备件改挂 · 领用凭据 领域引擎（纯逻辑，不依赖 Vue / DOM）。
 *
 * 核心业务约定（对应“M2 五件备件改挂 M3，旧页迟到领两件”场景）：
 * 1. 领用凭据一经签发，就快照“当时领用的设备号”（equipmentCode），改挂后也不变，
 *    凭同一个凭据编号随时能查回原设备与原领用时刻。
 * 2. 重复提交同一凭据（同一编号 / 同一幂等键）只扣一次库存；签发中断后可凭原编号继续。
 * 3. 改挂单按“实际交割量”结算：交割期间旧设备页已签发的领用先入账，
 *    余下余量才实际转入新设备，设备台账与领用清单必须对得上。
 * 4. 尚未签发的旧设备页提交时以台账当前归属/余量为准核对，已全数转出的余量不得再次发走。
 * 5. 凭据附注里保留的历史设备号（如“历史设备:M1”）始终可解析、可辨认。
 */

// ── 类型定义 ────────────────────────────────────────────────────────────

export type CardStatus = 'active' | 'reassigned' | 'retired'

export interface EquipmentCard {
  /** 设备编号，如 M2 / M3（领用凭据上沿用的旧设备号） */
  code: string
  /** 设备名称 */
  name: string
  /** 型号规格 */
  model: string
  /** 所属区域 */
  area: string
  /** 当前库位编号 */
  locationCode: string
  /** 当前库位名称 */
  locationName: string
  /** 负责人 / 库管 */
  owner: string
  cardStatus: CardStatus
  createdAt: string
  updatedAt: string
}

export interface SpareDefinition {
  /** 备件编号 */
  code: string
  /** 备件名称 */
  name: string
  /** 计量单位 */
  unit: string
  spec: string
}

/** 备件在某台设备（某个库位）上的余量账户 */
export interface StockAccount {
  key: string
  spareCode: string
  equipmentCode: string
  locationCode: string
  /** 现场余量（台账当前结存） */
  quantity: number
  updatedAt: string
}

export type MovementType =
  | 'opening' // 期初结存
  | 'issue' // 领用发出
  | 'transfer-out' // 改挂转出
  | 'transfer-in' // 改挂转入
  | 'transfer-adjust' // 迟到凭据导致的交割冲减（新设备侧）
  | 'reclass' // 改挂/领用重分类冲回（旧设备侧）

export interface StockMovement {
  id: string
  /** 幂等键：同一业务动作只允许入账一次 */
  idempotencyKey: string
  type: MovementType
  spareCode: string
  /** 记账归属设备 */
  equipmentCode: string
  locationCode: string
  /** 绝对数量 */
  quantity: number
  /** 带符号变动：入库为正，出库为负 */
  delta: number
  refType: 'opening' | 'voucher' | 'transfer' | 'adjust'
  /** 凭据编号 / 改挂单号 */
  refNo: string
  /** 业务发生时刻（领用时刻 / 交割时刻，保留原值） */
  occurredAt: string
  /** 入账时刻 */
  postedAt: string
  note?: string
}

export type VoucherStatus = 'draft' | 'issuing' | 'issued' | 'void'
export type VoucherSource = 'card' | 'phone-stale' | 'manual'

export interface RequisitionVoucher {
  /** 领用凭据编号：刷新、中断、重复提交都凭它取据 */
  voucherNo: string
  /** 客户端提交幂等键（重复提交同一凭据时去重） */
  submissionKey?: string
  /** 签发时快照的设备编号（旧设备号），永不被改挂覆盖 */
  equipmentCode: string
  /** 签发时快照的设备名称 */
  equipmentName: string
  spareCode: string
  spareName: string
  quantity: number
  unit: string
  status: VoucherStatus
  /** 建单时刻 */
  createdAt: string
  /** 领用时刻（签发时刻；旧手机回传时保留手机上的原时刻） */
  issuedAt?: string
  /** 入账时刻 */
  postedAt?: string
  source: VoucherSource
  operator?: string
  /** 原始附注（其中的历史设备标记保留可辨认） */
  note?: string
  /** 从附注解析出的历史设备编号 */
  historyEquipment: string[]
  /** 关联改挂单号（交割期间迟到的凭据） */
  linkedTransferNo?: string
}

export type TransferStatus = 'settling' | 'settled' | 'adjusted'

export interface TransferAdjustment {
  at: string
  quantity: number
  voucherNo?: string
  reason: string
}

export interface ReassignmentOrder {
  /** 改挂 / 交割单号 */
  transferNo: string
  spareCode: string
  /** 转出设备（旧设备） */
  fromEquipmentCode: string
  /** 转入设备（新设备） */
  toEquipmentCode: string
  /** 申请转出数量（M2 持有 5 件要转到 M3） */
  requestedQuantity: number
  /** 实际交割量（按实际交割对账） */
  deliveredQuantity: number
  status: TransferStatus
  createdAt: string
  settledAt?: string
  /** 结算说明（含迟到领用的去向） */
  reason?: string
  /** 交割期间到达的领用凭据编号 */
  linkedVoucherNos: string[]
  adjustments: TransferAdjustment[]
  note?: string
}

export type TodoStatus = 'waiting' | 'ready' | 'partial' | 'done'

/** 新设备的领料待办，随改挂交割更新 */
export interface PickupTodo {
  todoNo: string
  equipmentCode: string
  spareCode: string
  /** 需求数量（M3 备料 5 件） */
  requestedQuantity: number
  /** 本次交割实际到料数量 */
  deliveredQuantity: number
  /** 已凭领用凭据发出数量 */
  issuedQuantity: number
  status: TodoStatus
  createdAt: string
  updatedAt: string
  note?: string
}

export type SyncStatus = 'synced' | 'pending' | 'conflict'

export interface LocationSyncState {
  accountKey: string
  status: SyncStatus
  /** 库位系统同步过来的余量 */
  syncedQuantity: number
  syncedAt: string
  message?: string
}

export interface SubmissionRecord {
  key: string
  voucherNo: string
  at: string
}

export interface LedgerState {
  schemaVersion: number
  seededAt: string
  cards: Record<string, EquipmentCard>
  spares: Record<string, SpareDefinition>
  accounts: Record<string, StockAccount>
  movements: StockMovement[]
  vouchers: Record<string, RequisitionVoucher>
  transfers: Record<string, ReassignmentOrder>
  todos: Record<string, PickupTodo>
  locationSync: Record<string, LocationSyncState>
  submissions: Record<string, SubmissionRecord>
  counters: { movement: number }
}

// ── 结果与错误 ─────────────────────────────────────────────────────────

export type LedgerErrorCode =
  | 'EQUIPMENT_NOT_FOUND'
  | 'SPARE_NOT_FOUND'
  | 'VOUCHER_NOT_FOUND'
  | 'TRANSFER_NOT_FOUND'
  | 'TODO_NOT_FOUND'
  | 'INVALID_QUANTITY'
  | 'INSUFFICIENT_BALANCE'
  | 'INVALID_STATE'
  | 'SAME_EQUIPMENT'

export class LedgerError extends Error {
  code: LedgerErrorCode
  details?: Record<string, unknown>
  constructor(code: LedgerErrorCode, message: string, details?: Record<string, unknown>) {
    super(message)
    this.name = 'LedgerError'
    this.code = code
    this.details = details
  }
}

export interface VoucherCommandResult {
  voucher: RequisitionVoucher
  /** 同一凭据 / 同一提交键重复提交时为 true，库存未再次扣减 */
  deduplicated: boolean
  /** 本次是否真正写入了出库流水 */
  movementPosted: boolean
  /** 旧手机迟到凭据是否触发了改挂交割重分类 */
  reconciled?: boolean
}

export interface TransferSettleResult {
  order: ReassignmentOrder
  deliveredQuantity: number
  lateVoucherNos: string[]
  lateQuantity: number
}

// ── 基础工具 ────────────────────────────────────────────────────────────

export const SCHEMA_VERSION = 1
export const FOCAL_SPARE = 'BJ-SEAL-01'
export const M2_CODE = 'M2'
export const M3_CODE = 'M3'

export function accountKey(spareCode: string, equipmentCode: string): string {
  return `${spareCode}@${equipmentCode}`
}

export function nowIso(clock: () => string = () => new Date().toISOString()): string {
  return clock()
}

/** 把“2026-12-08 09:12”这类场景时间归一化为带 +08:00 的 ISO 字符串。 */
export function normalizeSceneTime(input: string | undefined, fallbackIso?: string): string {
  const text = (input ?? '').trim()
  if (!text) return fallbackIso ?? new Date().toISOString()
  const compact = text.replace(/\//g, '-')
  const m = compact.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/)
  if (m) {
    const seconds = m[4] ?? '00'
    return `${m[1]}T${m[2]}:${m[3]}:${seconds}+08:00`
  }
  const parsed = new Date(text)
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString()
  return fallbackIso ?? new Date().toISOString()
}

/** 以北京时区格式化 ISO 时间，保证场景里的“领用时刻”按本地业务时间展示。 */
export function formatBeijing(iso: string | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(d)
      .replace(/\//g, '-')
  } catch {
    return d.toLocaleString('zh-CN')
  }
}

const HISTORY_PATTERNS: Array<{ marker: RegExp; label: string }> = [
  { marker: /历史设备[:：]\s*([A-Za-z0-9][A-Za-z0-9_-]*)/g, label: '历史设备' },
  { marker: /改挂前(?:设备|设备号)?[:：]\s*([A-Za-z0-9][A-Za-z0-9_-]*)/g, label: '改挂前设备' },
  { marker: /原设备号?[:：]\s*([A-Za-z0-9][A-Za-z0-9_-]*)/g, label: '原设备' },
  { marker: /关联设备[:：]\s*([A-Za-z0-9][A-Za-z0-9_-]*)/g, label: '关联设备' },
]

/** 从附注中辨认历史设备号（去重、保序）。 */
export function parseHistoryEquipment(note: string | undefined): string[] {
  if (!note) return []
  const found: string[] = []
  for (const { marker } of HISTORY_PATTERNS) {
    const re = new RegExp(marker.source, marker.flags)
    let match: RegExpExecArray | null
    while ((match = re.exec(note)) !== null) {
      const code = match[1]
      if (code && !found.includes(code)) found.push(code)
    }
  }
  return found
}

export function getCard(state: LedgerState, equipmentCode: string): EquipmentCard {
  const card = state.cards[equipmentCode]
  if (!card) throw new LedgerError('EQUIPMENT_NOT_FOUND', `没有找到设备卡：${equipmentCode}`, { equipmentCode })
  return card
}

export function getSpare(state: LedgerState, spareCode: string): SpareDefinition {
  const spare = state.spares[spareCode]
  if (!spare) throw new LedgerError('SPARE_NOT_FOUND', `没有找到备件：${spareCode}`, { spareCode })
  return spare
}

export function getAccount(
  state: LedgerState,
  spareCode: string,
  equipmentCode: string,
): StockAccount | undefined {
  return state.accounts[accountKey(spareCode, equipmentCode)]
}

/** 当前现场余量（以账户结存为准；账户由流水事务维护）。 */
export function availableQuantity(state: LedgerState, spareCode: string, equipmentCode: string): number {
  return getAccount(state, spareCode, equipmentCode)?.quantity ?? 0
}

function assertPositiveQuantity(quantity: number, field = '数量'): void {
  if (!Number.isFinite(quantity) || !Number.isInteger(quantity) || quantity <= 0) {
    throw new LedgerError('INVALID_QUANTITY', `${field}必须是大于 0 的整数`, { quantity })
  }
}

// ── 初始场景播种：M2 五件 → M3 的改挂交割 + 迟到两件领用 ─────────────────

/**
 * 构造初始台账：
 * - M2（2号循环泵，库位 KW-A-02）持有机械密封件 BJ-SEAL-01 共 5 件；
 * - M3（3号循环泵，库位 KW-B-03）当前 0 件，有一张 5 件的领料待办；
 * - M1 为历史设备卡，留有一张带“历史设备:M0”附注的已签发凭据。
 * 场景中的改挂、迟到领用、结算由命令函数按剧情推进。
 */
export function createInitialLedger(clock: () => string = () => new Date().toISOString()): LedgerState {
  const seededAt = '2026-12-08T08:30:00+08:00'
  const state: LedgerState = {
    schemaVersion: SCHEMA_VERSION,
    seededAt,
    cards: {
      M2: {
        code: 'M2',
        name: '2号循环泵',
        model: 'CP-2200',
        area: '一号泵房',
        locationCode: 'KW-A-02',
        locationName: '备件库 A 区 02 架',
        owner: '库管 周敏',
        cardStatus: 'active',
        createdAt: '2026-01-02T09:00:00+08:00',
        updatedAt: seededAt,
      },
      M3: {
        code: 'M3',
        name: '3号循环泵',
        model: 'CP-2200',
        area: '一号泵房',
        locationCode: 'KW-B-03',
        locationName: '备件库 B 区 03 架',
        owner: '库管 周敏',
        cardStatus: 'active',
        createdAt: '2026-03-11T09:00:00+08:00',
        updatedAt: seededAt,
      },
      M1: {
        code: 'M1',
        name: '1号循环泵（历史设备）',
        model: 'CP-1800',
        area: '一号泵房',
        locationCode: 'KW-C-01',
        locationName: '备件库 C 区 01 架（旧库位）',
        owner: '库管 周敏',
        cardStatus: 'reassigned',
        createdAt: '2025-06-01T09:00:00+08:00',
        updatedAt: '2026-11-20T16:00:00+08:00',
      },
    },
    spares: {
      [FOCAL_SPARE]: {
        code: FOCAL_SPARE,
        name: '机械密封件',
        unit: '件',
        spec: 'MG1-45 / 耐温 120℃',
      },
    },
    accounts: {},
    movements: [],
    vouchers: {},
    transfers: {},
    todos: {},
    locationSync: {},
    submissions: {},
    counters: { movement: 0 },
  }

  // M2 期初结存 5 件（与“M2 持有五件备件”一致）：直接以期初流水把账户结到 5
  postMovement(state, {
    idempotencyKey: 'opening:BJ-SEAL-01@M2',
    type: 'opening',
    spareCode: FOCAL_SPARE,
    equipmentCode: M2_CODE,
    locationCode: 'KW-A-02',
    quantity: 5,
    delta: 5,
    refType: 'opening',
    refNo: '期初结存',
    occurredAt: seededAt,
    postedAt: seededAt,
    note: '盘点结存：M2 设备卡现场余量 5 件',
  })
  state.accounts[accountKey(FOCAL_SPARE, M2_CODE)].updatedAt = seededAt
  state.locationSync[accountKey(FOCAL_SPARE, M2_CODE)] = {
    accountKey: accountKey(FOCAL_SPARE, M2_CODE),
    status: 'synced',
    syncedQuantity: 5,
    syncedAt: '2026-12-08T08:35:00+08:00',
    message: '库位系统与设备卡余量一致',
  }

  // M3 当前 0 件，库位同步为 0
  seedAccount(state, FOCAL_SPARE, M3_CODE, 'KW-B-03', 0, seededAt)
  state.locationSync[accountKey(FOCAL_SPARE, M3_CODE)] = {
    accountKey: accountKey(FOCAL_SPARE, M3_CODE),
    status: 'synced',
    syncedQuantity: 0,
    syncedAt: '2026-12-08T08:35:00+08:00',
    message: 'M3 库位尚无该备件',
  }

  // M1 历史账户：期初 2 件，已凭旧凭据领走 2 件，结存 0
  postMovement(state, {
    idempotencyKey: 'opening:BJ-SEAL-01@M1',
    type: 'opening',
    spareCode: FOCAL_SPARE,
    equipmentCode: 'M1',
    locationCode: 'KW-C-01',
    quantity: 2,
    delta: 2,
    refType: 'opening',
    refNo: '期初结存',
    occurredAt: '2026-11-15T08:00:00+08:00',
    postedAt: '2026-11-15T08:00:00+08:00',
  })
  const oldVoucherNo = 'LY-20261118-006'
  state.vouchers[oldVoucherNo] = {
    voucherNo: oldVoucherNo,
    equipmentCode: 'M1',
    equipmentName: state.cards.M1.name,
    spareCode: FOCAL_SPARE,
    spareName: state.spares[FOCAL_SPARE].name,
    quantity: 2,
    unit: '件',
    status: 'issued',
    createdAt: '2026-11-18T09:20:00+08:00',
    issuedAt: '2026-11-18T09:20:00+08:00',
    postedAt: '2026-11-18T09:21:00+08:00',
    source: 'card',
    operator: '库管 周敏',
    note: '旧设备页领用，凭据沿用旧设备号 M1；该备件更早挂在 M0，历史设备:M0 仍可辨认。',
    historyEquipment: parseHistoryEquipment('旧设备页领用，凭据沿用旧设备号 M1；该备件更早挂在 M0，历史设备:M0 仍可辨认。'),
  }
  postMovement(state, {
    idempotencyKey: `issue:${oldVoucherNo}`,
    type: 'issue',
    spareCode: FOCAL_SPARE,
    equipmentCode: 'M1',
    locationCode: 'KW-C-01',
    quantity: 2,
    delta: -2,
    refType: 'voucher',
    refNo: oldVoucherNo,
    occurredAt: '2026-11-18T09:20:00+08:00',
    postedAt: '2026-11-18T09:21:00+08:00',
    note: '历史凭据领用',
  })
  state.locationSync[accountKey(FOCAL_SPARE, 'M1')] = {
    accountKey: accountKey(FOCAL_SPARE, 'M1'),
    status: 'synced',
    syncedQuantity: 0,
    syncedAt: '2026-11-18T09:21:00+08:00',
  }

  // M3 的领料待办：新设备装机备料 5 件，仓管已准备发料
  const todoNo = 'PD-20261208-M3-01'
  state.todos[todoNo] = {
    todoNo,
    equipmentCode: M3_CODE,
    spareCode: FOCAL_SPARE,
    requestedQuantity: 5,
    deliveredQuantity: 0,
    issuedQuantity: 0,
    status: 'waiting',
    createdAt: '2026-12-08T08:40:00+08:00',
    updatedAt: seededAt,
    note: 'M3 新设备装机需机械密封件 5 件；库管已准备按 M2→M3 改挂交割发料。',
  }

  // clock 仅用于满足接口一致性；播种时间全部使用固定业务时刻
  void clock
  return state
}

function seedAccount(
  state: LedgerState,
  spareCode: string,
  equipmentCode: string,
  locationCode: string,
  quantity: number,
  at: string,
): StockAccount {
  const key = accountKey(spareCode, equipmentCode)
  const account: StockAccount = { key, spareCode, equipmentCode, locationCode, quantity, updatedAt: at }
  state.accounts[key] = account
  return account
}

// ── 流水入账（幂等） ───────────────────────────────────────────────────

export interface PostMovementInput {
  idempotencyKey: string
  type: MovementType
  spareCode: string
  equipmentCode: string
  locationCode?: string
  quantity: number
  delta: number
  refType: StockMovement['refType']
  refNo: string
  occurredAt: string
  postedAt?: string
  note?: string
}

/**
 * 追加一条库存流水并更新账户结存。
 * 同一 idempotencyKey 已存在时直接返回原流水，绝不重复扣账。
 */
export function postMovement(state: LedgerState, input: PostMovementInput): StockMovement {
  const existing = state.movements.find((m) => m.idempotencyKey === input.idempotencyKey)
  if (existing) return existing

  const card = state.cards[input.equipmentCode]
  const locationCode = input.locationCode ?? getAccount(state, input.spareCode, input.equipmentCode)?.locationCode ?? card?.locationCode ?? ''
  state.counters.movement += 1
  const movement: StockMovement = {
    id: `MV-${String(state.counters.movement).padStart(5, '0')}`,
    idempotencyKey: input.idempotencyKey,
    type: input.type,
    spareCode: input.spareCode,
    equipmentCode: input.equipmentCode,
    locationCode,
    quantity: input.quantity,
    delta: input.delta,
    refType: input.refType,
    refNo: input.refNo,
    occurredAt: input.occurredAt,
    postedAt: input.postedAt ?? nowIso(),
    note: input.note,
  }
  state.movements.push(movement)

  const key = accountKey(input.spareCode, input.equipmentCode)
  const account = state.accounts[key] ?? seedAccount(state, input.spareCode, input.equipmentCode, locationCode, 0, movement.postedAt)
  account.locationCode = locationCode || account.locationCode
  account.quantity += input.delta
  account.updatedAt = movement.postedAt

  state.locationSync[key] = {
    accountKey: key,
    status: 'synced',
    syncedQuantity: account.quantity,
    syncedAt: movement.postedAt,
    message: `流水 ${movement.id} 入账后库位余量同步为 ${account.quantity}`,
  }
  return movement
}

// ── 查询 / 视图模型 ─────────────────────────────────────────────────────

export function findVoucher(state: LedgerState, voucherNo: string): RequisitionVoucher | undefined {
  const no = voucherNo.trim()
  return state.vouchers[no] ?? Object.values(state.vouchers).find((v) => v.voucherNo === no)
}

export function getVoucher(state: LedgerState, voucherNo: string): RequisitionVoucher {
  const voucher = findVoucher(state, voucherNo)
  if (!voucher) {
    throw new LedgerError('VOUCHER_NOT_FOUND', `查不到凭据编号「${voucherNo.trim()}」，请核对编号或先登记领用凭据`, {
      voucherNo: voucherNo.trim(),
    })
  }
  return voucher
}

export interface OwnershipCheck {
  equipmentCode: string
  spareCode: string
  /** 旧页面快照上显示的余量（可能已过期） */
  snapshotQuantity?: number
  /** 台账当前真实余量 */
  currentQuantity: number
  /** 旧页归属是否仍然有效（未被全数转出 / 余量充足） */
  canIssue: boolean
  /** 给库管的核对说明 */
  message: string
  /** 进行中 / 已完成的改挂单 */
  activeTransfer?: ReassignmentOrder
}

/**
 * 尚未签发的旧设备页在提交前必须核对归属：
 * 以台账当前余量为准，不能把已经全数转出的余量再次发走。
 */
export function checkPageOwnership(
  state: LedgerState,
  equipmentCode: string,
  spareCode: string,
  snapshotQuantity?: number,
): OwnershipCheck {
  getCard(state, equipmentCode)
  getSpare(state, spareCode)
  const currentQuantity = availableQuantity(state, spareCode, equipmentCode)
  const activeTransfer = Object.values(state.transfers).find(
    (t) =>
      t.spareCode === spareCode &&
      t.fromEquipmentCode === equipmentCode &&
      (t.status === 'settling'),
  )
  const transferred = Object.values(state.transfers)
    .filter((t) => t.spareCode === spareCode && t.fromEquipmentCode === equipmentCode)
    .reduce((sum, t) => sum + t.deliveredQuantity, 0)

  let message: string
  if (currentQuantity <= 0) {
    const parts: string[] = []
    const issued = state.vouchers
      ? Object.values(state.vouchers)
          .filter((v) => v.equipmentCode === equipmentCode && v.spareCode === spareCode && v.status === 'issued')
          .reduce((s, v) => s + v.quantity, 0)
      : 0
    if (transferred > 0) parts.push(`已按实际交割改挂转出 ${transferred} 件`)
    if (issued > 0) parts.push(`已凭领用凭据发出 ${issued} 件`)
    message = `设备 ${equipmentCode} 的${state.spares[spareCode].name}当前现场余量为 0${parts.length ? `（${parts.join('、')}）` : ''}，旧页归属已失效，不能再次发料`
  } else if (snapshotQuantity !== undefined && snapshotQuantity > currentQuantity) {
    message = `旧页面显示余量 ${snapshotQuantity} 件，台账当前仅剩 ${currentQuantity} 件（期间已有领用/改挂交割），请刷新设备卡后按当前余量发料`
  } else {
    message = `归属核对通过：设备 ${equipmentCode} 当前现场余量 ${currentQuantity} 件，可以签发领用`
  }
  return {
    equipmentCode,
    spareCode,
    snapshotQuantity,
    currentQuantity,
    canIssue: currentQuantity > 0,
    message,
    activeTransfer,
  }
}

export interface CardDetail {
  card: EquipmentCard
  lines: Array<{
    spare: SpareDefinition
    account?: StockAccount
    quantity: number
    sync?: LocationSyncState
    consistent: boolean
    recentMovements: StockMovement[]
    vouchers: RequisitionVoucher[]
  }>
  outgoingTransfers: ReassignmentOrder[]
  incomingTransfers: ReassignmentOrder[]
  todos: PickupTodo[]
}

/** 重新进入设备卡：现场余量与库位同步结果必须来自同一账户，保持一致。 */
export function getCardDetail(state: LedgerState, equipmentCode: string): CardDetail {
  const card = getCard(state, equipmentCode)
  const lines = Object.values(state.spares).map((spare) => {
    const account = getAccount(state, spare.code, equipmentCode)
    const quantity = account?.quantity ?? 0
    const sync = state.locationSync[accountKey(spare.code, equipmentCode)]
    const consistent = sync ? sync.syncedQuantity === quantity : quantity === 0
    return {
      spare,
      account,
      quantity,
      sync,
      consistent,
      recentMovements: state.movements
        .filter((m) => m.spareCode === spare.code && m.equipmentCode === equipmentCode)
        .sort((a, b) => b.postedAt.localeCompare(a.postedAt) || b.id.localeCompare(a.id))
        .slice(0, 8),
      vouchers: Object.values(state.vouchers)
        .filter((v) => v.spareCode === spare.code && v.equipmentCode === equipmentCode)
        .sort((a, b) => (b.issuedAt ?? b.createdAt).localeCompare(a.issuedAt ?? a.createdAt)),
    }
  })
  return {
    card,
    lines,
    outgoingTransfers: Object.values(state.transfers)
      .filter((t) => t.fromEquipmentCode === equipmentCode)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    incomingTransfers: Object.values(state.transfers)
      .filter((t) => t.toEquipmentCode === equipmentCode)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    todos: Object.values(state.todos).filter((t) => t.equipmentCode === equipmentCode),
  }
}

// ── 领用凭据：建单 / 签发 / 幂等提交 ───────────────────────────────────

export interface CreateVoucherInput {
  voucherNo?: string
  equipmentCode: string
  spareCode: string
  quantity: number
  note?: string
  operator?: string
  source?: VoucherSource
  /** 领用时刻（默认当前；旧手机回传时传入手机原时刻并被保留） */
  issuedAt?: string
  /** 客户端幂等键 */
  submissionKey?: string
  /** 跳过当前余量校验（仅用于已在旧手机签发的事实回传，走 syncPhoneVoucher） */
  skipBalanceCheck?: boolean
  clock?: () => string
}

function generateVoucherNo(state: LedgerState, now: Date): string {
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  const prefix = `LY-${ymd}-`
  let maxSeq = 0
  for (const no of Object.keys(state.vouchers)) {
    if (no.startsWith(prefix)) {
      const seq = Number(no.slice(prefix.length))
      if (Number.isInteger(seq)) maxSeq = Math.max(maxSeq, seq)
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`
}

export function peekNextVoucherNo(state: LedgerState, clock: () => string = () => new Date().toISOString()): string {
  return generateVoucherNo(state, new Date(clock()))
}

/** 登记一张待签发（草稿）领用凭据；建单时即快照旧设备号。 */
export function createVoucher(state: LedgerState, input: CreateVoucherInput): RequisitionVoucher {
  const card = getCard(state, input.equipmentCode)
  const spare = getSpare(state, input.spareCode)
  assertPositiveQuantity(input.quantity)
  const clock = input.clock ?? (() => new Date().toISOString())
  const now = clock()

  const voucherNo = input.voucherNo?.trim() || generateVoucherNo(state, new Date(now))
  if (state.vouchers[voucherNo]) {
    throw new LedgerError('INVALID_STATE', `凭据编号 ${voucherNo} 已存在，请直接凭该编号查询或继续签发`, { voucherNo })
  }

  if (!input.skipBalanceCheck) {
    const check = checkPageOwnership(state, input.equipmentCode, input.spareCode)
    if (!check.canIssue || check.currentQuantity < input.quantity) {
      const message =
        check.currentQuantity <= 0
          ? check.message
          : `设备 ${card.code} 的${spare.name}当前现场余量为 ${check.currentQuantity} ${spare.unit}，本次申领 ${input.quantity} ${spare.unit} 超出可发余量；旧设备页可能已过期，请刷新设备卡核对归属后再发`
      throw new LedgerError('INSUFFICIENT_BALANCE', message, {
        equipmentCode: input.equipmentCode,
        spareCode: input.spareCode,
        requested: input.quantity,
        available: check.currentQuantity,
      })
    }
  }

  const note = input.note?.trim() || undefined
  const voucher: RequisitionVoucher = {
    voucherNo,
    submissionKey: input.submissionKey?.trim() || undefined,
    equipmentCode: card.code,
    equipmentName: card.name,
    spareCode: spare.code,
    spareName: spare.name,
    quantity: input.quantity,
    unit: spare.unit,
    status: 'draft',
    createdAt: now,
    source: input.source ?? 'card',
    operator: input.operator?.trim() || undefined,
    note,
    historyEquipment: parseHistoryEquipment(note),
  }
  state.vouchers[voucherNo] = voucher
  if (voucher.submissionKey) {
    state.submissions[voucher.submissionKey] = { key: voucher.submissionKey, voucherNo, at: now }
  }
  return voucher
}

/** 开始签发：draft → issuing（签发中断后凭据停在 issuing，仍可凭原编号查到）。 */
export function beginIssuance(state: LedgerState, voucherNo: string): RequisitionVoucher {
  const voucher = getVoucher(state, voucherNo)
  if (voucher.status === 'issued') return voucher
  if (voucher.status === 'void') {
    throw new LedgerError('INVALID_STATE', `凭据 ${voucher.voucherNo} 已作废，不能签发`)
  }
  if (voucher.status === 'draft') {
    voucher.status = 'issuing'
  }
  return voucher
}

/**
 * 完成签发：写入唯一一条领用流水并把凭据置为 issued。
 * 对已签发凭据重复调用是幂等的：不重复扣账。
 */
export function completeIssuance(
  state: LedgerState,
  voucherNo: string,
  opts: { clock?: () => string; submissionKey?: string } = {},
): VoucherCommandResult {
  const voucher = getVoucher(state, voucherNo)
  const clock = opts.clock ?? (() => new Date().toISOString())

  if (voucher.status === 'issued') {
    return { voucher, deduplicated: true, movementPosted: false }
  }
  if (voucher.status === 'void') {
    throw new LedgerError('INVALID_STATE', `凭据 ${voucher.voucherNo} 已作废，不能签发`)
  }

  voucher.status = 'issuing'
  if (opts.submissionKey && !voucher.submissionKey) {
    voucher.submissionKey = opts.submissionKey
    state.submissions[opts.submissionKey] = { key: opts.submissionKey, voucherNo: voucher.voucherNo, at: clock() }
  }

  const issuedAt = voucher.issuedAt ?? clock()
  voucher.issuedAt = issuedAt
  const movement = postMovement(state, {
    idempotencyKey: `issue:${voucher.voucherNo}`,
    type: 'issue',
    spareCode: voucher.spareCode,
    equipmentCode: voucher.equipmentCode,
    locationCode: state.cards[voucher.equipmentCode]?.locationCode,
    quantity: voucher.quantity,
    delta: -voucher.quantity,
    refType: 'voucher',
    refNo: voucher.voucherNo,
    occurredAt: issuedAt,
    postedAt: clock(),
    note: `领用凭据 ${voucher.voucherNo} 签发，设备快照 ${voucher.equipmentCode}`,
  })
  voucher.status = 'issued'
  voucher.postedAt = movement.postedAt

  // 同步更新该设备对应领料待办的已发数量
  for (const todo of Object.values(state.todos)) {
    if (todo.equipmentCode === voucher.equipmentCode && todo.spareCode === voucher.spareCode) {
      todo.issuedQuantity += voucher.quantity
      todo.updatedAt = movement.postedAt
      if (todo.issuedQuantity >= todo.requestedQuantity) todo.status = 'done'
      else if (todo.deliveredQuantity > 0) todo.status = 'partial'
      else todo.status = 'ready'
    }
  }

  return { voucher, deduplicated: false, movementPosted: true }
}

/** 一次性完成“登记 + 签发”（领料页正常发料）。 */
export function issueVoucher(
  state: LedgerState,
  input: CreateVoucherInput,
  opts: { clock?: () => string } = {},
): VoucherCommandResult {
  // 若编号已存在（例如刷新后重新提交同一凭据），走幂等完成路径
  if (input.voucherNo?.trim() && state.vouchers[input.voucherNo.trim()]) {
    return completeIssuance(state, input.voucherNo.trim(), { clock: opts.clock, submissionKey: input.submissionKey })
  }
  const voucher = createVoucher(state, input)
  return completeIssuance(state, voucher.voucherNo, { clock: opts.clock, submissionKey: input.submissionKey })
}

/**
 * 重复提交入口：同一 submissionKey 或同一凭据编号只扣一次。
 * 典型场景：网络重试 / 库管连点 / 刷新后再次提交同一张凭据。
 */
export function submitVoucher(
  state: LedgerState,
  input: CreateVoucherInput & { submissionKey?: string },
  opts: { clock?: () => string } = {},
): VoucherCommandResult {
  const clock = opts.clock ?? (() => new Date().toISOString())
  const key = input.submissionKey?.trim()
  if (key && state.submissions[key]) {
    const record = state.submissions[key]
    const voucher = getVoucher(state, record.voucherNo)
    if (voucher.status === 'issued') {
      return { voucher, deduplicated: true, movementPosted: false }
    }
    return completeIssuance(state, voucher.voucherNo, { clock })
  }
  return issueVoucher(state, input, { clock })
}

export interface PhoneVoucherInput {
  voucherNo: string
  equipmentCode: string
  spareCode: string
  quantity: number
  /** 旧手机上的原领用时刻（必须保留，不得被回传时间覆盖） */
  issuedAt?: string
  note?: string
  operator?: string
  submissionKey?: string
  /** 旧手机设备标识 */
  phoneDeviceId?: string
  clock?: () => string
}

/**
 * 旧手机返回后回传一张“当时已在旧设备页签发”的迟到凭据。
 *
 * 这是一张已签发事实：凭据快照旧设备号与原领用时刻；入账时按当前台账对账——
 * - 若改挂单仍在交割中（库存尚未转出），直接扣减旧设备余量，随后结算按实有量交割；
 * - 若改挂单已按申请量结清，则把迟到领用重分类：冲减改挂交割量、调减新设备到料，
 *   保证“M2 实际发出多少、M3 余下能发多少”始终对得上。
 * 全程按凭据编号 / 幂等键去重。
 */
export function syncPhoneVoucher(state: LedgerState, input: PhoneVoucherInput): VoucherCommandResult {
  const clock = input.clock ?? (() => new Date().toISOString())
  const now = clock()
  const voucherNo = input.voucherNo.trim()

  // 幂等：同一凭据已回传过
  const existing = findVoucher(state, voucherNo)
  if (existing) {
    const result = completeIssuance(state, voucherNo, { clock })
    return { ...result, reconciled: result.voucher.linkedTransferNo ? true : undefined }
  }
  const key = input.submissionKey?.trim()
  if (key && state.submissions[key]) {
    const record = state.submissions[key]
    const voucher = getVoucher(state, record.voucherNo)
    const result = completeIssuance(state, voucher.voucherNo, { clock })
    return { ...result, deduplicated: true }
  }

  const card = getCard(state, input.equipmentCode)
  const spare = getSpare(state, input.spareCode)
  assertPositiveQuantity(input.quantity)
  const issuedAt = normalizeSceneTime(input.issuedAt, now)
  const note = input.note?.trim() || undefined

  const voucher: RequisitionVoucher = {
    voucherNo,
    submissionKey: key,
    equipmentCode: card.code,
    equipmentName: card.name,
    spareCode: spare.code,
    spareName: spare.name,
    quantity: input.quantity,
    unit: spare.unit,
    status: 'issued', // 旧手机上已经签发，回传即入账
    createdAt: now,
    issuedAt, // 保留原领用时刻
    postedAt: now,
    source: 'phone-stale',
    operator: input.operator?.trim() || `${card.owner}（旧手机 ${input.phoneDeviceId ?? '未知设备'}）`,
    note,
    historyEquipment: parseHistoryEquipment(note),
  }
  state.vouchers[voucherNo] = voucher
  if (key) state.submissions[key] = { key, voucherNo, at: now }

  // 找到同设备同备件、覆盖本次领用窗口的改挂单
  const transfer = Object.values(state.transfers)
    .filter(
      (t) =>
        t.spareCode === input.spareCode &&
        t.fromEquipmentCode === input.equipmentCode &&
        (t.status === 'settling' || t.status === 'settled' || t.status === 'adjusted'),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]

  let reconciled = false
  const currentAtSource = availableQuantity(state, input.spareCode, input.equipmentCode)

  if (transfer && transfer.status !== 'settling' && currentAtSource < input.quantity) {
    // 改挂已按申请量结清、旧设备余量不足以再记一笔领用 → 重分类对账
    reconciled = reclassifyLateIssueAgainstTransfer(state, transfer, voucher, clock)
  } else {
    // 常规路径：改挂尚在交割中（或余量充足），领用直接入账
    postMovement(state, {
      idempotencyKey: `issue:${voucherNo}`,
      type: 'issue',
      spareCode: voucher.spareCode,
      equipmentCode: voucher.equipmentCode,
      locationCode: card.locationCode,
      quantity: voucher.quantity,
      delta: -voucher.quantity,
      refType: 'voucher',
      refNo: voucher.voucherNo,
      occurredAt: issuedAt,
      postedAt: now,
      note: `旧手机迟到凭据回传，保留原领用时刻 ${formatBeijing(issuedAt)}`,
    })
  }

  voucher.postedAt = now
  if (transfer) {
    voucher.linkedTransferNo = transfer.transferNo
    if (!transfer.linkedVoucherNos.includes(voucherNo)) transfer.linkedVoucherNos.push(voucherNo)
  }

  // 更新 M3 待办已发数（若凭据恰好记在 M3）
  for (const todo of Object.values(state.todos)) {
    if (todo.equipmentCode === voucher.equipmentCode && todo.spareCode === voucher.spareCode) {
      todo.issuedQuantity += voucher.quantity
      todo.updatedAt = now
      if (todo.issuedQuantity >= todo.requestedQuantity) todo.status = 'done'
      else if (todo.deliveredQuantity > 0) todo.status = 'partial'
    }
  }

  return { voucher, deduplicated: false, movementPosted: true, reconciled }
}

/**
 * 已结清改挂单遇到迟到领用的重分类：
 * 旧设备侧加一笔 reclass(+) 冲回部分转出，再记 issue(-)；
 * 新设备侧加一笔 transfer-adjust(-) 调减实际到料。
 * 净效果：旧设备 5 = 领用 2 + 实际转出 3；新设备到料 5 → 3。
 */
function reclassifyLateIssueAgainstTransfer(
  state: LedgerState,
  transfer: ReassignmentOrder,
  voucher: RequisitionVoucher,
  clock: () => string,
): boolean {
  const now = clock()
  const alreadyAdjusted = transfer.adjustments
    .filter((a) => a.voucherNo === voucher.voucherNo)
    .reduce((s, a) => s + a.quantity, 0)
  const reclassQty = Math.min(voucher.quantity - alreadyAdjusted, transfer.deliveredQuantity)
  if (reclassQty <= 0) return false

  // 1) 旧设备侧：冲回对应改挂转出（+），随后领用流水（-）由调用方之外补记？
  //    这里按顺序写三条幂等流水。
  postMovement(state, {
    idempotencyKey: `reclass:${transfer.transferNo}:${voucher.voucherNo}`,
    type: 'reclass',
    spareCode: transfer.spareCode,
    equipmentCode: transfer.fromEquipmentCode,
    quantity: reclassQty,
    delta: reclassQty,
    refType: 'adjust',
    refNo: transfer.transferNo,
    occurredAt: voucher.issuedAt ?? now,
    postedAt: now,
    note: `迟到凭据 ${voucher.voucherNo}（${voucher.quantity} 件）重分类：冲回改挂转出 ${reclassQty} 件`,
  })
  postMovement(state, {
    idempotencyKey: `issue:${voucher.voucherNo}`,
    type: 'issue',
    spareCode: voucher.spareCode,
    equipmentCode: voucher.equipmentCode,
    quantity: voucher.quantity,
    delta: -voucher.quantity,
    refType: 'voucher',
    refNo: voucher.voucherNo,
    occurredAt: voucher.issuedAt ?? now,
    postedAt: now,
    note: `旧手机迟到凭据 ${voucher.voucherNo} 回传记账`,
  })
  postMovement(state, {
    idempotencyKey: `transfer-adjust:${transfer.transferNo}:${voucher.voucherNo}`,
    type: 'transfer-adjust',
    spareCode: transfer.spareCode,
    equipmentCode: transfer.toEquipmentCode,
    quantity: reclassQty,
    delta: -reclassQty,
    refType: 'adjust',
    refNo: transfer.transferNo,
    occurredAt: now,
    postedAt: now,
    note: `按实际交割调减 ${transfer.toEquipmentCode} 到料 ${reclassQty} 件（两件已在 ${transfer.fromEquipmentCode} 凭旧凭据发出）`,
  })

  transfer.deliveredQuantity -= reclassQty
  transfer.status = 'adjusted'
  transfer.adjustments.push({
    at: now,
    quantity: reclassQty,
    voucherNo: voucher.voucherNo,
    reason: `旧手机凭据 ${voucher.voucherNo} 迟到 ${voucher.quantity} 件，按实际交割重分类`,
  })
  if (!transfer.linkedVoucherNos.includes(voucher.voucherNo)) transfer.linkedVoucherNos.push(voucher.voucherNo)
  transfer.reason = `申请 ${transfer.requestedQuantity} 件；迟到领用 ${voucher.voucherNo} ${voucher.quantity} 件已在 ${transfer.fromEquipmentCode} 记账，实际交割 ${transfer.deliveredQuantity} 件至 ${transfer.toEquipmentCode}`

  // 同步调减新设备待办到料量
  for (const todo of Object.values(state.todos)) {
    if (todo.equipmentCode === transfer.toEquipmentCode && todo.spareCode === transfer.spareCode) {
      todo.deliveredQuantity = Math.max(0, todo.deliveredQuantity - reclassQty)
      todo.updatedAt = now
      if (todo.deliveredQuantity <= 0) todo.status = 'waiting'
      else todo.status = todo.issuedQuantity > 0 ? 'partial' : 'ready'
    }
  }
  return true
}

// ── 改挂 / 交割 ────────────────────────────────────────────────────────

export interface CreateTransferInput {
  transferNo?: string
  spareCode: string
  fromEquipmentCode: string
  toEquipmentCode: string
  requestedQuantity: number
  note?: string
  clock?: () => string
}

/**
 * 发起改挂：建立“交割中”的改挂单。
 * 此时不立即搬库存——交割期间旧设备页的迟到领用先入账，
 * 结算时按实际剩余（实际交割量）转入新设备。
 */
export function createTransfer(state: LedgerState, input: CreateTransferInput): ReassignmentOrder {
  const from = getCard(state, input.fromEquipmentCode)
  const to = getCard(state, input.toEquipmentCode)
  if (from.code === to.code) throw new LedgerError('SAME_EQUIPMENT', '改挂的转出设备与转入设备不能相同')
  const spare = getSpare(state, input.spareCode)
  assertPositiveQuantity(input.requestedQuantity, '改挂数量')
  const clock = input.clock ?? (() => new Date().toISOString())
  const now = clock()

  const transferNo =
    input.transferNo?.trim() ||
    `ZG-${now.slice(0, 10).replace(/-/g, '')}-${String(Object.keys(state.transfers).length + 1).padStart(2, '0')}`
  if (state.transfers[transferNo]) {
    throw new LedgerError('INVALID_STATE', `改挂单号 ${transferNo} 已存在`, { transferNo })
  }

  const available = availableQuantity(state, input.spareCode, from.code)
  if (available < input.requestedQuantity) {
    throw new LedgerError(
      'INSUFFICIENT_BALANCE',
      `设备 ${from.code} 的${spare.name}当前余量 ${available} 件，不足以发起 ${input.requestedQuantity} 件改挂`,
      { available, requested: input.requestedQuantity },
    )
  }

  const order: ReassignmentOrder = {
    transferNo,
    spareCode: spare.code,
    fromEquipmentCode: from.code,
    toEquipmentCode: to.code,
    requestedQuantity: input.requestedQuantity,
    deliveredQuantity: 0,
    status: 'settling',
    createdAt: now,
    linkedVoucherNos: [],
    adjustments: [],
    note: input.note?.trim() || undefined,
  }
  state.transfers[transferNo] = order
  return order
}

/**
 * 按实际交割量结算改挂单：
 * 旧设备当前余量 = 申请量 − 交割期间已凭凭据发出的量；
 * 该余量全部实际转入新设备，并更新新设备领料待办。
 */
export function settleTransfer(state: LedgerState, transferNo: string, opts: { clock?: () => string } = {}): TransferSettleResult {
  const order = state.transfers[transferNo]
  if (!order) throw new LedgerError('TRANSFER_NOT_FOUND', `没有找到改挂单：${transferNo}`, { transferNo })
  const clock = opts.clock ?? (() => new Date().toISOString())
  const now = clock()
  if (order.status === 'settled' || order.status === 'adjusted') {
    return {
      order,
      deliveredQuantity: order.deliveredQuantity,
      lateVoucherNos: order.linkedVoucherNos,
      lateQuantity: sumVoucherQuantity(state, order.linkedVoucherNos),
    }
  }

  const fromCard = getCard(state, order.fromEquipmentCode)
  const toCard = getCard(state, order.toEquipmentCode)
  const available = availableQuantity(state, order.spareCode, order.fromEquipmentCode)
  const delivered = Math.min(order.requestedQuantity, Math.max(0, available))

  // 归集交割期间到达的旧设备领用凭据（同设备同备件、已签发）
  const lateVouchers = Object.values(state.vouchers).filter(
    (v) =>
      v.status === 'issued' &&
      v.spareCode === order.spareCode &&
      v.equipmentCode === order.fromEquipmentCode &&
      (v.source === 'phone-stale' || (v.issuedAt ?? v.createdAt) >= order.createdAt),
  )
  const lateNos = lateVouchers.map((v) => v.voucherNo)
  const lateQuantity = lateVouchers.reduce((s, v) => s + v.quantity, 0)
  for (const no of lateNos) if (!order.linkedVoucherNos.includes(no)) order.linkedVoucherNos.push(no)

  if (delivered > 0) {
    postMovement(state, {
      idempotencyKey: `transfer-out:${order.transferNo}`,
      type: 'transfer-out',
      spareCode: order.spareCode,
      equipmentCode: order.fromEquipmentCode,
      locationCode: fromCard.locationCode,
      quantity: delivered,
      delta: -delivered,
      refType: 'transfer',
      refNo: order.transferNo,
      occurredAt: now,
      postedAt: now,
      note: `改挂交割：${order.fromEquipmentCode} → ${order.toEquipmentCode} 实际转出 ${delivered} 件`,
    })
    postMovement(state, {
      idempotencyKey: `transfer-in:${order.transferNo}`,
      type: 'transfer-in',
      spareCode: order.spareCode,
      equipmentCode: order.toEquipmentCode,
      locationCode: toCard.locationCode,
      quantity: delivered,
      delta: delivered,
      refType: 'transfer',
      refNo: order.transferNo,
      occurredAt: now,
      postedAt: now,
      note: `改挂交割：${order.fromEquipmentCode} → ${order.toEquipmentCode} 实际到料 ${delivered} 件`,
    })
  }

  order.deliveredQuantity = delivered
  order.status = 'settled'
  order.settledAt = now
  order.reason =
    delivered === order.requestedQuantity
      ? `申请 ${order.requestedQuantity} 件全部实际交割至 ${order.toEquipmentCode}`
      : `申请 ${order.requestedQuantity} 件；交割期间 ${order.fromEquipmentCode} 已凭领用凭据发出 ${lateQuantity} 件（${lateNos.join('、') || '无'}），按实际交割 ${delivered} 件转入 ${order.toEquipmentCode}`

  // 更新新设备领料待办
  for (const todo of Object.values(state.todos)) {
    if (todo.equipmentCode === order.toEquipmentCode && todo.spareCode === order.spareCode) {
      todo.deliveredQuantity += delivered
      todo.updatedAt = now
      todo.status = todo.issuedQuantity > 0 ? 'partial' : 'ready'
      if (todo.issuedQuantity >= todo.requestedQuantity) todo.status = 'done'
      todo.note = `${order.reason}；待办随交割更新，当前可发余量以设备卡现场余量为准。`
    }
  }

  return { order, deliveredQuantity: delivered, lateVoucherNos: lateNos, lateQuantity }
}

function sumVoucherQuantity(state: LedgerState, nos: string[]): number {
  return nos.reduce((s, no) => s + (state.vouchers[no]?.quantity ?? 0), 0)
}

// ── 对账：设备台账 vs 领用清单 ──────────────────────────────────────────

export interface ReconcileLine {
  equipmentCode: string
  equipmentName: string
  spareCode: string
  spareName: string
  unit: string
  opening: number
  issued: number
  transferOut: number
  transferIn: number
  adjustDelta: number
  closing: number
  /** 由流水重算的结存 */
  movementClosing: number
  balanced: boolean
  /** 领用清单中该设备已签发凭据数量合计 */
  voucherQuantity: number
  voucherCount: number
  /** 台账发出与领用清单是否一致 */
  issueMatchesVouchers: boolean
}

export interface ReconciliationReport {
  lines: ReconcileLine[]
  voucherTotalQuantity: number
  voucherTotalCount: number
  transferSummary: Array<{
    transferNo: string
    from: string
    to: string
    requested: number
    delivered: number
    lateQuantity: number
    status: TransferStatus
  }>
  todoSummary: PickupTodo[]
  /** 全账是否对平 */
  balanced: boolean
  /** 一句话结论（含 M2 实际发出 / M3 余下可发） */
  conclusion: string
}

export function getReconciliation(state: LedgerState): ReconciliationReport {
  const keys = new Set<string>([
    ...Object.keys(state.accounts),
    ...state.movements.map((m) => accountKey(m.spareCode, m.equipmentCode)),
  ])
  const lines: ReconcileLine[] = []
  for (const key of keys) {
    const [spareCode, equipmentCode] = key.split('@')
    const movements = state.movements.filter((m) => m.spareCode === spareCode && m.equipmentCode === equipmentCode)
    const sumDelta = movements.reduce((s, m) => s + m.delta, 0)
    const opening = movements.filter((m) => m.type === 'opening').reduce((s, m) => s + m.quantity, 0)
    const issued = movements.filter((m) => m.type === 'issue').reduce((s, m) => s + m.quantity, 0)
    const transferOut = movements.filter((m) => m.type === 'transfer-out').reduce((s, m) => s + m.quantity, 0)
    const transferIn = movements.filter((m) => m.type === 'transfer-in').reduce((s, m) => s + m.quantity, 0)
    const adjustDelta = movements
      .filter((m) => m.type === 'transfer-adjust' || m.type === 'reclass')
      .reduce((s, m) => s + m.delta, 0)
    const account = state.accounts[key]
    const closing = account?.quantity ?? 0
    // 所有流水（含期初）带符号合计即应为账户结存
    const movementClosing = sumDelta
    const vouchers = Object.values(state.vouchers).filter(
      (v) => v.spareCode === spareCode && v.equipmentCode === equipmentCode && v.status === 'issued',
    )
    const voucherQuantity = vouchers.reduce((s, v) => s + v.quantity, 0)
    const spare = state.spares[spareCode]
    const card = state.cards[equipmentCode]
    lines.push({
      equipmentCode,
      equipmentName: card?.name ?? equipmentCode,
      spareCode,
      spareName: spare?.name ?? spareCode,
      unit: spare?.unit ?? '件',
      opening,
      issued,
      transferOut,
      transferIn,
      adjustDelta,
      closing,
      movementClosing,
      balanced: closing === movementClosing,
      voucherQuantity,
      voucherCount: vouchers.length,
      issueMatchesVouchers: issued === voucherQuantity,
    })
  }
  lines.sort((a, b) => a.equipmentCode.localeCompare(b.equipmentCode))

  const issuedVouchers = Object.values(state.vouchers).filter((v) => v.status === 'issued')
  const voucherTotalQuantity = issuedVouchers.reduce((s, v) => s + v.quantity, 0)

  const transferSummary = Object.values(state.transfers)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((t) => ({
      transferNo: t.transferNo,
      from: t.fromEquipmentCode,
      to: t.toEquipmentCode,
      requested: t.requestedQuantity,
      delivered: t.deliveredQuantity,
      lateQuantity: sumVoucherQuantity(state, t.linkedVoucherNos),
      status: t.status,
    }))

  const todoSummary = Object.values(state.todos).sort((a, b) => a.todoNo.localeCompare(b.todoNo))
  const balanced = lines.every((l) => l.balanced && l.issueMatchesVouchers)

  const m2Line = lines.find((l) => l.equipmentCode === M2_CODE && l.spareCode === FOCAL_SPARE)
  const m3Line = lines.find((l) => l.equipmentCode === M3_CODE && l.spareCode === FOCAL_SPARE)
  const conclusion = `M2 实际凭领用凭据发出 ${m2Line?.voucherQuantity ?? 0} ${m2Line?.unit ?? '件'}；` +
    `M2→M3 按实际交割转入 ${m3Line?.transferIn ?? 0} 件；M3 当前现场余量（余下可发）${m3Line?.closing ?? 0} ${m3Line?.unit ?? '件'}。` +
    (balanced ? ' 台账、流水与领用清单数量对平。' : ' 对账存在差异，请检查流水。')

  return {
    lines,
    voucherTotalQuantity,
    voucherTotalCount: issuedVouchers.length,
    transferSummary,
    todoSummary,
    balanced,
    conclusion,
  }
}

/** 导出领用清单 CSV（供页面下载）。 */
export function exportVouchersCsv(state: LedgerState): { filename: string; content: string } {
  const header = ['凭据编号', '状态', '旧设备号', '设备名称', '备件编号', '备件名称', '数量', '单位', '领用时刻', '入账时刻', '来源', '操作人', '历史设备', '附注']
  const rows = Object.values(state.vouchers)
    .sort((a, b) => (a.issuedAt ?? a.createdAt).localeCompare(b.issuedAt ?? b.createdAt))
    .map((v) => [
      v.voucherNo,
      v.status,
      v.equipmentCode,
      v.equipmentName,
      v.spareCode,
      v.spareName,
      String(v.quantity),
      v.unit,
      formatBeijing(v.issuedAt),
      formatBeijing(v.postedAt),
      v.source,
      v.operator ?? '',
      v.historyEquipment.join('|'),
      v.note ?? '',
    ])
  const cell = (value: string) => {
    let text = value
    if (/^[=+@-]/.test(text)) text = `'${text}`
    return `"${text.replace(/"/g, '""')}"`
  }
  const lines = [header.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))]
  return { filename: 'equipment-requisitions.csv', content: `﻿${lines.join('\n')}` }
}
