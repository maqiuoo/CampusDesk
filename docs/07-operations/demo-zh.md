# CampusDesk 演示手册：Windows 和 iPhone

Windows 浏览器和 iPhone Safari 打开 Render 分配的**同一个 HTTPS 地址**，当前为 <https://campusdesk-0zux.onrender.com>。电脑关闭后手机仍可访问。两端点「デモを試す」，右上角切换中文，左下角切换角色。手机选 member，电脑选 owner，按[三分钟双端演示](#三分钟双端演示)操作。链接公开，访客共用演示账号和数据，请只填写虚构资料、上传示例 PDF。

## 免费服务器部署

第一次部署需要 Neon 和 Render 的免费个人账户。之后访客直接打开网站即可。

1. 在 [Neon 控制台](https://console.neon.tech/) 的 Free 计划下新建专用项目，选择 PostgreSQL 17，区域 AWS Singapore。点 **Connect**，选择默认数据库和 owner，关闭 **Connection pooling**，复制以 `postgresql://` 开头的直连地址。主机名中应没有 `-pooler`。[连接说明](https://neon.com/docs/connect/connect-from-any-app)
2. 打开[部署到 Render](https://render.com/deploy?repo=https://github.com/maqiuoo/CampusDesk/tree/feat/campusdesk)，登录个人 Hobby 工作区。核对来源为 `maqiuoo/CampusDesk` 的 `feat/campusdesk` 分支。若分支识别失败，在 Dashboard 选择 **New → Blueprint**，连接该仓库，手动选择完整分支名和根目录的 `render.yaml`。[Blueprint 操作](https://render.com/docs/infrastructure-as-code)
3. 预览应只有 **一个 Free Web Service**，区域 Singapore。只把上一步的直连地址填入 Render 的 `ADMIN_URL` 保密字段。Render 自动生成数据库应用密码和登录签名密钥。确认费用为零后创建服务。若页面要求升级或付费，停在该步骤，检查所选方案。
4. 首次构建和导入需要几分钟。状态变为 **Live** 后，复制 Web Service 顶部的 `https://…onrender.com`。在地址末尾加 `/api/health` 应返回 `{"ok":true}`。打开首页完成演示登录、审批和 CSV 下载，确认两个后端都能工作。把首页地址加入两台设备的书签。

### 免费额度和运行方式

- Render Free 提供 0.1 CPU、512 MB 内存，每个工作区每月共享 750 实例小时。连续 15 分钟无入站流量后休眠，再次访问通常约 1 分钟唤醒。面试前提前几分钟打开。流量和构建分钟数另计，未添加付款方式时超额会暂停服务或构建，已绑卡的工作区需检查支出上限。[免费规则](https://render.com/docs/free) · [实例规格](https://render.com/docs/blueprint-spec)
- Neon Free 定价页列出每项目每月 100 CU 小时和 1 GB 存储，以控制台为准。服务运行时 Go 会轮询队列，数据库持续消耗计算额度。休眠时导出、提醒和预约释放暂停，唤醒后恢复检查。通知在站内查看，AI 草稿使用 Mock。[Neon 定价](https://neon.com/pricing)
- Next.js 使用 Render 提供的公开域名设置登录来源与安全 Cookie。Go 仅监听容器内的回环地址。启动脚本用 owner 创建普通登录角色并执行迁移，Web 和 Go 用受行级安全策略约束的 `campus_app` 连接。PDF 与业务数据一起写入 Neon，每份最多 3 MiB，每人每团体 100 份，每团体合计 32 MiB。服务重启后继续使用原有数据。报表文件保留约 24 小时，过期可重新生成。
- 更新时在 Render 选择 **Manual Deploy → Deploy latest commit**。模板关闭代码推送自动部署，部署前核对分支和 CI 结果。合并后若改用 main，请同步修改 Blueprint 和服务跟踪的分支。保留现有服务的 `APP_DB_PASSWORD` 和 `BETTER_AUTH_SECRET`，重建服务连接旧库时需复用这两个值。删除演示前先导出所需数据，Web 服务和 Neon 项目分别管理。

### 云端排查

- **部署失败**　看 Render 的 Events 和 Logs。检查直连地址是否完整，数据库是否为专用新库，是否使用了 owner。若已创建实例，修改 Environment 后重新部署同一个服务。
- **两端数据不同**　确认网址和左上角团体一致，提交后在另一台设备刷新。上次演示修改过预算时，按当前余额计算变化量。
- **首页正常但报表失败**　查看 Render 日志中 Go 的启动状态，检查 Neon 用量、连接与角色权限。休眠唤醒后先刷新报表历史，再决定是否重试。

## 可选开发环境一：Windows 本地调试

1. 在 Windows 10/11 上按官方要求启用 WSL 2 和虚拟化，安装并打开最新版 Docker Desktop，使用 Linux 容器。等界面显示引擎正在运行。个人学习可免费使用。[安装与系统要求](https://docs.docker.com/desktop/setup/install/windows-install/) · [许可](https://docs.docker.com/subscription/desktop-license/)
2. 下载包含完整项目的 [ZIP](https://github.com/maqiuoo/CampusDesk/archive/refs/heads/feat/campusdesk.zip)，选择「全部解压」，进入能看到 `demo.cmd` 的文件夹。也可以使用随会话交付的源码包。
3. 双击 **demo.cmd**。首次运行需要联网，请等下载、编译、数据库迁移和示例数据导入完成。程序会检查 Go 报表和网页服务，成功后自动打开浏览器。所有依赖都在容器内，Windows 只需安装 Docker Desktop。
4. 点「デモを試す」。右上角地球图标切换中文，左下角 Demo 切换身份。按下方步骤在一个浏览器中交替扮演成员和管理员。
5. 结束时在这个文件夹的地址栏输入 `cmd` 并回车，在弹出的窗口执行 `demo.cmd stop`。下次再双击启动，演示数据和账号仍保存在本机 Docker 卷中。

本机调试只把网页绑定到本机回环地址的 3000 端口。各开发环境与公开服务的数据独立。

## 可选开发环境二：Codespaces 私人预览

**先看额度。** GitHub Free 个人账号每月含 120 核时和 15 GB·月存储。双核用一小时扣两核时，若当月没有其他使用，计算额度约够 60 小时。存储单独计算，停止后仍会累计。未绑定有效付款方式时，额度耗尽会阻止继续使用。已绑定付款方式时，先在个人 Settings → Billing and licensing → Budgets and alerts 中检查 Codespaces 的零支出预算和达到上限时停止使用的选项。无法确认超额会被阻止时，请用本地方式。[计费规则](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces) · [预算设置](https://docs.github.com/en/billing/how-tos/set-up-budgets)

1. 用 Windows 浏览器登录自己的 GitHub 个人账号，打开[创建 CampusDesk Codespace](https://codespaces.new/maqiuoo/CampusDesk/tree/feat/campusdesk)。确认仓库是 maqiuoo/CampusDesk，分支是 `feat/campusdesk`，选择 2 核和个人账户。已有该分支的环境可以从[环境列表](https://github.com/codespaces)重新打开。
2. 浏览器版 VS Code 加载完毕，点 Terminal → New Terminal。在项目根目录执行下面的命令。

```bash
bash demo.sh
```

3. 等终端出现 **CampusDesk** 和二维码。打开下方 **Ports**，确认 3000 已转发，Visibility 为 **Private**。若列表为空，点 Forward a Port 并输入 3000。容器端用 HTTP，浏览器使用 GitHub 提供的 HTTPS 地址。点地球图标在新标签页打开应用。[端口说明](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace)
4. iPhone Safari 登录同一个 GitHub 账号。展开电脑终端让二维码完整显示，用相机扫码。也可把 Ports 中 3000 的完整转发地址复制给自己，在 Safari 中打开。二维码只包含网址，GitHub 会核验访问身份。两台设备都点「デモを試す」，再分别选择角色。
5. 结束时执行 `bash demo.sh stop`，再到[环境列表](https://github.com/codespaces)的「…」选择 **Stop codespace**，这一步停止计算用量。要释放存储，先下载需要保留的 CSV，并确认代码已保存到 GitHub，再删除该 Codespace。删除会清掉这个环境的数据库、文件和未保存改动。

Codespaces 适合个人边学边演示。环境休眠后链接会暂停，面试前请启动并检查页面。展示时可以共享电脑屏幕，私人链接需要本人登录。网页和 Go 服务、PostgreSQL、对象存储、本地邮件及定时任务都在同一台开发机上运行。AI 草稿默认用 Mock，演示模式关闭离线缓存。

## 开发模式

**Windows**　启动 Docker Desktop，启用 WSL 2 的 Ubuntu 集成。在 VS Code 安装 WSL 和 Dev Containers 扩展。从 Ubuntu 终端在 Linux 主目录中克隆项目并打开：

```bash
cd ~
git clone --branch feat/campusdesk https://github.com/maqiuoo/CampusDesk.git
cd CampusDesk
code .
```

在命令面板执行 **Dev Containers: Reopen in Container**。以后从仓库打开即可。**Codespaces** 在新建环境时自动使用同一配置。已有环境先保存改动、导出演示数据，再执行 **Codespaces: Rebuild Container**。容器内部的 Docker 有独立的数据卷，重建或删除环境时请把它们当作临时存储。

等初始化命令结束。容器提供 Node 24.22.2、pnpm 10.28.2、Go 1.26.12、sqlc 1.30.0 和独立的 Docker 引擎，自动安装前后端依赖。终端执行：

```bash
pnpm run setup
pnpm dev
```

打开 Ports 中的 3000。修改 TypeScript 后由 Next.js 自动刷新。修改 Go 后另开终端执行以下命令，更新 SQL 时先运行第一行。

```bash
(cd backend && sqlc generate)
go -C backend test -race ./...
docker compose up -d --build --wait reports
```

完整数据库测试需要[独立测试库](../../backend/README.md#再現手順)。退出时用 Ctrl+C 停止开发服务器，再执行 `docker compose down`。切换到上面的演示模式前请先停止开发模式，两者使用不同的数据库和同一个网页端口。Codespaces 还需在 GitHub 停止环境。

## 三分钟双端演示

| 设备与角色 | 操作 | 核对结果 |
|---|---|---|
| 电脑 · owner | 打开「桜坂情報研究室」的「予算」，记下「備品・消耗品費」的余额 | 首次启动为 1,500,000 日元 |
| iPhone · member | 左上角菜单，底部 Demo 选择 member。进入「申請」→「新規申請」，选择采购。标题填 USBメモリ，金额填 3000，预算科目选「備品・消耗品費」，用途填「ゼミ資料の配布用」，提交 | 进入申请详情，状态为审批中 |
| 电脑 · owner | 刷新申请列表，打开刚才的 USBメモリ，点「承認」并确认 | 预算的预计支出增加 3,000，余额减少 3,000 |
| 电脑 · owner | 「予算」→「年度別予算レポート」→「CSVを作成」。完成后刷新页面，再点「CSVを保存」 | 初始账本第一次操作后，预计 3,000，实绩 0，余额 1,497,000。可用记事本打开核对 |
| iPhone · viewer | 切换为 viewer 并打开预算页 | 只读角色看不到生成报表按钮 |

继续演示验收时，member 依次记录发注、交付，再切换 inspector 验收。owner 重新生成一份 CSV，预计减少 3,000，实绩增加 3,000，余额保持不变。重复练习时按每次的差额核对。报表保留 24 小时，每人每团体 24 小时最多生成 20 份。

## 后端加演：调拨与对账

1. 在首次演示的 3,000 日元采购获批后，用 owner 打开「予算」→「予算の振替」。已沿用旧数据库且只有一个科目时，先在「予算費目を追加」添加同年度的「旅費」，金额填 100000。
2. 「振替元」选择「備品・消耗品費」，「振替先」选择「旅費」，金额填 50000，理由填「学会参加」，点击「振替を実行」。查看最近调拨记录和审计中的 `budget.transfer`。
3. 重新生成 CSV。首次演示在验收前应得到下表金额。两个科目的分配合计仍为 1,600,000 日元。若已验收，3,000 日元从预计转到实际，余额相同。

|科目|分配|预计|实际|余额|
|---|---:|---:|---:|---:|
|備品・消耗品費|1,450,000|3,000|0|1,447,000|
|旅費|150,000|0|0|150,000|

遇到网络中断，先核对最近记录。保持原表单和内容重试时会复用同一幂等键。刷新或切换身份会重新创建表单。切换到 viewer 可以验证角色边界，调拨表单和历史只对管理员显示。

## 开发环境排查

- **双击后提示 Docker 无法连接**　先启动 Docker Desktop；电脑不支持虚拟化时，用方式二。
- **端口占用或不识别 !reset**　先关闭其他占用 3000 端口的开发服务器。遇到 Compose 语法报错时，更新 Docker Desktop 或在最新的 GitHub 默认开发容器中启动。
- **下载或编译失败**　确认网络能访问镜像站和软件包仓库，检查 Docker 的可用磁盘和内存，然后重新执行启动命令。脚本支持重复运行。
- **手机提示 404 或要求登录**　检查 Codespace 正在运行、3000 已转发、Safari 登录了创建环境的账号，并用新标签打开最新的网址。
- **看不到审批或金额没变**　确认两端网址相同、都在桜坂情報研究室、手机是 member、电脑是 owner。提交时必须关联预算科目，审批后要创建新报表。
- **导出卡住**　刷新预算页查看历史；若未恢复，在项目目录运行 `docker compose -f compose.demo.yaml ps -a`。init 显示 Exited (0) 表示初始化成功，web 和 reports 应为 healthy。查看最近日志用 `docker compose -f compose.demo.yaml logs --tail=30 init web reports`。

## 验证范围

Linux Dev Container 内已通过接口验证上述审批、调拨和 CSV 金额。Linux Docker Compose 已实测首次启动、两个账号提交与审批、SSE、CSV、角色与团体隔离、停机重启和历史恢复。另用本地 TLS 反向代理模拟了云端 HTTPS 转发，并验证启动脚本能生成二维码。Windows 批处理、真实 Codespaces 转发和 iPhone Safari 尚待实机验证。
