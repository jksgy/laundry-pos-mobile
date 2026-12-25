# 🧺 洗衣店收银系统（本地单机版 · Laundry POS Local）

<p align="center">
  <strong>专为实体干洗店 / 洗衣门店打造的 Windows 离线桌面收银与全流程门店管理系统</strong>
</p>

<p align="center">
  <img alt="Electron" src="https://img.shields.io/badge/Electron-35.7.5-47848F?logo=electron&logoColor=white" />
  <img alt="Vue 3" src="https://img.shields.io/badge/Vue-3.5-4FC08D?logo=vue.js&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7_Strict-3178C6?logo=typescript&logoColor=white" />
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-better--sqlite3_WAL-003B57?logo=sqlite&logoColor=white" />
  <img alt="Tests" src="https://img.shields.io/badge/Tests-100_Passed-22c55e" />
  <img alt="Platform" src="https://img.shields.io/badge/Platform-Windows_x64-0078D6?logo=windows&logoColor=white" />
</p>

---

## 📸 系统总览（图文介绍）

![工作台仪表盘总览](docs/images/hero-dashboard.svg)

> **核心定位**：零网络依赖、断网断电稳如磐石、老旧收银机秒开流畅运行。全系统金额统一采用**整数分**运算（杜绝浮点精度误差），所有资金与库存变动均由 SQLite 单事务强一致保障。

---

## 🔄 门店全流程业务图解

![洗衣店全流程业务图解](docs/images/workflow-overview.jpg)

### 衣物全生命周期状态机

```mermaid
stateDiagram-v2
    [*] --> RECEIVED: 收衣开单
    RECEIVED --> WASHING: 批量扫码入洗
    WASHING --> DONE: 洗完上架(自动分配相邻格架)
    DONE --> PICKED: 扫码核对取衣(自动释放格架)
    DONE --> REWASH: 免费返洗登记
    PICKED --> REWASH: 7天内售后返洗
    REWASH --> DONE: 返洗完成上架
    RECEIVED --> EXCEPTION: 异常登记/赔付
    WASHING --> EXCEPTION: 异常登记/赔付
    DONE --> EXCEPTION: 异常登记/赔付
    RECEIVED --> VOIDED: 作废/单件退款
    WASHING --> VOIDED: 作废/单件退款
    DONE --> VOIDED: 作废/单件退款
```

---

## ✨ 核心功能模块

### 1. ⚡ 极速收衣开单与定价引擎
- **内置 86 种常见洗护品类**（12 分组、6 服务类型、6 附加服务、15 颜色、20 瑕疵、10 随衣附件），开箱即用，支持 Excel 价格表一键导入导出。
- **拼音首字母回车秒添**：输入 `cs` 回车即添加「衬衫」，`yrf` 回车添加「羽绒服」；窗帘/地毯支持输入「长 × 宽」自动计算平方米计价。
- **拍照举证与瑕疵记录**：调用本地摄像头拍摄衣物原貌并自动压缩归档，避免洗护纠纷。
- **灵活结算与混合支付**：支持 **会员余额、现金、微信记账、支付宝记账、混合支付（自由组合多渠道）、取衣时付（挂账）**；支持暂存挂单与一键恢复。
- **热敏小票与标签打印**：支持 ESC/POS 网口直连与 Windows 系统驱动静默打印；打印机断电时订单正常落库并自动进入顶栏「待补打队列」，插回后一键补打；现金收款自动弹出钱箱。

### 2. 💳 会员、储值分账与次卡系统
- **本金 / 赠送严格分账**：所有余额变动均通过唯一账本入口 `ledgerService` 写入只增不改的 `member_balance_log`，支持 **先扣本金 / 先扣赠送 / 按比例扣款（尾差归本金）** 三种策略。
- **等级折扣与自动升级**：支持按累计充值或累计消费门槛自动升级（只升不降），收衣输入 4 位手机号即可自动联想会员并带入折扣。
- **次卡 / 套餐卡**：自定义适用衣物范围与有效期，收衣时一键「智能匹配次卡」自动抵扣并记录使用流水。
- **充值撤销与老会员迁移**：未消费前支持店长撤销充值（已消费自动拦截）；提供老会员 Excel 模板下载、校验预览与期初余额流水导入。

### 3. 🏷️ 格架管理与全局扫码取衣
- **智能相邻格架分配**：衣物洗完扫码设为「已完成」时，自动推荐与同订单已有衣物**同排最相邻**的空闲格架，大字播报格架号，取走或作废自动释放。
- **全局扫码枪识别**：基于按键间隔（`< 50ms`）在任意页面自动区分扫码枪与人工输入——扫订单号直达【取衣】页，扫衣物号直达【衣物】处理。
- **严谨取衣核对**：跨订单聚合顾客全部未取衣物；含随衣附件强制弹窗逐项确认；内置超期保管费计算引擎（免费期、按天/按月、单件封顶）及店长减免授权。

### 4. 💰 原路退款、交班对账与权限审计
- **唯一退款入口（防套现、防重复退款）**：混合支付默认按「会员余额（原比例退本金/赠送）→ 微信 → 支付宝 → 现金」顺序原路退回，同步退回次卡次数与抵现积分。
- **精准交班对账**：员工登录录入期初备用金，跨日未交班自动强提醒；严格按 `payment.shift_id` 核算：
  $$\text{应有现金} = \text{备用金} + \text{现金收入} - \text{现金退款} - \text{现金支出}$$
  实点现金存在差额时强制填写原因，交班确认后自动登出。
- **细粒度 RBAC 权限 + 店长一次性授权**：店员触发改价、打折、退款、作废、调账等敏感操作时，可弹窗输入店长 PIN 获取 60 秒一次性授权令牌，全量操作留痕（支持前后 JSON 快照对比）。

### 5. 📊 首页 ECharts 仪表盘与多维 SQL 报表
- **首页实时驾驶舱**：今日营业实收、余额消费、收衣单数/件数、待取件、超期 7/30/90 天未取提醒、近 7 天营业趋势折线图与今日支付方式占比饼图。
- **7 大财务与经营报表**：营业概况、支付方式、品类与服务、员工业绩、会员分析（含余额总负债与沉睡会员）、支出统计、经营利润，支持一键导出多 Sheet Excel。
- **数据安全与换机迁移**：SQLite Online Backup 自动备份（每日首启 + 退出前 + 第二备份目录同步）、完整 ZIP 备份恢复、结构化 JSON + 照片迁移数据包导出（为升级联网版预留）。

---

## 🏗️ 系统技术架构

```mermaid
flowchart LR
    subgraph Renderer["渲染进程 (Vue 3 + Element Plus + Pinia + ECharts)"]
        UI["业务页面<br/>首页 / 收衣 / 取衣 / 衣物格架<br/>订单 / 会员 / 支出 / 报表 / 日志 / 设置"]
        API["统一 API 客户端<br/>toPlainPayload 脱壳 + 错误弹窗"]
        SCAN["全局扫码监听<br/>useScanner (<50ms)"]
    end

    subgraph Preload["Preload 安全桥接 (contextIsolation)"]
        BRIDGE["window.api (IPC Invoke)"]
    end

    subgraph Main["主进程 (Electron 35 / Node 22)"]
        REG["IPC Registry<br/>会话校验 / RBAC权限 / 一次性授权令牌"]
        SVC["领域服务层<br/>Order / Member / Ledger / Refund<br/>Rack / Item / Pickup / Shift / Report"]
        HW["硬件与文件层<br/>ESC/POS 打印 / 钱箱 / 照片 / Excel / ZIP"]
        DB[("SQLite (WAL)<br/>better-sqlite3 + Drizzle ORM<br/>31 张核心业务表")]
    end

    UI --> API --> BRIDGE --> REG --> SVC --> DB
    SVC --> HW
    SCAN --> UI
```

---

## ⚡ 10 万订单性能压测实测数据

在 Windows 11 环境下通过内置压测工具生成 **50,000 会员 + 100,000 订单** 后的实测查询响应耗时（详见 [docs/性能测试.md](docs/性能测试.md)）：

| 测试项目 | 数据规模 | 目标阈值 | 实测耗时 |
|---|---|---|---|
| 订单列表分页查询 | 100,000 订单 | < 1,000 ms | **1 ms** |
| 会员手机号模糊搜索 | 50,000 会员 | < 1,000 ms | **1 ms** |
| 月度营业概况 SQL 聚合 | 100,000 订单 & 流水 | < 1,000 ms | **41 ms** |
| 月度每日营业趋势 SQL 聚合 | 100,000 订单 & 流水 | < 1,000 ms | **39 ms** |
| 自动化单元测试覆盖 | 19 个测试文件 | 全部通过 | **102 / 102 Passed** |

---

## 📱 安卓手机端（局域网实时同步版）

系统现已内置 **局域网同步服务（端口 `18680`）** 与独立安卓客户端（`mobile/`，基于 Vue 3 + Vant 4 + Capacitor 6）：

- **零云服务器费用**：电脑端作为门店主机运行，手机连接同一 Wi-Fi 即可实时共用同一份 SQLite 数据库与电脑小票/标签打印机。
- **自动发现、扫码即连、会话独立**：内置 UDP 局域网自动发现（端口 `18681`）与二维码绑定，手机端独立 PIN 登录不挤掉电脑前台账号；全局常驻值班人物状态栏（头像/角色/当班状态/快捷切人），断网自动柔和提示与一键重连不丢单。
- **门店移动全流程（v1.5.0 正式签名版）**：
  - 实时经营看板与到期/超期未取一键拨号联系顾客
  - 手机收衣开单（会员自动折、次卡抵扣、整单优惠与店长 PIN 授权、原生相机拍照同步电脑、结算衣物清单总览、单方式/混合支付/取衣时付、跨端挂单与电脑端高亮区分）
  - 门店订单管理（详情查看留痕照片、整单/单件退款、作废订单、带快捷搜索的补加衣物、58mm 热敏小票预览/复制发微信/蓝牙热敏小票机直连打印/电脑代打）
  - 后场高效作业（摄像头批量连扫上架/开工、按排可视化格架全景视图、换架位、返洗、异常件登记、扫码/手机号核销取衣与欠款补收）
  - 会员建档与储值充值、交接班现金盘点、日常支出登记、老板经营统计报表、大字体关怀模式与定制品牌图标/启动页

### 手机端开发与打包 Android APK
```powershell
cd mobile
pnpm install
pnpm build
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```

---

## 🚀 快速开始（开发与打包）

### 环境要求
- **Node.js** `>= 22.0.0`（内置复用 `better-sqlite3@13.2.0` N-API 预编译二进制，无需安装 VS C++ 编译环境）
- **pnpm** `9.x`

### 本地运行与打包
```powershell
# 1. 安装依赖
pnpm install

# 2. 启动桌面端开发模式
pnpm dev

# 3. 代码规范、类型检查与全量单元测试
pnpm lint
pnpm typecheck
pnpm test

# 4. 打包 Windows 安装包与绿色免安装版（输出至 release/）
pnpm dist
```

---

## 📚 完整项目文档导航

| 文档 | 说明 |
|---|---|
| [docs/使用手册.md](docs/使用手册.md) | 面向店长与店员的日常操作与快捷键手册 |
| [docs/常见问题.md](docs/常见问题.md) | 打印机、扫码枪、忘记店长 PIN、断电恢复排查指南 |
| [docs/报表口径.md](docs/报表口径.md) | 营业实收、余额消费、退款、利润等统一财务口径说明 |
| [docs/权限矩阵.md](docs/权限矩阵.md) | 全系统 IPC 通道权限点与店长/店员默认矩阵 |
| [docs/性能测试.md](docs/性能测试.md) | 10 万订单 / 5 万会员压测实测数据与索引优化 |
| [docs/迁移数据包格式.md](docs/迁移数据包格式.md) | 单机版向联网多端版升级的数据包结构规范 |
| [docs/开发者说明.md](docs/开发者说明.md) | 架构目录、新增 IPC、新增数据库迁移与发版流程 |
| [docs/决策记录.md](docs/决策记录.md) | 关键技术与业务架构决策（ADR） |

---

## 📄 许可证

MIT License
