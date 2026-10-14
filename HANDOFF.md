# 项目转交上下文

更新日期：2026-10-14（Asia/Shanghai）。

目标仓库：`/Users/desongan/3l-workspace/new-api-token-usage`。

## 背景与用户要求

用户希望补充 New API 的每日 Token 用量展示，原文件为 `/Users/desongan/Downloads/token_usage.html`。收到的原文件仅包含一段脚本；用户截图中的页面风格为深色卡片、紫色柱状图。交付版本已补全为独立 HTML 页面。

用户明确要求并已实现：

1. 修复查询“一个月”报错的问题，核对官方日期范围限制。
2. 添加手动刷新按钮。
3. 筛选偏好保存到 localStorage。
4. 排查 HTML 显示约 3.5K Token，而官方管理员仪表盘显示约 7.5 亿的差异。
5. 管理员下拉可以选择全站或具体账号，移除“当前账号”独立选项，因为管理员自己也在账号列表中。
6. 添加每个 Model ID 的 Token 数及其占总 Token 的百分比。
7. 将最新 HTML 和项目交接上下文写入本仓库。

## 仓库文件

| 文件 | 用途 |
| --- | --- |
| `token_usage.html` | 完整生产页面，内联样式和脚本，直接部署 |
| `README.md` | 使用、统计口径与测试说明 |
| `HANDOFF.md` | 本交接文档 |
| `tests/verify.cjs` | 基于 Playwright 的模拟 API 浏览器验证 |
| `package.json` | 测试命令与开发依赖；生产页面不依赖 npm |
| `.gitignore` | 忽略依赖、截图及本地临时文件 |

## 已核对的官方源码

参考仓库：[QuantumNous/new-api](https://github.com/QuantumNous/new-api)。本次核对的 main 提交为 `63cecab824bad1a421d19950004c309bb2054c09`；这不是用户线上部署版本的确认结果。

- [统计路由](https://github.com/QuantumNous/new-api/blob/63cecab824bad1a421d19950004c309bb2054c09/router/api-router.go)：`/api/data/` 为管理员接口，`/api/data/self` 为当前用户接口。
- [官方前端 API](https://github.com/QuantumNous/new-api/blob/63cecab824bad1a421d19950004c309bb2054c09/web/src/features/dashboard/api.ts)：管理员仪表盘默认取全站数据，支持 `username` 参数。
- [统计查询及数据模型](https://github.com/QuantumNous/new-api/blob/63cecab824bad1a421d19950004c309bb2054c09/model/usedata.go)：返回 `created_at`、`model_name`、`token_used`、`count`；统计记录按小时保存，管理员指定用户名时做精确匹配。
- [Token 数据写入](https://github.com/QuantumNous/new-api/blob/63cecab824bad1a421d19950004c309bb2054c09/model/log.go)：`TokenUsed = PromptTokens + CompletionTokens`。
- [显示格式](https://github.com/QuantumNous/new-api/blob/63cecab824bad1a421d19950004c309bb2054c09/web/src/lib/format.ts)：K / M 分别除以 1000 / 1,000,000，采用十进制。
- [官方日期筛选](https://github.com/QuantumNous/new-api/blob/63cecab824bad1a421d19950004c309bb2054c09/web/src/features/dashboard/constants.ts)与[滚动时间函数](https://github.com/QuantumNous/new-api/blob/63cecab824bad1a421d19950004c309bb2054c09/web/src/lib/time.ts)：1、7、14、29 是预设；滚动区间为当前时刻减去天数 × 86400 秒。
- [旧版日期限制](https://github.com/QuantumNous/new-api/blob/dd59854050f26f4f67bb3dac5274af5e17013462/controller/usedata.go)：`end - start > 2592000` 时返回 `The time range cannot exceed 1 month`，即超过 30 × 24 小时，而非按自然月计算。用户给出的时间戳跨度为 31 天；原脚本采用 `(days + 1) * 86400`，额外取一天导致越界。
- [新版限制](https://github.com/QuantumNous/new-api/blob/63cecab824bad1a421d19950004c309bb2054c09/controller/log.go)与[配置](https://github.com/QuantumNous/new-api/blob/63cecab824bad1a421d19950004c309bb2054c09/setting/operation_setting/log_setting.go)：上限已改为配置值，源码默认 365 天。页面保留 1/7/14/29 天以兼容用户出现旧报错的部署。

3.5K 与 7.5 亿的主要疑点是统计范围：原脚本固定请求 `/api/data/self`，而管理员仪表盘默认取全站。原字段和十进制单位本身正确。这一原因经源码确认具备解释能力，尚未读取用户真实 API 响应进行最终比对；另外两张截图的日期边界也不同。

## 接口依赖

| 接口 | 方法 | 用途 / 参数 |
| --- | --- | --- |
| `/api/user/auth/refresh` | POST | 同源 Cookie 刷新登录，获取 `data.access_token`、`access_expires_at` 和 `user` |
| `/api/user/self` | GET | refresh 未返回 user 时，读取当前账号信息 |
| `/api/user/` | GET | 管理员账号列表：`p` 从 1 开始、`page_size=100`、`sort_by=id`、`sort_order=asc`；返回 `data.items` 与 `data.total` |
| `/api/data/` | GET | 管理员全站统计；选具体账号时增加 `username` |
| `/api/data/self` | GET | 普通用户查看自己的统计 |

统计请求共有 `start_timestamp`、`end_timestamp`（Unix 秒）、`default_time=hour`。每日图表由前端按上海日期聚合，不能假定 `default_time=day` 会改变当前后端存储粒度。

管理员识别沿用 New API 角色规则：`role >= 10`。普通用户不会请求管理员账号列表，只展示自己的具体账号。

## 实现要点

- 单文件组织：顶部 CSS、页面结构、底部 JavaScript；无生产外部资源依赖。
- `identifyUser()` 识别登录用户；`loadAccounts()` 加载账号列表，超过 100 条逐页获取，管理员自身以账号 ID 去重加入列表。包含无 Token 用量的账号，未额外按状态过滤。
- 下拉 value 为 `all` 或 `user:<id>`。显示名使用用户名或“昵称（用户名）”；请求参数仍使用精确用户名，并通过 `URLSearchParams` 编码。
- 筛选偏好使用 `token_usage.preferences.v2`，字段为 `mode`、`month`、`days`、`period`、`scope`。兼容旧版 `scope=self`，迁移到管理员自己的具体账号；账号重命名时按 ID 恢复，并采用列表中的新用户名查询。
- 默认最近 7 天、滚动时间、管理员全站。若保存的账号已不在返回列表，回退到可用范围并在状态行提示。
- 登录凭证只放内存；所有 API 请求使用 `credentials: same-origin` 和 `cache: no-store`。并发刷新共用 Promise；统计遇到 401 后刷新凭证并最多重试一次。
- `makeRange()` 和 `startOfShanghaiDay()` 处理滚动区间 / 上海自然日；`makeMonthRange()` 处理上海时区自然月。当前月截至此刻，历史月份含完整月末。自然月最多拆成两段不超过 29 天的查询，按秒衔接、不重复，兼容旧版 30 天跨度上限。自然月日均按已过自然日数（当前月含今天）计算，左侧卡片显示月内最高单日 Token；最近时间视图沿用原有口径。
- `aggregate()` 用同一批、同一区间的数据同时汇总每日用量和模型用量；模型卡片与顶部总量使用相同分母。Model ID 来自 `model_name`，缺失时归为“未知模型（未返回 Model ID）”。
- 模型按 Token 降序；同量按 ID 排序。默认展示累计覆盖至少 80% Token 的模型，其余可展开或收起。模型和每日明细的 Token 数默认按万、亿缩写展示，悬浮显示精确整数；占比显示两位小数百分比和占比条，非零且小于 0.01% 时显示 `<0.01%`。百分比舍入可能导致显示值之和不等于 100%。
- 手动刷新同时更新账号列表和统计；筛选变更保留现有列表并重新请求统计。AbortController 和序列号避免较早请求覆盖新的选择。
- 加载及错误时清空旧数据；无用量显示 0 或空状态。模型名通过 `textContent` 插入。

## 验证记录

已在独立无头 Chrome 中使用模拟接口验证，测试固定时间为 `2026-10-13 17:00:00 Asia/Shanghai`，浏览器时区设为 `America/New_York`，用于检查上海日期与浏览器本地日期的差异。

覆盖内容：

- 102 个账号的分页加载，管理员包含在具体账号中；手动刷新新增账号。
- 全站 750,000,000 Token，账号独立统计，带特殊字符用户名的精确查询。
- 1/7/14/29 天、滚动 / 自然日切换、日期边界和筛选偏好恢复。
- 账号重命名后的 ID 恢复及零用量账号。
- 多日同模型累计、模型排序、百分比、极小占比、模型名特殊字符。
- 账号与日期变化后模型卡片同步更新；空数据、失败清空和重试。
- 401 刷新一次、请求先后返回的覆盖防护、普通账号权限。
- 桌面及 390px 手机布局，无页面横向溢出，并人工查看截图。

测试脚本随仓库交付，运行方法见 README。测试依赖 Playwright，支持可选环境变量 `PLAYWRIGHT_EXECUTABLE_PATH`；默认使用安装的 Playwright Chromium。

## 后续接手事项与边界

1. 部署到用户 New API 同一域名，确认静态路径、Refresh Cookie 和接口权限实际可用。目前未部署到线上，也未用真实账号完成接口比对。
2. 用相同账号范围、起止时间核对官方仪表盘和本页面。截图中原页面是 7 个自然日，而官方滚动 7 天可能跨 8 个日期；不能只比较“最近 7 天”标签。
3. 后端统计按小时记录并按配置间隔入库，刷新页面不等于强制后端入库；滚动区间首小时的纳入由后端 `created_at >= start` 判定，本页面不重建小时内日志。
4. 管理员具体账号统计按用户名查询；账号改名后的历史数据归属由 New API 后端决定，前端仅保证恢复账号 ID 并使用新用户名。若要调整该口径，先核对部署版本的历史数据行为。
5. 用户很多时，首次加载需要顺序获取多页，下拉是浏览器原生选择框。当前未加入搜索式账号选择器，用户也未提出此要求。
6. 已完成本地文件交付；未创建 Git 提交、推送或发布操作。后续工作从仓库内文件继续，不必重新从原始 Downloads 脚本开始。
