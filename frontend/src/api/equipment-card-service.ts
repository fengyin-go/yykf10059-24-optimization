/**
 * 设备卡 / 改挂 / 领用凭据 的应用服务层：
 * 把纯领域引擎接到本地持久化文档上，页面只调用这里的方法，不直接写业务判断。
 */
import {
  beginIssuance,
  checkPageOwnership,
  completeIssuance,
  createTransfer,
  createVoucher,
  exportVouchersCsv,
  findVoucher,
  getCardDetail,
  getReconciliation,
  getVoucher,
  issueVoucher,
  normalizeSceneTime,
  settleTransfer,
  submitVoucher,
  syncPhoneVoucher,
  type CardDetail,
  type CreateTransferInput,
  type CreateVoucherInput,
  type LedgerState,
  type OwnershipCheck,
  type ReconciliationReport,
  type RequisitionVoucher,
  type TransferSettleResult,
  type VoucherCommandResult,
  type PhoneVoucherInput,
} from '@/domain/equipment-ledger'
import {
  loadLedgerDocument,
  openLedgerDocument,
  resetLedgerDocument,
  saveLedgerDocument,
} from '@/data/equipment-ledger-store'

export type ServiceResult<T> =
  | { ok: true; data: T; message?: string }
  | { ok: false; message: string; code?: string }

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** 在持久化工作副本上执行一次引擎命令并落盘。 */
function mutate<T>(fn: (state: LedgerState) => T): T {
  const state = openLedgerDocument()
  const result = fn(state)
  saveLedgerDocument(state)
  return result
}

function toError(error: unknown): { ok: false; message: string; code?: string } {
  if (error && typeof error === 'object' && 'message' in error) {
    const e = error as { message: string; code?: string }
    return { ok: false, message: e.message, code: e.code }
  }
  return { ok: false, message: '操作失败，请重试' }
}

// ── 读取 ───────────────────────────────────────────────────────────────

export async function getLedger(): Promise<LedgerState> {
  return clone(loadLedgerDocument())
}

export async function getCard(code: string): Promise<CardDetail> {
  return mutate((state) => clone(getCardDetail(state, code)))
}

export async function listCards(): Promise<CardDetail[]> {
  const state = loadLedgerDocument()
  return Object.keys(state.cards)
    .sort()
    .map((code) => clone(getCardDetail(state, code)))
}

export async function lookupVoucher(voucherNo: string): Promise<RequisitionVoucher | null> {
  const state = loadLedgerDocument()
  const voucher = findVoucher(state, voucherNo)
  return voucher ? clone(voucher) : null
}

export async function getReconciliationReport(): Promise<ReconciliationReport> {
  return clone(getReconciliation(loadLedgerDocument()))
}

export function exportRequisitionsCsv(): { filename: string; content: string } {
  return exportVouchersCsv(loadLedgerDocument())
}

/** 旧页面归属核对（尚未签发的旧设备页提交前调用）。 */
export async function checkStalePage(
  equipmentCode: string,
  spareCode: string,
  snapshotQuantity?: number,
): Promise<OwnershipCheck> {
  return mutate((state) => clone(checkPageOwnership(state, equipmentCode, spareCode, snapshotQuantity)))
}

// ── 领用凭据动作 ───────────────────────────────────────────────────────

export async function createRequisition(input: CreateVoucherInput): Promise<ServiceResult<RequisitionVoucher>> {
  try {
    const voucher = mutate((state) => createVoucher(state, input))
    return { ok: true, data: clone(voucher), message: `凭据 ${voucher.voucherNo} 已登记（待签发），设备号快照 ${voucher.equipmentCode}` }
  } catch (error) {
    return toError(error)
  }
}

/** 领料页直接签发（登记 + 签发一步完成）；同编号重复调用只扣一次。 */
export async function issueRequisition(input: CreateVoucherInput): Promise<ServiceResult<VoucherCommandResult>> {
  try {
    const result = mutate((state) => issueVoucher(state, input))
    return {
      ok: true,
      data: clone(result),
      message: result.deduplicated
        ? `凭据 ${result.voucher.voucherNo} 已签发过，重复提交未重复扣账`
        : `凭据 ${result.voucher.voucherNo} 已签发：${result.voucher.equipmentCode} 领用 ${result.voucher.quantity} ${result.voucher.unit}`,
    }
  } catch (error) {
    return toError(error)
  }
}

/** 幂等提交（重复提交同一凭据 / 同一提交键）。 */
export async function submitRequisition(
  input: CreateVoucherInput & { submissionKey?: string },
): Promise<ServiceResult<VoucherCommandResult>> {
  try {
    const result = mutate((state) => submitVoucher(state, input))
    return {
      ok: true,
      data: clone(result),
      message: result.deduplicated
        ? `同一凭据重复提交，库存只扣一次（凭据 ${result.voucher.voucherNo}）`
        : `凭据 ${result.voucher.voucherNo} 提交成功，已按 ${result.voucher.equipmentCode} 记账`,
    }
  } catch (error) {
    return toError(error)
  }
}

/** 签发中断：先把凭据置为“签发中”并落盘。 */
export async function beginVoucherIssuance(voucherNo: string): Promise<ServiceResult<RequisitionVoucher>> {
  try {
    const voucher = mutate((state) => beginIssuance(state, voucherNo))
    return { ok: true, data: clone(voucher), message: `凭据 ${voucher.voucherNo} 处于签发中，可凭同一编号继续` }
  } catch (error) {
    return toError(error)
  }
}

/** 中断后凭原编号继续完成签发（幂等）。 */
export async function resumeVoucherIssuance(voucherNo: string): Promise<ServiceResult<VoucherCommandResult>> {
  try {
    const result = mutate((state) => completeIssuance(state, voucherNo))
    return {
      ok: true,
      data: clone(result),
      message: result.deduplicated
        ? `凭据 ${result.voucher.voucherNo} 此前已完成签发，未重复扣账`
        : `凭据 ${result.voucher.voucherNo} 签发完成，已查回原设备 ${result.voucher.equipmentCode} 的领用记录`,
    }
  } catch (error) {
    return toError(error)
  }
}

/** 旧手机返回：回传已在旧设备页签发的迟到凭据，保留原领用时刻。 */
export async function syncOldPhoneVoucher(input: PhoneVoucherInput): Promise<ServiceResult<VoucherCommandResult>> {
  try {
    const result = mutate((state) => syncPhoneVoucher(state, input))
    const time = normalizeSceneTime(input.issuedAt)
    return {
      ok: true,
      data: clone(result),
      message: result.reconciled
        ? `旧手机凭据 ${result.voucher.voucherNo} 已按旧设备 ${result.voucher.equipmentCode} 记账 ${result.voucher.quantity} 件（领用时刻保留），并已重分类改挂交割量`
        : `旧手机凭据 ${result.voucher.voucherNo} 已回传：沿用旧设备号 ${result.voucher.equipmentCode}，领用 ${result.voucher.quantity} 件，原领用时刻 ${time} 已保留`,
    }
  } catch (error) {
    return toError(error)
  }
}

/**
 * 尚未签发的旧设备页提交：先核对当前归属，再走幂等签发。
 * 已全数转出的余量会被引擎拒绝。
 */
export async function submitStalePageVoucher(
  input: CreateVoucherInput & { snapshotQuantity?: number },
): Promise<ServiceResult<VoucherCommandResult & { check: OwnershipCheck }>> {
  try {
    const result = mutate((state) => {
      const check = checkPageOwnership(state, input.equipmentCode, input.spareCode, input.snapshotQuantity)
      if (!check.canIssue || check.currentQuantity < input.quantity) {
        // 抛出带业务说明的错误，由服务层转成 ok:false
        const err = new Error(check.message) as Error & { code?: string }
        err.code = 'INSUFFICIENT_BALANCE'
        throw err
      }
      const issued = issueVoucher(state, { ...input, source: 'card' })
      return { ...issued, check }
    })
    return {
      ok: true,
      data: clone(result),
      message: `旧页归属核对通过，凭据 ${result.voucher.voucherNo} 已按 ${result.voucher.equipmentCode} 签发 ${result.voucher.quantity} 件`,
    }
  } catch (error) {
    return toError(error)
  }
}

// ── 改挂交割 ───────────────────────────────────────────────────────────

export async function createReassignment(input: CreateTransferInput): Promise<ServiceResult<{ transferNo: string }>> {
  try {
    const order = mutate((state) => createTransfer(state, input))
    return {
      ok: true,
      data: { transferNo: order.transferNo },
      message: `改挂单 ${order.transferNo} 已建立：${order.fromEquipmentCode} → ${order.toEquipmentCode}，申请 ${order.requestedQuantity} 件，交割中`,
    }
  } catch (error) {
    return toError(error)
  }
}

export async function settleReassignment(transferNo: string): Promise<ServiceResult<TransferSettleResult>> {
  try {
    const result = mutate((state) => settleTransfer(state, transferNo))
    return {
      ok: true,
      data: clone(result),
      message: `改挂单 ${transferNo} 按实际交割结算：实际交割 ${result.deliveredQuantity} 件；期间迟到领用 ${result.lateQuantity} 件（${result.lateVoucherNos.join('、') || '无'}）`,
    }
  } catch (error) {
    return toError(error)
  }
}

// ── 重置 ───────────────────────────────────────────────────────────────

export async function resetEquipmentLedger(): Promise<LedgerState> {
  return clone(resetLedgerDocument())
}
