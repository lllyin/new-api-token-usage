# New API Token Usage

用于查看 New API 每日 Token 用量的单文件页面，支持全站、具体账号和模型占比统计。

生产页面为 `token_usage.html`，HTML、CSS 和 JavaScript 均内联，无需构建或安装前端依赖。

## 功能

- 今日 Token、所选区间总 Token、日均 Token。
- 每日柱状图和 Token / 请求数明细；Token 默认缩写展示，悬浮可看精确值。
- 管理员选择“全站”或具体账号，账号列表包含管理员自己，支持完整分页加载。
- 按 Model ID 汇总 Token 数及其占区间总量的百分比，按用量降序排列；Token 数默认缩写展示，悬浮可看精确值。默认展示累计覆盖至少 80% Token 的模型，其余可展开。
- 最近 1、7、14、29 天，支持滚动时间与自然日两种口径。
- 手动刷新数据及账号列表，筛选偏好保存到 localStorage。
- 适配手机屏幕，支持登录凭证自动刷新及请求失败后重试。

## 使用

1. 将 `token_usage.html` 放到 New API 同一域名的静态资源路径，例如 `/token_usage.html`。
2. 确保该路径实际返回此 HTML，而不是 New API 前端的默认入口页面。
3. 在同一浏览器登录 New API 后，访问此页面。

页面使用相对路径请求 API，并依赖 New API 的同源 Refresh Cookie。直接双击本地文件或在另一个域名托管，不能使用现有登录状态。

管理员默认查看全站；普通用户仅能查看自己对应的账号。管理员下拉中的账号以用户名或“昵称（用户名）”展示，没有单独的“当前账号”选项。

## 统计口径

- Token 为 `token_used`，即 New API 记录的输入 Token + 输出 Token，不使用消费额度 `quota` 换算。
- 采用十进制：1 万 = 10,000，1 亿 = 100,000,000；明细悬浮显示精确整数。
- 默认滚动时间：最近 7 天 = 最近 168 小时，因此可能显示 8 个日期，首尾为部分日期。
- 自然日：按上海时区从首日 00:00 到当前时刻，含今天。例如 7 天展示 7 个日期。
- 日均为区间总量除以筛选天数；自然日模式包含尚未结束的今天。
- 模型占比 = 该模型 Token 数 / 当前账号范围与时间区间的总 Token 数。显示两位小数；非零且小于 0.01% 时显示 `<0.01%`。

## 模拟验证

需要 Node.js，开发依赖仅用于测试：

```sh
npm install
npx playwright install chromium
npm test
```

如果使用现有 Chrome，可指定可执行文件：

```sh
PLAYWRIGHT_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm test
```

测试拦截浏览器请求并返回模拟 API 数据，不需要真实 New API 账号。桌面和手机截图输出到 `artifacts/`，该目录已忽略。

实现背景、接口详情、验证记录和后续事项见 [HANDOFF.md](HANDOFF.md)。
