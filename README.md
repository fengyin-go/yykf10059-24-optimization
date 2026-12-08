# 巡检随手记

巡检员在厂区离线记录设备检查、隐患拍照和读数抄表，回到办公区后核对本机留存的巡检日志。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 巡检区域 | `area` | 巡检区域 | 区域编号、区域名称、所属厂区 |
| 巡检路线 | `route` | 巡检路线 | 路线名称、起始点位、终点点位 |
| 设备清册 | `equipment` | 设备 | 设备编号、设备名称、型号规格 |
| 签到记录 | `checkin` | 签到记录 | 签到时间、签到位点、巡检人员 |
| 读数抄表 | `reading` | 读数记录 | 抄表时间、仪表编号、当前读数 |
| 缺陷登记 | `defect` | 缺陷记录 | 发现时间、缺陷部位、严重等级 |
| 现场拍照 | `photo` | 照片索引 | 拍摄时间、拍摄对象、所在区域 |
| 温度记录 | `temp` | 温度记录 | 测量时间、测点位置、温度数值 |
| 振动检测 | `vibration` | 振动检测 | 检测时间、测点编号、振动值 |
| 润滑记录 | `lubrication` | 润滑记录 | 润滑时间、润滑点号、油脂型号 |
| 清洁记录 | `clean` | 清洁记录 | 清洁时间、清洁对象、清洁方式 |
| 备件核对 | `spare` | 备件核对 | 核对时间、备件编号、账面数量 |
| 工具借还 | `tool` | 工具借还 | 工具编号、借出时间、借出人员 |
| 随手笔记 | `note` | 随手笔记 | 记录时间、记录地点、简要描述 |
| 离线草稿 | `draft` | 离线草稿 | 草稿标题、创建时间、关联区域 |
| 日志复核 | `review` | 日志复核 | 记录编号、复核人员、复核意见 |
| 巡检日报 | `report` | 巡检日报 | 日报日期、巡检区域、异常项数 |
| 班次交接 | `handover` | 班次交接 | 交出人员、接班人员、未完成项 |
| 告警推送 | `alert` | 告警推送 | 告警级别、告警内容、涉及设备 |
| 巡检汇总 | `bundle` | 巡检汇总 | 汇总日期、覆盖区域、完成率 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `patrol-notes:entries` 这一项，或调用 `resetModule(模块)`。

## 工作台使用

移动入口 /desk/index.html。使用 HTTPS 或 localhost 首次在线打开。草稿存于 localStorage，确认的日志存于 IndexedDB。支持定位、离线重开及 JSON 导出，数据按设备及站点保留。

## 设备卡 · 改挂与领用凭据（M2 → M3 场景）

入口：侧边栏「设备卡领料」或设备清册页右上角「打开设备卡 · 改挂领料」，路由 `/equipment-card`，移动端自适应。

- 领域引擎：`frontend/src/domain/equipment-ledger.ts`（纯函数、无 DOM 依赖，可直接被 Node/Vitest 引用）。
- 持久化：`frontend/src/data/equipment-ledger-store.ts`，文档键 `patrol-notes:equipment-ledger:v1`，首次打开自动播种 M2/M3 场景。
- 服务层：`frontend/src/api/equipment-card-service.ts`；页面：`frontend/src/views/EquipmentCardView.vue`（页签：设备卡 / 领料页 / 改挂交割 / 台账对账 / 场景演练）。

业务不变量（与 M2 五件改挂 M3、旧页迟到领两件的剧情对应）：

1. 领用凭据一经签发即快照当时的设备号（如 `M2`）与领用时刻；改挂不覆盖，领料页凭同一凭据编号刷新/中断后都能查回原设备。
2. 同一凭据编号或同一幂等提交键重复提交只扣一次库存；签发中断停在「签发中」，可凭原编号继续完成。
3. 改挂单按实际交割量结算：交割期间旧设备页已签发的领用先入账，剩余余量才转入新设备；迟到凭据若在改挂结清后才回传，引擎会做重分类调整（旧设备侧冲回、新设备侧调减），台账始终对平。
4. 尚未签发的旧设备页提交前以台账当前余量核对归属；已全数转出（如 M2：领用 2 + 交割 3 = 5）的余量不得再次发走。
5. 凭据附注中的历史设备标记（`历史设备:M1`、`原设备号:M2`、`关联设备:M3` 等）始终解析展示。
6. 设备卡上的「现场余量」与「库位同步结果」取自同一库存账户；台账对账页给出每台设备的期初/领用/转出/转入/结存与领用清单数量核对，M3 领料待办随交割更新（需求 5、到料 3、余下可发 3）。

「场景演练」页签提供①→⑧的一键或分步推演，每步都写真实台账并在各页签可核对；「重置演练数据」可回到初始播种。关键元素均带 `data-testid`（如 `device-card-M2`、`device-M2-qty`、`voucher-lookup-input`、`voucher-result`、`btn-old-phone-sync`、`btn-transfer-create`、`btn-transfer-settle-<单号>`、`recon-closing-M2`、`todo-delivered-<待办号>`、`scene-run-all`）。

