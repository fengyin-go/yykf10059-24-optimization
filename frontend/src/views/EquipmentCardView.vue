<template>
  <section class="ecs-page" data-testid="equipment-card-page">
    <header class="page-head ecs-head">
      <div>
        <h2>设备卡 · 改挂与领用凭据</h2>
        <p class="page-desc">
          备件改挂后，已签发的领用凭据仍沿用旧设备号并可查回原设备；改挂按实际交割量对账，
          设备台账与领用清单数量一致。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn" data-testid="card-refresh" type="button" :disabled="busy" @click="reload">刷新</button>
        <button class="btn ghost" data-testid="card-reset" type="button" :disabled="busy" @click="onReset">
          重置演练数据
        </button>
      </div>
    </header>

    <div v-if="banner" class="ecs-banner" :class="banner.kind" data-testid="card-message" :data-kind="banner.kind" role="status">
      {{ banner.text }}
    </div>

    <div class="stat-row ecs-stats">
      <article class="stat-card">
        <span class="stat-label">在用设备卡</span>
        <strong class="stat-value" data-testid="stat-active-cards">{{ activeCardCount }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">备件现场总量（M2/M3/M1）</span>
        <strong class="stat-value" data-testid="stat-on-site-total">{{ onSiteTotal }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">已签发领用凭据</span>
        <strong class="stat-value" data-testid="stat-voucher-count">{{ report?.voucherTotalCount ?? 0 }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">台账对账</span>
        <strong class="stat-value" :class="report?.balanced ? 'ok-text' : 'error-text'" data-testid="reconcile-badge">
          {{ report ? (report.balanced ? '对平' : '有差异') : '—' }}
        </strong>
      </article>
    </div>

    <nav class="ecs-tabs" role="tablist" aria-label="设备卡业务页签">
      <button
        v-for="item in tabs"
        :key="item.key"
        type="button"
        role="tab"
        :aria-selected="tab === item.key"
        :class="['ecs-tab', { active: tab === item.key }]"
        :data-testid="`tab-${item.key}`"
        @click="tab = item.key"
      >
        {{ item.label }}
      </button>
    </nav>

    <!-- ── 设备卡 ─────────────────────────────────────────────── -->
    <div v-if="tab === 'cards'" class="tab-panel" role="tabpanel" data-testid="panel-cards">
      <div class="cards-grid">
        <article
          v-for="detail in cards"
          :key="detail.card.code"
          class="device-card"
          :class="`status-${detail.card.cardStatus}`"
          :data-testid="`device-card-${detail.card.code}`"
          :data-status="detail.card.cardStatus"
        >
          <header class="device-card-head">
            <span class="device-code">{{ detail.card.code }}</span>
            <div class="device-title">
              <strong>{{ detail.card.name }}</strong>
              <small>{{ detail.card.model }} · {{ detail.card.area }}</small>
            </div>
            <span class="tag" :class="cardStatusClass(detail.card.cardStatus)">{{ cardStatusLabel(detail.card.cardStatus) }}</span>
          </header>

          <p class="device-location">
            库位：<b>{{ detail.card.locationCode }}</b> {{ detail.card.locationName }} · {{ detail.card.owner }}
          </p>

          <div v-for="line in detail.lines" :key="line.spare.code" class="stock-line">
            <div class="stock-line-head">
              <span class="spare-name">{{ line.spare.name }}</span>
              <span class="spare-code">{{ line.spare.code }} · {{ line.spare.spec }}</span>
            </div>
            <div class="stock-numbers">
              <div class="stock-qty">
                <span class="stock-label">现场余量</span>
                <strong :data-testid="`device-${detail.card.code}-qty`">{{ line.quantity }}</strong>
                <span class="stock-unit">{{ line.spare.unit }}</span>
              </div>
              <div class="sync-box" :class="line.consistent ? 'sync-ok' : 'sync-bad'">
                <span class="stock-label">库位同步结果</span>
                <span class="sync-text" :data-testid="`device-${detail.card.code}-sync`">
                  {{ line.sync ? syncLabel(line.sync.status) : '暂无同步记录' }}
                  <template v-if="line.sync"> · 库位余量 {{ line.sync.syncedQuantity }}</template>
                </span>
                <span class="consistency" :data-testid="`device-${detail.card.code}-consistency`">
                  {{ line.consistent ? '✓ 现场与库位一致' : '✗ 现场与库位不一致' }}
                </span>
              </div>
            </div>

            <div v-if="line.recentMovements.length" class="movement-mini">
              <div v-for="m in line.recentMovements.slice(0, 4)" :key="m.id" class="movement-row" :data-testid="`movement-${m.id}`">
                <span class="mv-type" :class="`mv-${m.type}`">{{ movementLabel(m.type) }}</span>
                <span class="mv-ref">{{ m.refNo }}</span>
                <span class="mv-delta" :class="m.delta >= 0 ? 'delta-in' : 'delta-out'">
                  {{ m.delta >= 0 ? '+' : '' }}{{ m.delta }}
                </span>
                <span class="mv-time">{{ formatBeijing(m.occurredAt) }}</span>
              </div>
            </div>

            <div class="card-actions">
              <button class="btn primary" type="button" :data-testid="`card-action-pickup-${detail.card.code}`" @click="startPickup(detail.card.code)">
                从本卡领用
              </button>
              <button
                v-if="detail.card.cardStatus === 'active'"
                class="btn"
                type="button"
                :data-testid="`card-action-transfer-${detail.card.code}`"
                @click="startTransfer(detail.card.code)"
              >
                发起改挂
              </button>
              <button class="btn ghost" type="button" @click="tab = 'ledger'">查看台账清单</button>
            </div>
          </div>
        </article>
      </div>
      <p class="hint">
        提示：改挂只移动备件归属与库位；已经签发的领用凭据上的旧设备号是签发快照，不会随改挂改变。
        重新进入设备卡时，现场余量与库位同步余量取自同一台账账户，始终保持一致。
      </p>
    </div>

    <!-- ── 领料页 ─────────────────────────────────────────────── -->
    <div v-if="tab === 'pickup'" class="tab-panel" role="tabpanel" data-testid="panel-pickup">
      <section class="panel" data-testid="lookup-panel">
        <h3>领料页 · 凭同一个编号取据</h3>
        <p class="hint">库管在手机领料页刷新后，仍凭凭据编号取回同一张凭据；已签发的一次领用必须能查回当时领用的设备。</p>
        <form class="inline-form" @submit.prevent="doLookup()">
          <input
            v-model="lookupNo"
            class="text-input"
            data-testid="voucher-lookup-input"
            placeholder="输入凭据编号，例如 LY-M2-20261208-102"
            autocomplete="off"
          />
          <button class="btn primary" data-testid="voucher-lookup-btn" type="submit" :disabled="busy">查询凭据</button>
        </form>
        <p v-if="lookupMiss" class="error-text" data-testid="voucher-miss">{{ lookupMiss }}</p>

        <article v-if="looked" class="voucher-detail" :data-testid="`voucher-result`" :data-status="looked.status">
          <header class="voucher-head">
            <strong class="voucher-no" data-testid="voucher-no">{{ looked.voucherNo }}</strong>
            <span class="tag" data-testid="voucher-status">{{ voucherStatusLabel(looked.status) }}</span>
            <span v-if="looked.submissionKey" class="tag tag-muted">幂等键 {{ looked.submissionKey }}</span>
          </header>
          <dl class="voucher-grid">
            <dt>当时领用设备（旧设备号快照）</dt>
            <dd><b data-testid="voucher-equipment">{{ looked.equipmentCode }}</b> · {{ looked.equipmentName }}</dd>
            <dt>备件</dt>
            <dd>{{ looked.spareName }}（{{ looked.spareCode }}）</dd>
            <dt>领用数量</dt>
            <dd><b data-testid="voucher-quantity">{{ looked.quantity }}</b> {{ looked.unit }}</dd>
            <dt>领用时刻（保留原值）</dt>
            <dd data-testid="voucher-issued-at">{{ formatBeijing(looked.issuedAt) }}</dd>
            <dt>来源 / 操作人</dt>
            <dd>{{ sourceLabel(looked.source) }} · {{ looked.operator || '—' }}</dd>
            <dt>关联改挂单</dt>
            <dd>{{ looked.linkedTransferNo || '—' }}</dd>
            <dt>原始附注</dt>
            <dd data-testid="voucher-note">{{ looked.note || '—' }}</dd>
            <dt>附注中的历史设备</dt>
            <dd data-testid="voucher-history">
              <span v-for="h in looked.historyEquipment" :key="h" class="history-tag">{{ h }}</span>
              <span v-if="!looked.historyEquipment.length" class="muted">无</span>
            </dd>
          </dl>
          <div class="row-actions voucher-actions">
            <button v-if="looked.status === 'draft'" class="btn primary" data-testid="btn-voucher-issue" type="button" @click="issueLooked">
              签发凭据
            </button>
            <button v-if="looked.status === 'draft'" class="btn" data-testid="btn-voucher-interrupt" type="button" @click="interruptLooked">
              模拟签发中断
            </button>
            <button v-if="looked.status === 'issuing'" class="btn primary" data-testid="btn-voucher-resume" type="button" @click="resumeLooked">
              中断后继续查原领用
            </button>
            <button v-if="looked.status === 'issued'" class="btn" data-testid="btn-voucher-duplicate" type="button" @click="duplicateLooked">
              重复提交同一凭据（验证只扣一次）
            </button>
            <button class="btn ghost" type="button" data-testid="btn-export-vouchers" @click="exportCsv">导出领用清单 CSV</button>
          </div>
        </article>
      </section>

      <div class="pickup-grid">
        <section class="panel" data-testid="new-voucher-panel">
          <h3>设备卡发起领用（当前在线页）</h3>
          <form class="form-grid" @submit.prevent="submitNewVoucher">
            <label class="field">
              <span>设备卡（取设备号快照）</span>
              <select v-model="newForm.equipmentCode" data-testid="new-voucher-equipment">
                <option v-for="c in ledger ? Object.values(ledger.cards) : []" :key="c.code" :value="c.code">
                  {{ c.code }} · {{ c.name }}
                </option>
              </select>
            </label>
            <label class="field">
              <span>备件</span>
              <select v-model="newForm.spareCode" data-testid="new-voucher-spare">
                <option v-for="sp in ledger ? Object.values(ledger.spares) : []" :key="sp.code" :value="sp.code">
                  {{ sp.name }}（{{ sp.code }}）
                </option>
              </select>
            </label>
            <label class="field">
              <span>数量</span>
              <input v-model="newForm.quantity" data-testid="new-voucher-qty" inputmode="numeric" placeholder="正整数" />
            </label>
            <label class="field span-2">
              <span>附注（可写“历史设备:M1”，历史设备仍可辨认）</span>
              <input v-model="newForm.note" data-testid="new-voucher-note" placeholder="例如：沿用旧设备号 M2；历史设备:M1" />
            </label>
            <div class="form-actions span-2">
              <button class="btn primary" data-testid="btn-new-voucher" type="submit" :disabled="busy">登记并签发</button>
              <button class="btn" data-testid="btn-new-voucher-draft" type="button" :disabled="busy" @click="submitNewVoucherDraft">
                仅登记为待签发（可中断后继续）
              </button>
            </div>
          </form>
          <p class="hint">提交时按台账当前归属与余量核对；余量不足会拒绝发料，不会出现负库存。登记为待签发后，可在上方凭编号查询并执行签发 / 模拟中断 / 继续签发。</p>
        </section>

        <section class="panel phone-panel" data-testid="old-phone-panel">
          <h3>旧手机返回 · M2 旧页迟到凭据</h3>
          <div class="phone-frame">
            <div class="phone-screen">
              <div class="phone-bar">📱 旧手机设备卡 M2 · 离线快照 09:05 · 页面余量 5</div>
              <label class="field">
                <span>凭据编号（沿用旧编号）</span>
                <input v-model="oldForm.voucherNo" data-testid="old-phone-no" />
              </label>
              <label class="field">
                <span>已领数量</span>
                <input v-model="oldForm.quantity" data-testid="old-phone-qty" inputmode="numeric" />
              </label>
              <label class="field">
                <span>原领用时刻（保留，不被回传覆盖）</span>
                <input v-model="oldForm.issuedAt" data-testid="old-phone-time" placeholder="2026-12-08 09:12" />
              </label>
              <label class="field">
                <span>旧页附注</span>
                <input v-model="oldForm.note" data-testid="old-phone-note" />
              </label>
              <div class="form-actions">
                <button class="btn primary" data-testid="btn-old-phone-sync" type="button" :disabled="busy" @click="syncOldPhone">
                  旧手机签发两件并回传
                </button>
              </div>
            </div>
          </div>

          <div class="stale-box" data-testid="stale-box">
            <h4>尚未签发的旧设备页：先核对归属</h4>
            <label class="field inline-field">
              <span>旧页快照余量</span>
              <input v-model="oldForm.snapshotQuantity" data-testid="stale-snapshot-qty" inputmode="numeric" />
            </label>
            <div class="row-actions">
              <button class="btn" data-testid="btn-stale-check" type="button" @click="staleCheck">刷新核对归属</button>
              <button class="btn btn-danger" data-testid="btn-stale-submit" type="button" :disabled="busy" @click="staleSubmit">
                在未签发旧页上提交领用
              </button>
            </div>
            <p v-if="staleCheckResult" :class="staleCheckResult.canIssue ? 'ok-text' : 'error-text'" data-testid="stale-check-result">
              {{ staleCheckResult.message }}
            </p>
            <p v-if="staleResult" :class="staleResult.kind === 'ok' ? 'ok-text' : 'error-text'" data-testid="stale-page-result">
              {{ staleResult.text }}
            </p>
          </div>
        </section>
      </div>
    </div>

    <!-- ── 改挂交割 ─────────────────────────────────────────────── -->
    <div v-if="tab === 'transfer'" class="tab-panel" role="tabpanel" data-testid="panel-transfer">
      <section class="panel">
        <h3>发起备件改挂（设备归属交割）</h3>
        <form class="form-grid" @submit.prevent="createTransferForm">
          <label class="field">
            <span>转出设备（旧设备）</span>
            <select v-model="transferForm.from" data-testid="transfer-from">
              <option v-for="c in cards" :key="c.card.code" :value="c.card.code" :disabled="c.card.cardStatus !== 'active'">
                {{ c.card.code }} · {{ c.card.name }}{{ c.card.cardStatus !== 'active' ? '（历史卡）' : '' }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>转入设备（新设备）</span>
            <select v-model="transferForm.to" data-testid="transfer-to">
              <option v-for="c in cards" :key="c.card.code" :value="c.card.code">
                {{ c.card.code }} · {{ c.card.name }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>备件</span>
            <select v-model="transferForm.spareCode" data-testid="transfer-spare">
              <option v-for="sp in ledger ? Object.values(ledger.spares) : []" :key="sp.code" :value="sp.code">
                {{ sp.name }}（{{ sp.code }}）
              </option>
            </select>
          </label>
          <label class="field">
            <span>申请改挂数量</span>
            <input v-model="transferForm.quantity" data-testid="transfer-qty" inputmode="numeric" />
          </label>
          <label class="field span-2">
            <span>交割说明</span>
            <input v-model="transferForm.note" data-testid="transfer-note" />
          </label>
          <div class="form-actions span-2">
            <button class="btn primary" data-testid="btn-transfer-create" type="submit" :disabled="busy">建立改挂单（交割中）</button>
          </div>
        </form>
        <p class="hint">
          改挂单建立后先不搬库存：交割期间旧设备页已签发的领用先入账，结算时按“申请量 − 期间领用”的实际余量交割，
          并同步更新新设备的领料待办。
        </p>
      </section>

      <section class="panel">
        <h3>改挂 / 交割单清单</h3>
        <div class="table-scroll">
          <table class="data-table" data-testid="transfer-list-table">
            <thead>
              <tr>
                <th>改挂单号</th><th>备件</th><th>转出 → 转入</th><th>申请量</th><th>实际交割</th>
                <th>迟到领用</th><th>状态</th><th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="t in transferRows" :key="t.transferNo" :data-testid="`transfer-row-${t.transferNo}`" :data-status="t.status">
                <td>{{ t.transferNo }}<br /><small class="muted">{{ formatBeijing(t.createdAt) }}</small></td>
                <td>{{ spareName(t.spareCode) }}</td>
                <td><b>{{ t.fromEquipmentCode }}</b> → <b>{{ t.toEquipmentCode }}</b></td>
                <td>{{ t.requestedQuantity }}</td>
                <td><b :data-testid="`transfer-delivered-${t.transferNo}`">{{ t.deliveredQuantity }}</b></td>
                <td>{{ t.linkedVoucherNos.length ? t.linkedVoucherNos.join('、') : '—' }}</td>
                <td><span class="tag" :class="transferStatusClass(t.status)">{{ transferStatusLabel(t.status) }}</span></td>
                <td class="row-actions">
                  <button
                    v-if="t.status === 'settling'"
                    class="link"
                    type="button"
                    :data-testid="`btn-transfer-settle-${t.transferNo}`"
                    @click="settleTransferForm(t.transferNo)"
                  >
                    按实际交割结算
                  </button>
                  <span v-else class="muted">已结算</span>
                </td>
              </tr>
              <tr v-if="!transferRows.length">
                <td colspan="8" class="empty-state">暂无改挂单</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-for="t in transferRows.filter((x) => x.reason)" :key="`reason-${t.transferNo}`" class="transfer-reason" data-testid="transfer-reason">
          {{ t.transferNo }}：{{ t.reason }}
        </p>
      </section>
    </div>

    <!-- ── 台账对账 ───────────────────────────────────────────── -->
    <div v-if="tab === 'ledger'" class="tab-panel" role="tabpanel" data-testid="panel-ledger">
      <section class="panel reconcile-panel" data-testid="reconcile-panel">
        <h3>设备台账 × 领用清单 对账</h3>
        <p class="recon-conclusion" data-testid="reconcile-conclusion">{{ report?.conclusion ?? '正在汇总…' }}</p>
        <div class="table-scroll">
          <table class="data-table" data-testid="reconcile-table">
            <thead>
              <tr>
                <th>设备</th><th>备件</th><th>期初</th><th>领用发出</th><th>改挂转出</th>
                <th>改挂转入</th><th>调整净额</th><th>台账结存</th><th>清单凭据量</th><th>对账</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="line in report?.lines ?? []"
                :key="`${line.equipmentCode}-${line.spareCode}`"
                :data-testid="`recon-row-${line.equipmentCode}-${line.spareCode}`"
                :data-balanced="line.balanced && line.issueMatchesVouchers"
              >
                <td><b>{{ line.equipmentCode }}</b> · {{ line.equipmentName }}</td>
                <td>{{ line.spareName }}（{{ line.spareCode }}）</td>
                <td>{{ line.opening }}</td>
                <td>{{ line.issued }}</td>
                <td>{{ line.transferOut }}</td>
                <td>{{ line.transferIn }}</td>
                <td>{{ line.adjustDelta }}</td>
                <td><b :data-testid="`recon-closing-${line.equipmentCode}`">{{ line.closing }}</b> {{ line.unit }}</td>
                <td>{{ line.voucherQuantity }}（{{ line.voucherCount }} 张）</td>
                <td>
                  <span :class="line.balanced && line.issueMatchesVouchers ? 'ok-text' : 'error-text'" :data-testid="`recon-flag-${line.equipmentCode}`">
                    {{ line.balanced && line.issueMatchesVouchers ? '✓ 对平' : '✗ 差异' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel" data-testid="todo-panel">
        <h3>M3 领料待办（随交割更新）</h3>
        <div class="todo-grid">
          <article
            v-for="todo in report?.todoSummary ?? []"
            :key="todo.todoNo"
            class="todo-card"
            :data-testid="`todo-card-${todo.todoNo}`"
            :data-status="todo.status"
          >
            <header>
              <strong>{{ todo.todoNo }}</strong>
              <span class="tag" :class="todoStatusClass(todo.status)">{{ todoStatusLabel(todo.status) }}</span>
            </header>
            <p class="todo-device">设备 <b>{{ todo.equipmentCode }}</b> · 备件 {{ spareName(todo.spareCode) }}</p>
            <div class="todo-numbers">
              <div><span>需求</span><strong>{{ todo.requestedQuantity }}</strong></div>
              <div><span>交割到料</span><strong :data-testid="`todo-delivered-${todo.todoNo}`">{{ todo.deliveredQuantity }}</strong></div>
              <div><span>已凭单发出</span><strong>{{ todo.issuedQuantity }}</strong></div>
              <div class="todo-remain"><span>余下能发</span><strong :data-testid="`todo-remaining-${todo.todoNo}`">{{ todo.deliveredQuantity - todo.issuedQuantity }}</strong></div>
            </div>
            <p class="hint">{{ todo.note }}</p>
          </article>
          <p v-if="!(report?.todoSummary.length)" class="empty-state">暂无领料待办</p>
        </div>
      </section>

      <section class="panel">
        <h3>领用清单（按凭据编号可查回原设备）</h3>
        <div class="table-scroll">
          <table class="data-table" data-testid="voucher-list-table">
            <thead>
              <tr>
                <th>凭据编号</th><th>状态</th><th>旧设备号</th><th>备件/数量</th><th>领用时刻</th>
                <th>来源</th><th>历史设备</th><th>附注</th><th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="v in voucherRows" :key="v.voucherNo" :data-testid="`voucher-row-${v.voucherNo}`">
                <td><b>{{ v.voucherNo }}</b></td>
                <td><span class="tag" :class="voucherStatusClass(v.status)">{{ voucherStatusLabel(v.status) }}</span></td>
                <td><b :data-testid="`voucher-list-equipment-${v.voucherNo}`">{{ v.equipmentCode }}</b></td>
                <td>{{ v.spareName }} × {{ v.quantity }}{{ v.unit }}</td>
                <td>{{ formatBeijing(v.issuedAt) }}</td>
                <td>{{ sourceLabel(v.source) }}</td>
                <td>
                  <span v-for="h in v.historyEquipment" :key="h" class="history-tag">{{ h }}</span>
                  <span v-if="!v.historyEquipment.length" class="muted">—</span>
                </td>
                <td class="note-cell">{{ v.note || '—' }}</td>
                <td class="row-actions">
                  <button class="link" type="button" :data-testid="`voucher-view-${v.voucherNo}`" @click="viewVoucherFromList(v.voucherNo)">取据查原单</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="form-actions">
          <button class="btn" type="button" data-testid="btn-export-vouchers-ledger" @click="exportCsv">导出领用清单 CSV</button>
        </div>
      </section>
    </div>

    <!-- ── 场景演练 ───────────────────────────────────────────── -->
    <div v-if="tab === 'scene'" class="tab-panel" role="tabpanel" data-testid="panel-scene">
      <section class="panel scene-panel" data-testid="scene-panel">
        <h3>剧情演练：M2 五件改挂 M3 · 旧页迟到两件</h3>
        <p class="hint">
          按真实服务逐步推进同一套台账：重置 → 建改挂 5 件 → 旧手机凭 M2 旧页领 2 件回传 →
          按实际交割结算（实转 3 件到 M3）→ 凭编号查原单 → 重复提交只扣一次 → 未签发旧页被拦截 → 中断恢复。
        </p>
        <div class="scene-steps">
          <button class="btn scene-step" data-testid="scene-step-1" type="button" :disabled="busy" @click="sceneStep1">① 重置为初始场景</button>
          <button class="btn scene-step" data-testid="scene-step-2" type="button" :disabled="busy" @click="sceneStep2">② 建立 M2→M3 改挂单（5 件）</button>
          <button class="btn scene-step" data-testid="scene-step-3" type="button" :disabled="busy" @click="sceneStep3">③ 旧手机领两件并回传（迟到凭据）</button>
          <button class="btn scene-step primary" data-testid="scene-step-4" type="button" :disabled="busy" @click="sceneStep4">④ 按实际交割量结算</button>
          <button class="btn scene-step" data-testid="scene-step-5" type="button" :disabled="busy" @click="sceneStep5">⑤ 凭同一编号查原单</button>
          <button class="btn scene-step" data-testid="scene-step-6" type="button" :disabled="busy" @click="sceneStep6">⑥ 重复提交同一凭据</button>
          <button class="btn scene-step btn-danger" data-testid="scene-step-7" type="button" :disabled="busy" @click="sceneStep7">⑦ 未签发旧页再领（应拦截）</button>
          <button class="btn scene-step" data-testid="scene-step-8" type="button" :disabled="busy" @click="sceneStep8">⑧ 签发中断后继续查原领用</button>
        </div>
        <div class="form-actions">
          <button class="btn primary" data-testid="scene-run-all" type="button" :disabled="busy" @click="sceneRunAll">一键按顺序演练①→⑧</button>
        </div>
        <div class="scene-log" data-testid="scene-log" aria-live="polite">
          <p v-if="!sceneLogs.length" class="muted">演练日志将显示在这里，每一步都会写真实台账并可在各页签核对。</p>
          <p v-for="(line, idx) in sceneLogs" :key="idx" class="scene-log-line">{{ line }}</p>
        </div>
      </section>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  beginVoucherIssuance,
  checkStalePage,
  createReassignment,
  createRequisition,
  exportRequisitionsCsv,
  getLedger,
  getReconciliationReport,
  issueRequisition,
  listCards,
  lookupVoucher,
  resetEquipmentLedger,
  resumeVoucherIssuance,
  settleReassignment,
  submitRequisition,
  submitStalePageVoucher,
  syncOldPhoneVoucher,
  type ServiceResult,
} from '@/api/equipment-card-service'
import {
  formatBeijing,
  FOCAL_SPARE,
  type CardDetail,
  type LedgerState,
  type OwnershipCheck,
  type ReconciliationReport,
  type RequisitionVoucher,
} from '@/domain/equipment-ledger'

type TabKey = 'cards' | 'pickup' | 'transfer' | 'ledger' | 'scene'
const tabs: Array<{ key: TabKey; label: string }> = [
  { key: 'cards', label: '设备卡' },
  { key: 'pickup', label: '领料页' },
  { key: 'transfer', label: '改挂交割' },
  { key: 'ledger', label: '台账对账' },
  { key: 'scene', label: '场景演练' },
]

const SCENE_TRANSFER_NO = 'ZG-20261208-M2M3'
const SCENE_VOUCHER_NO = 'LY-M2-20261208-102'
const SCENE_RESUME_NO = 'LY-SCENE-RESUME-01'

const tab = ref<TabKey>('cards')
const busy = ref(false)
const ledger = ref<LedgerState | null>(null)
const cards = ref<CardDetail[]>([])
const report = ref<ReconciliationReport | null>(null)
const banner = ref<{ kind: 'ok' | 'err'; text: string } | null>(null)

// 领料页取据
const lookupNo = ref('')
const looked = ref<RequisitionVoucher | null>(null)
const lookupMiss = ref('')

// 新建凭据表单
const newForm = ref({ equipmentCode: 'M2', spareCode: FOCAL_SPARE, quantity: '2', note: '' })

// 旧手机面板
const oldForm = ref({
  voucherNo: SCENE_VOUCHER_NO,
  quantity: '2',
  issuedAt: '2026-12-08 09:12',
  note: '旧手机 M2 设备卡旧页领用两件；沿用旧设备号 M2；历史设备:M1',
  snapshotQuantity: '5',
})
const staleCheckResult = ref<OwnershipCheck | null>(null)
const staleResult = ref<{ kind: 'ok' | 'err'; text: string } | null>(null)

// 改挂表单
const transferForm = ref({ from: 'M2', to: 'M3', spareCode: FOCAL_SPARE, quantity: '5', note: 'M2 持有的五件机械密封件改挂 M3' })

// 场景日志
const sceneLogs = ref<string[]>([])

const activeCardCount = computed(() => cards.value.filter((c) => c.card.cardStatus === 'active').length)
const onSiteTotal = computed(() => (report.value ? report.value.lines.reduce((s, l) => s + l.closing, 0) : 0))
const transferRows = computed(() =>
  ledger.value ? Object.values(ledger.value.transfers).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : [],
)
const voucherRows = computed(() =>
  ledger.value ? Object.values(ledger.value.vouchers).sort((a, b) => (b.issuedAt ?? b.createdAt).localeCompare(a.issuedAt ?? a.createdAt)) : [],
)

function showBanner(kind: 'ok' | 'err', text: string) {
  banner.value = { kind, text }
}

async function reload() {
  const [doc, cardList, recon] = await Promise.all([getLedger(), listCards(), getReconciliationReport()])
  ledger.value = doc
  cards.value = cardList
  report.value = recon
  if (looked.value) {
    looked.value = await lookupVoucher(looked.value.voucherNo)
  }
}

function spareName(code: string): string {
  return ledger.value?.spares[code]?.name ?? code
}

function cardStatusLabel(status: string): string {
  return status === 'active' ? '在用' : status === 'reassigned' ? '历史卡·已改挂' : '已停用'
}
function cardStatusClass(status: string): string {
  return status === 'active' ? 'tag-ok' : status === 'reassigned' ? 'tag-muted' : 'tag-warn'
}
function voucherStatusLabel(status: string): string {
  return ({ draft: '待签发', issuing: '签发中·中断', issued: '已签发', void: '已作废' } as Record<string, string>)[status] ?? status
}
function voucherStatusClass(status: string): string {
  if (status === 'issued') return 'tag-ok'
  if (status === 'issuing') return 'tag-warn'
  if (status === 'void') return 'tag-danger'
  return 'tag-muted'
}
function transferStatusLabel(status: string): string {
  return ({ settling: '交割中', settled: '已结算', adjusted: '已重分类结算' } as Record<string, string>)[status] ?? status
}
function transferStatusClass(status: string): string {
  return status === 'settled' ? 'tag-ok' : status === 'adjusted' ? 'tag-warn' : 'tag-info'
}
function todoStatusLabel(status: string): string {
  return ({ waiting: '待交割', ready: '可发料', partial: '部分发出', done: '已满足' } as Record<string, string>)[status] ?? status
}
function todoStatusClass(status: string): string {
  return status === 'ready' ? 'tag-ok' : status === 'done' ? 'tag-muted' : status === 'partial' ? 'tag-warn' : 'tag-info'
}
function sourceLabel(source: string): string {
  return ({ card: '设备卡在线', 'phone-stale': '旧手机回传', manual: '手工登记' } as Record<string, string>)[source] ?? source
}
function syncLabel(status: string): string {
  return ({ synced: '已同步', pending: '同步中', conflict: '同步冲突' } as Record<string, string>)[status] ?? status
}
function movementLabel(type: string): string {
  return ({
    opening: '期初',
    issue: '领用',
    'transfer-out': '改挂转出',
    'transfer-in': '改挂转入',
    'transfer-adjust': '交割调减',
    reclass: '重分类',
  } as Record<string, string>)[type] ?? type
}

async function handle<T>(pending: Promise<ServiceResult<T>>, after?: (data: T) => void): Promise<boolean> {
  busy.value = true
  try {
    const result = await pending
    if (result.ok) {
      showBanner('ok', result.message ?? '操作成功')
      await reload()
      after?.(result.data)
      return true
    }
    showBanner('err', result.message)
    return false
  } catch (error) {
    showBanner('err', error instanceof Error ? error.message : '操作失败')
    return false
  } finally {
    busy.value = false
  }
}

function startPickup(code: string) {
  newForm.value.equipmentCode = code
  tab.value = 'pickup'
  banner.value = null
}

function startTransfer(code: string) {
  transferForm.value.from = code
  if (code === 'M2') transferForm.value.to = 'M3'
  tab.value = 'transfer'
}

async function onReset() {
  busy.value = true
  try {
    await resetEquipmentLedger()
    lookupNo.value = ''
    looked.value = null
    lookupMiss.value = ''
    staleCheckResult.value = null
    staleResult.value = null
    sceneLogs.value = []
    await reload()
    showBanner('ok', '设备卡台账已重置为 M2→M3 场景初始数据')
  } finally {
    busy.value = false
  }
}

// ── 取据 ────────────────────────────────────────────────────────────────
async function doLookup(manualNo?: string) {
  const no = (manualNo ?? lookupNo.value).trim()
  if (!no) {
    showBanner('err', '请输入要查询的凭据编号')
    return
  }
  lookupNo.value = no
  const voucher = await lookupVoucher(no)
  if (voucher) {
    looked.value = voucher
    lookupMiss.value = ''
  } else {
    looked.value = null
    lookupMiss.value = `查不到凭据编号「${no}」：已签发凭据不会因刷新或改挂而换号`
  }
}

async function issueLooked() {
  if (!looked.value) return
  const v = looked.value
  await handle(
    issueRequisition({
      voucherNo: v.voucherNo,
      equipmentCode: v.equipmentCode,
      spareCode: v.spareCode,
      quantity: v.quantity,
      note: v.note,
    }),
    async () => {
      await doLookup(v.voucherNo)
    },
  )
}

async function interruptLooked() {
  if (!looked.value) return
  const no = looked.value.voucherNo
  await handle(beginVoucherIssuance(no), async () => {
    await doLookup(no)
  })
}

async function resumeLooked() {
  if (!looked.value) return
  const no = looked.value.voucherNo
  await handle(resumeVoucherIssuance(no), async () => {
    await doLookup(no)
  })
}

async function duplicateLooked() {
  if (!looked.value) return
  const v = looked.value
  await handle(
    submitRequisition({
      voucherNo: v.voucherNo,
      submissionKey: `DUP-${v.voucherNo}`,
      equipmentCode: v.equipmentCode,
      spareCode: v.spareCode,
      quantity: v.quantity,
      note: v.note,
    }),
    async () => {
      await doLookup(v.voucherNo)
    },
  )
}

function viewVoucherFromList(no: string) {
  tab.value = 'pickup'
  void doLookup(no)
}

async function exportCsv() {
  try {
    const csv = exportRequisitionsCsv()
    const blob = new Blob([csv.content], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = csv.filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
    showBanner('ok', `已导出 ${csv.filename}`)
  } catch (error) {
    showBanner('err', error instanceof Error ? error.message : '导出失败')
  }
}

// ── 新建凭据 ───────────────────────────────────────────────────────────
async function submitNewVoucher() {
  const quantity = Number(newForm.value.quantity)
  if (!Number.isInteger(quantity) || quantity <= 0) {
    showBanner('err', '领用数量必须是大于 0 的整数')
    return
  }
  const submissionKey = `WEB-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const ok = await handle(
    issueRequisition({
      equipmentCode: newForm.value.equipmentCode,
      spareCode: newForm.value.spareCode,
      quantity,
      note: newForm.value.note,
      source: 'card',
      submissionKey,
    }),
    (data) => {
      lookupNo.value = data.voucher.voucherNo
      void doLookup(data.voucher.voucherNo)
      newForm.value.quantity = '1'
      newForm.value.note = ''
    },
  )
  if (ok) tab.value = 'pickup'
}

async function submitNewVoucherDraft() {
  const quantity = Number(newForm.value.quantity)
  if (!Number.isInteger(quantity) || quantity <= 0) {
    showBanner('err', '领用数量必须是大于 0 的整数')
    return
  }
  const voucherNo = `LY-DRAFT-${Date.now()}`
  const ok = await handle(
    createRequisition({
      voucherNo,
      equipmentCode: newForm.value.equipmentCode,
      spareCode: newForm.value.spareCode,
      quantity,
      note: newForm.value.note,
      source: 'card',
    }),
    async (data) => {
      lookupNo.value = data.voucherNo
      await doLookup(data.voucherNo)
    },
  )
  if (ok) {
    showBanner('ok', `凭据 ${voucherNo} 已登记为待签发，可在上方执行签发或模拟中断后继续`)
  }
}

// ── 旧手机 ─────────────────────────────────────────────────────────────
async function syncOldPhone() {
  const quantity = Number(oldForm.value.quantity)
  if (!Number.isInteger(quantity) || quantity <= 0) {
    staleResult.value = { kind: 'err', text: '领用数量必须是大于 0 的整数' }
    return
  }
  const result = await handle(
    syncOldPhoneVoucher({
      voucherNo: oldForm.value.voucherNo,
      equipmentCode: 'M2',
      spareCode: FOCAL_SPARE,
      quantity,
      issuedAt: oldForm.value.issuedAt,
      note: oldForm.value.note,
      phoneDeviceId: 'old-phone-7',
      submissionKey: `OLD-PHONE-${oldForm.value.voucherNo}`,
    }),
    async (data) => {
      lookupNo.value = data.voucher.voucherNo
      await doLookup(data.voucher.voucherNo)
    },
  )
  if (result) {
    staleResult.value = { kind: 'ok', text: banner.value?.text ?? '旧手机凭据已回传记账' }
  } else {
    staleResult.value = { kind: 'err', text: banner.value?.text ?? '旧手机凭据回传失败' }
  }
}

async function staleCheck() {
  const snapshot = Number(oldForm.value.snapshotQuantity)
  staleCheckResult.value = await checkStalePage('M2', FOCAL_SPARE, Number.isFinite(snapshot) ? snapshot : undefined)
}

async function staleSubmit() {
  const quantity = Number(oldForm.value.quantity)
  const snapshot = Number(oldForm.value.snapshotQuantity)
  staleResult.value = null
  const result = await submitStalePageVoucher({
    voucherNo: `LY-STALE-${Date.now()}`,
    equipmentCode: 'M2',
    spareCode: FOCAL_SPARE,
    quantity: Number.isInteger(quantity) && quantity > 0 ? quantity : 2,
    snapshotQuantity: Number.isFinite(snapshot) ? snapshot : undefined,
    note: '尚未签发的 M2 旧设备页提交领用',
  })
  await reload()
  if (result.ok) {
    const text = result.message ?? '旧页归属核对通过，凭据已签发'
    staleResult.value = { kind: 'ok', text }
    showBanner('ok', text)
  } else {
    staleResult.value = { kind: 'err', text: result.message }
    showBanner('err', result.message)
  }
}

// ── 改挂 ───────────────────────────────────────────────────────────────
async function createTransferForm() {
  const quantity = Number(transferForm.value.quantity)
  if (!Number.isInteger(quantity) || quantity <= 0) {
    showBanner('err', '改挂数量必须是大于 0 的整数')
    return
  }
  await handle(
    createReassignment({
      spareCode: transferForm.value.spareCode,
      fromEquipmentCode: transferForm.value.from,
      toEquipmentCode: transferForm.value.to,
      requestedQuantity: quantity,
      note: transferForm.value.note,
    }),
  )
}

async function settleTransferForm(no: string) {
  await handle(settleReassignment(no))
}

// ── 场景演练 ────────────────────────────────────────────────────────────
function logScene(text: string) {
  const stamp = formatBeijing(new Date().toISOString()).slice(5)
  sceneLogs.value.unshift(`[${stamp}] ${text}`)
  if (sceneLogs.value.length > 60) sceneLogs.value.length = 60
}

async function sceneStep1() {
  busy.value = true
  try {
    await resetEquipmentLedger()
    lookupNo.value = ''
    looked.value = null
    lookupMiss.value = ''
    staleCheckResult.value = null
    staleResult.value = null
    sceneLogs.value = []
    await reload()
    logScene('① 重置初始场景：M2 机械密封件 5 件（KW-A-02），M3 余量 0（KW-B-03），M3 领料待办需求 5 件')
  } finally {
    busy.value = false
  }
}

async function sceneStep2() {
  busy.value = true
  try {
    const r = await createReassignment({
      transferNo: SCENE_TRANSFER_NO,
      spareCode: FOCAL_SPARE,
      fromEquipmentCode: 'M2',
      toEquipmentCode: 'M3',
      requestedQuantity: 5,
      note: 'M2 持有的五件备件转到 M3',
    })
    await reload()
    logScene(r.ok ? `② ${r.message}` : `② ${r.message}（可继续后续步骤）`)
  } finally {
    busy.value = false
  }
}

async function sceneStep3() {
  busy.value = true
  try {
    const r = await syncOldPhoneVoucher({
      voucherNo: SCENE_VOUCHER_NO,
      equipmentCode: 'M2',
      spareCode: FOCAL_SPARE,
      quantity: 2,
      issuedAt: oldForm.value.issuedAt || '2026-12-08 09:12',
      note: oldForm.value.note,
      phoneDeviceId: 'old-phone-7',
      submissionKey: `SCENE-SUB-${SCENE_VOUCHER_NO}`,
    })
    await reload()
    const m2 = report.value?.lines.find((l) => l.equipmentCode === 'M2' && l.spareCode === FOCAL_SPARE)
    logScene(r.ok ? `③ ${r.message}；M2 现场余量现为 ${m2?.closing ?? '?'} 件` : `③ 失败：${r.message}`)
  } finally {
    busy.value = false
  }
}

async function sceneStep4() {
  busy.value = true
  try {
    const r = await settleReassignment(SCENE_TRANSFER_NO)
    await reload()
    if (r.ok) {
      logScene(`④ ${r.message}`)
      logScene(`   对账结论：${report.value?.conclusion ?? ''}`)
    } else {
      logScene(`④ 结算失败：${r.message}`)
    }
  } finally {
    busy.value = false
  }
}

async function sceneStep5() {
  tab.value = 'pickup'
  lookupNo.value = SCENE_VOUCHER_NO
  await doLookup(SCENE_VOUCHER_NO)
  const v = looked.value
  logScene(
    v
      ? `⑤ 凭编号 ${v.voucherNo} 查回原单：设备 ${v.equipmentCode}（${v.equipmentName}）、${v.quantity}${v.unit}、领用时刻 ${formatBeijing(v.issuedAt)}、附注历史设备 ${v.historyEquipment.join('、') || '无'}`
      : '⑤ 未查到原凭据',
  )
}

async function sceneStep6() {
  busy.value = true
  try {
    const r = await submitRequisition({
      voucherNo: SCENE_VOUCHER_NO,
      submissionKey: 'SCENE-DUP-LATE-1',
      equipmentCode: 'M2',
      spareCode: FOCAL_SPARE,
      quantity: 2,
      note: '重复提交同一凭据',
    })
    await reload()
    const m2 = report.value?.lines.find((l) => l.equipmentCode === 'M2' && l.spareCode === FOCAL_SPARE)
    logScene(r.ok ? `⑥ ${r.message}；M2 清单领用合计仍为 ${m2?.voucherQuantity ?? '?'} 件、结存 ${m2?.closing ?? '?'} 件` : `⑥ ${r.message}`)
  } finally {
    busy.value = false
  }
}

async function sceneStep7() {
  busy.value = true
  try {
    const r = await submitStalePageVoucher({
      voucherNo: `LY-SCENE-STALE-${Date.now()}`,
      equipmentCode: 'M2',
      spareCode: FOCAL_SPARE,
      quantity: 2,
      snapshotQuantity: 5,
      note: '尚未签发的 M2 旧页再次提交',
    })
    await reload()
    logScene(r.ok ? `⑦ 意外放行：${r.message}` : `⑦ 旧页归属核对拦截成功：${r.message}`)
  } finally {
    busy.value = false
  }
}

async function sceneStep8() {
  busy.value = true
  try {
    const created = await createRequisition({
      voucherNo: SCENE_RESUME_NO,
      equipmentCode: 'M3',
      spareCode: FOCAL_SPARE,
      quantity: 1,
      note: '签发中断后继续查原领用',
    })
    if (!created.ok) {
      logScene(`⑧ 中断演练未建单：${created.message}（请先执行①-④使 M3 到料）`)
      return
    }
    await beginVoucherIssuance(SCENE_RESUME_NO)
    await reload()
    const resumed = await resumeVoucherIssuance(SCENE_RESUME_NO)
    await reload()
    await doLookup(SCENE_RESUME_NO)
    const m3 = report.value?.lines.find((l) => l.equipmentCode === 'M3' && l.spareCode === FOCAL_SPARE)
    logScene(
      resumed.ok
        ? `⑧ 凭据 ${SCENE_RESUME_NO} 中断后凭同一编号继续签发，未重复扣账；本演练领用 M3 1 件后 M3 可发 ${m3?.closing ?? '?'} 件（步骤④交割时点 M3 到料为 3 件）`
        : `⑧ ${resumed.message}`,
    )
  } finally {
    busy.value = false
  }
}

async function sceneRunAll() {
  if (busy.value) return
  await sceneStep1()
  await sceneStep2()
  await sceneStep3()
  await sceneStep4()
  await sceneStep5()
  await sceneStep6()
  await sceneStep7()
  await sceneStep8()
}

onMounted(() => {
  void reload()
})
</script>

<style scoped>
.ecs-page { min-width: 0; }
.ecs-head { margin-bottom: 14px; }
.ecs-banner {
  border-radius: 8px;
  padding: 10px 14px;
  margin: 10px 0 14px;
  font-size: 13px;
  border: 1px solid var(--border);
  background: #fff;
}
.ecs-banner.ok { background: #eef7f0; border-color: #bfe3c9; color: #166534; }
.ecs-banner.err { background: #fef2f2; border-color: #f3c2c2; color: #b42318; }
.ecs-stats { margin-bottom: 14px; }
.ecs-tabs {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  border-bottom: 2px solid var(--border);
  margin-bottom: 16px;
  padding-bottom: 0;
}
.ecs-tab {
  border: 1px solid transparent;
  border-bottom: none;
  background: transparent;
  padding: 10px 16px;
  font-size: 14px;
  border-radius: 8px 8px 0 0;
  cursor: pointer;
  white-space: nowrap;
  color: var(--muted);
  min-height: 40px;
}
.ecs-tab.active {
  background: #fff;
  border-color: var(--border);
  color: #163e32;
  font-weight: 700;
  box-shadow: 0 -2px 0 var(--brand) inset;
}
.tab-panel { display: flex; flex-direction: column; gap: 16px; }
.panel {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 16px 18px;
}
.panel h3 { margin: 0 0 6px; font-size: 17px; }
.hint { color: var(--muted); font-size: 12.5px; line-height: 1.7; margin: 8px 0 0; }
.muted { color: var(--muted); }
.ok-text { color: #166534; font-weight: 600; }
.error-text { color: #b42318; font-weight: 600; }
.btn-danger { background: #b42318 !important; border-color: #b42318 !important; color: #fff !important; }

.tag {
  display: inline-block;
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 12px;
  line-height: 1.6;
  background: #eef2f7;
  color: #475569;
  white-space: nowrap;
}
.tag-ok { background: #e3f4e8; color: #166534; }
.tag-warn { background: #fdf3e2; color: #92400e; }
.tag-danger { background: #fde8e8; color: #991b1b; }
.tag-info { background: #e7eefc; color: #1d4ed8; }
.tag-muted { background: #eef2f7; color: #64748b; }
.history-tag {
  display: inline-block;
  margin: 0 4px 2px 0;
  padding: 1px 8px;
  border-radius: 6px;
  background: #f3ead8;
  color: #7c5a12;
  font-family: 'IBM Plex Mono', monospace;
  font-size: 12px;
}

/* 设备卡 */
.cards-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; }
.device-card {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 16px;
  border-top: 4px solid #708c70;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.device-card.status-reassigned { border-top-color: #b08968; opacity: 0.92; }
.device-card.status-retired { border-top-color: #94a3b8; }
.device-card-head { display: flex; align-items: center; gap: 10px; }
.device-code {
  font: 700 20px/1 'IBM Plex Mono', monospace;
  background: #173c32;
  color: #dce9cc;
  border-radius: 8px;
  padding: 8px 10px;
  min-width: 52px;
  text-align: center;
}
.device-title { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.device-title strong { font-size: 16px; }
.device-title small { color: var(--muted); font-size: 12px; }
.device-location { margin: 0; font-size: 13px; color: #344e40; }
.stock-line { border-top: 1px dashed var(--border); padding-top: 10px; display: flex; flex-direction: column; gap: 8px; }
.stock-line-head { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; flex-wrap: wrap; }
.spare-name { font-weight: 700; font-size: 14px; }
.spare-code { color: var(--muted); font-size: 12px; }
.stock-numbers { display: grid; grid-template-columns: 1fr 1.2fr; gap: 10px; }
.stock-qty, .sync-box {
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  background: #fafcf9;
}
.stock-label { font-size: 12px; color: var(--muted); }
.stock-qty strong { font: 700 28px/1.2 'IBM Plex Mono', monospace; color: #163e32; }
.stock-unit { font-size: 12px; color: var(--muted); }
.sync-box.sync-ok { border-color: #bfe3c9; background: #f3faf5; }
.sync-box.sync-bad { border-color: #f3c2c2; background: #fef6f6; }
.sync-text { font-size: 13px; font-weight: 600; color: #344e40; }
.consistency { font-size: 12px; font-weight: 700; }
.sync-ok .consistency { color: #166534; }
.sync-bad .consistency { color: #b42318; }
.movement-mini { display: flex; flex-direction: column; gap: 3px; }
.movement-row {
  display: grid;
  grid-template-columns: 64px 1fr auto auto;
  gap: 8px;
  align-items: center;
  font-size: 12px;
  padding: 3px 0;
  border-bottom: 1px dotted #e5ebe6;
}
.mv-type { border-radius: 5px; padding: 1px 6px; text-align: center; background: #eef2f7; color: #475569; }
.mv-type.mv-issue { background: #fde8e8; color: #991b1b; }
.mv-type.mv-transfer-in { background: #e3f4e8; color: #166534; }
.mv-type.mv-transfer-out { background: #fdf3e2; color: #92400e; }
.mv-type.mv-reclass, .mv-type.mv-transfer-adjust { background: #f3ead8; color: #7c5a12; }
.mv-ref { font-family: 'IBM Plex Mono', monospace; color: #344e40; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mv-delta { font-family: 'IBM Plex Mono', monospace; font-weight: 700; }
.delta-in { color: #166534; }
.delta-out { color: #b42318; }
.mv-time { color: var(--muted); font-size: 11px; white-space: nowrap; }
.card-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; }

/* 表单 */
.inline-form { display: flex; gap: 10px; flex-wrap: wrap; margin: 10px 0; }
.text-input, .field input, .field select {
  width: 100%;
  font: inherit;
  border: 1px solid #9eafa4;
  border-radius: 8px;
  padding: 9px 10px;
  background: #fff;
  min-height: 40px;
}
.inline-form .text-input { flex: 1; min-width: 220px; }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 10px; }
.field { display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; color: var(--muted); }
.field.span-2 { grid-column: span 2; }
.form-actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 6px; }
.span-2 { grid-column: span 2; }
.pickup-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 16px; align-items: start; }

/* 凭据详情 */
.voucher-detail {
  margin-top: 12px;
  border: 1px solid #bfe3c9;
  background: #f7fbf8;
  border-radius: 12px;
  padding: 14px 16px;
}
.voucher-detail[data-status='issuing'] { border-color: #f0d9a8; background: #fffdf5; }
.voucher-detail[data-status='draft'] { border-color: var(--border); background: #fafcf9; }
.voucher-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
.voucher-no { font: 700 17px 'IBM Plex Mono', monospace; color: #163e32; }
.voucher-grid {
  display: grid;
  grid-template-columns: minmax(150px, 220px) 1fr;
  gap: 6px 14px;
  margin: 0;
  font-size: 13px;
}
.voucher-grid dt { color: var(--muted); font-size: 12px; }
.voucher-grid dd { margin: 0; color: #1f2937; word-break: break-word; }
.voucher-actions { margin-top: 12px; }

/* 旧手机 */
.phone-panel { border-top: 4px solid #1f6feb; }
.phone-frame { display: flex; justify-content: center; margin: 12px 0; }
.phone-screen {
  width: min(340px, 100%);
  border: 2px solid #173c32;
  border-radius: 22px;
  padding: 14px;
  background: #f4f7f4;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-shadow: 0 12px 30px rgb(23 60 50 / 18%);
}
.phone-bar {
  background: #173c32;
  color: #dce9cc;
  border-radius: 10px;
  padding: 8px 10px;
  font-size: 12px;
  text-align: center;
}
.stale-box { border-top: 1px dashed var(--border); padding-top: 12px; }
.stale-box h4 { margin: 0 0 8px; font-size: 14px; }
.inline-field { max-width: 220px; margin-bottom: 8px; }

/* 对账 / 待办 */
.recon-conclusion {
  background: #eef7f0;
  border: 1px solid #bfe3c9;
  color: #166534;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13.5px;
  line-height: 1.7;
  margin: 8px 0 12px;
}
.todo-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }
.todo-card { border: 1px solid var(--border); border-radius: 12px; padding: 14px; background: #fafcf9; }
.todo-card[data-status='ready'] { border-color: #bfe3c9; background: #f5fbf7; }
.todo-card header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.todo-device { font-size: 13px; margin: 8px 0; }
.todo-numbers { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 8px 0; }
.todo-numbers div { display: flex; flex-direction: column; align-items: center; gap: 2px; border-radius: 8px; padding: 8px 4px; background: #fff; border: 1px solid var(--border); }
.todo-numbers span { font-size: 11px; color: var(--muted); text-align: center; }
.todo-numbers strong { font: 700 20px 'IBM Plex Mono', monospace; }
.todo-remain { background: #e3f4e8 !important; border-color: #bfe3c9 !important; }
.todo-remain strong { color: #166534; }
.note-cell { max-width: 260px; font-size: 12px; color: #475569; }
.transfer-reason { font-size: 12.5px; color: #344e40; background: #f6f8f4; border-radius: 8px; padding: 8px 10px; margin: 8px 0 0; line-height: 1.6; }

/* 场景演练 */
.scene-steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; margin: 12px 0; }
.scene-step { text-align: left; min-height: 44px; }
.scene-log {
  margin-top: 12px;
  background: #1e293b;
  color: #d7e3da;
  border-radius: 10px;
  padding: 12px 14px;
  max-height: 360px;
  overflow-y: auto;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 12px;
  line-height: 1.7;
}
.scene-log-line { margin: 0 0 4px; white-space: pre-wrap; word-break: break-word; }
.scene-log .muted { color: #94a3b8; }

@media (max-width: 720px) {
  .form-grid { grid-template-columns: 1fr; }
  .field.span-2, .span-2 { grid-column: span 1; }
  .stock-numbers { grid-template-columns: 1fr; }
  .voucher-grid { grid-template-columns: 1fr; gap: 2px; }
  .voucher-grid dt { margin-top: 6px; }
  .movement-row { grid-template-columns: 56px 1fr auto; }
  .mv-time { display: none; }
  .todo-numbers { grid-template-columns: repeat(2, 1fr); }
  .ecs-tab { padding: 9px 12px; font-size: 13px; }
}
</style>
