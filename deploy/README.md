# Linux 展示环境部署与更新

展示站与本地是同一个系统：同一套后端源码、前端构建、真实 API、MySQL `127.0.0.1:3306/swms`、虚构账号和模拟数据，不另外维护展示版代码、数据库种子或独立验证脚本。正常运行只需要 Nginx、systemd、Bun 和 MySQL。

## 文件与服务器目录

| 文件 | 用途 |
| --- | --- |
| `prepare-server.sh` | 首次准备服务器、虚构库及仅服务器保存的连接凭据 |
| `nginx/swms.conf.template` | HTTP 站点模板，HTTPS 由 Certbot 配置 |
| `systemd/swms-api.service.template` | 启动同一个 Bun API |
| `generated/` | 现有私有生成配置，不上传、不入库 |

默认 `/srv/swms`：

```text
/srv/swms/
├── current/                 # 当前后端源码与前端 dist
├── runtime/bun/             # Bun
└── shared/
    ├── backend.env          # 服务器自己的数据库密码、JWT 与运行配置
    ├── contracts/           # 合同附件
    ├── execution/           # 现场凭证
    ├── headquarters/        # 总部材料
    └── knowledge/           # 知识附件
```

不需要按次保存发布版本、历史静态资源或虚构数据备份。既有部署的 `current` 若为符号链接，继续使用其实际当前目录；已有 HTTPS、账号及服务器环境文件不要被首次安装脚本覆盖。

## 1. 首次准备（仅首次安装）

在服务器上设置已有部署账号和域名；先只检查参数，再初始化新站：

```bash
APP_USER=deploy
APP_DOMAIN=example.com
APP_ROOT=/srv/swms
bash deploy/prepare-server.sh --user "$APP_USER" --domain "$APP_DOMAIN" --root "$APP_ROOT" --check
sudo bash deploy/prepare-server.sh --user "$APP_USER" --domain "$APP_DOMAIN" --root "$APP_ROOT"
```

首次脚本创建 `swms`、MySQL 应用账号和共享附件目录，随机生成数据库密码和 JWT 签名密钥，并设置展示环境的代办。它不会替代业务迁移或种子。若配置或数据库已存在，应继续使用现有部署，不重新执行该脚本。

使用部署账号安装 Bun（与本机版本一致）：

```bash
BUN_VERSION=1.3.14  # 改为本机 bun --version 的版本
curl -fsSL https://bun.sh/install -o /tmp/swms-bun-install.sh
BUN_INSTALL="$APP_ROOT/runtime/bun" bash /tmp/swms-bun-install.sh "bun-v$BUN_VERSION"
rm /tmp/swms-bun-install.sh
"$APP_ROOT/runtime/bun/bin/bun" --version
```

服务器 `shared/backend.env` 的业务选项与本地一致：

```dotenv
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=swms
HOST=127.0.0.1
PORT=6174
DEMO_SUPERADMIN_USERNAME=admin
DEMO_DELEGATION_ENABLED=1
UPLOAD_DIR=/srv/swms/shared/contracts
EXECUTION_UPLOAD_DIR=/srv/swms/shared/execution
HEADQUARTERS_UPLOAD_DIR=/srv/swms/shared/headquarters
KNOWLEDGE_UPLOAD_DIR=/srv/swms/shared/knowledge
```

`DB_USER`、`DB_PASSWORD`、`JWT_SECRET` 必须使用服务器自己的配置；四类附件目录指向该服务器的 `shared` 子目录。当前站后端监听端口若已不同，则保持现有 Nginx upstream 与服务 `PORT` 一致，不擅自覆盖配置。MySQL 仅在服务器回环连接，不开放3306至公网。代办只在指定管理员和本机 `3306/swms` 条件下生效，业务审批责任照常执行。虚构账号统一密码 `12345678`，并可用快捷登录。

## 2. 本机检查、构建、上传

按 [根 README](../README.md) 在同一项目中完成检查、数据库集成测试和真实浏览器验收，再发布已确认代码。前端使用同源 `/api` 构建。快捷填入默认使用统一的虚构账号密码；无需额外配置，若希望隐藏快捷入口可设 `VITE_ENABLE_TEST_ACCOUNT_PICKER=false`。

```powershell
Set-Location frontend
$env:VITE_API_BASE_URL = '/api'
bun run build
Set-Location ..
$archive = Join-Path $env:TEMP 'swms-display.tar.gz'
tar -czf $archive backend/src backend/drizzle backend/package.json backend/bun.lock backend/tsconfig.json backend/drizzle.config.ts backend/.env.example frontend/dist deploy/README.md deploy/prepare-server.sh deploy/nginx deploy/systemd
Get-FileHash $archive -Algorithm SHA256
```

使用 SSH/SCP 上传该包到部署账号自己的目录，服务器用 `sha256sum` 核对。不要上传 Windows `node_modules`、`.env`、SSH 私钥、数据库密码、JWT、`.docs`、Git目录或本地生成配置。模拟数据由同一后端重置命令生成，不传账号明文数据库或另一套数据脚本。

## 3. 更新当前代码及重建同一模拟数据库

在部署账号 Bash 中，确认 `APP_ROOT`、当前服务和待操作的 **虚构 `swms`** 后执行。停服务避免在清库时写入；临时解包用于同步当前文件，完成即清理，不形成旧版目录。

```bash
set -euo pipefail
APP_ROOT=/srv/swms
BUN="$APP_ROOT/runtime/bun/bin/bun"
APP_DIR="$APP_ROOT/current"
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
tar -xzf "$HOME/swms-display.tar.gz" -C "$STAGE"
if systemctl is-active --quiet swms-api; then sudo systemctl stop swms-api; fi
mkdir -p "$APP_DIR/backend" "$APP_DIR/frontend/dist" "$APP_DIR/deploy"
rsync -a --delete --exclude='.env' --exclude='node_modules/' --exclude='storage/' "$STAGE/backend/" "$APP_DIR/backend/"
rsync -a --delete "$STAGE/frontend/dist/" "$APP_DIR/frontend/dist/"
rsync -a --exclude='generated/' "$STAGE/deploy/" "$APP_DIR/deploy/"
cd "$APP_DIR/backend"
if [ ! -e .env ] && [ ! -L .env ]; then ln -s "$APP_ROOT/shared/backend.env" .env; fi
# 已有 .env 时先核对其目标或内容与服务器现行 shared/backend.env 一致
"$BUN" install --frozen-lockfile
"$BUN" run db:reset:defense
```

`db:reset:defense` 与本机完全相同：以 `3306/swms` 为目标清除虚构数据与配置的四类附件，运行 `db:migrate`，再调用统一 `db:seed:demo` 生成业务和附件。重置后所有虚构账号可用同一默认密码；此命令不会复制或重设 MySQL／SSH／JWT 凭据。历史展示库若另有名称，部署前由服务器管理员一次性建立 `swms` 并授予同一个既有 MySQL 应用账号该库权限，将 `shared/backend.env` 的 `DB_NAME` 改为 `swms`；随后统一执行上述重置，不在两库间切换。若已有 `swms`，须先确认它属于本项目的虚构数据。无需再执行逐批权限、资源、总部或知识的单独种子。

首次安装无服务，按下节安装配置。更新已有站点则执行 `sudo systemctl start swms-api`。既有 Nginx 若使用旧 `/assets/` alias 指向 `$APP_ROOT/assets/`，同步一次当前 dist 资源并删除过时内容（仅限已核对的此站资源目录）：

```bash
# 仅当现有站点确实使用此 alias 才需要
rsync -a --delete "$APP_DIR/frontend/dist/assets/" "$APP_ROOT/assets/"
```

新模板直接提供 `current/frontend/dist/assets`，不需要此镜像。现有 HTTPS 配置不被更新过程覆盖。

## 4. 首次安装 systemd 与 Nginx（已有站点跳过）

首次参数与准备脚本完全相同；模板替换只针对指定标记，生成到临时目录，不能直接安装未替换模板。

```bash
cd "$APP_ROOT/current"
APP_GROUP=$(id -gn "$APP_USER")
CONFIG=$(mktemp -d)
for name in nginx/swms.conf systemd/swms-api.service; do
  sed -e "s|__APP_USER__|$APP_USER|g" -e "s|__APP_GROUP__|$APP_GROUP|g" \
      -e "s|__APP_DOMAIN__|$APP_DOMAIN|g" -e "s|__APP_ROOT__|$APP_ROOT|g" \
      "deploy/$name.template" > "$CONFIG/${name##*/}"
done
sudo install -m 0644 "$CONFIG/swms-api.service" /etc/systemd/system/swms-api.service
sudo systemctl daemon-reload
sudo systemctl enable --now swms-api
sudo install -m 0644 "$CONFIG/swms.conf" /etc/nginx/sites-available/swms
sudo ln -s /etc/nginx/sites-available/swms /etc/nginx/sites-enabled/swms
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d "$APP_DOMAIN" --redirect
rm "$CONFIG/swms.conf" "$CONFIG/swms-api.service"
rmdir "$CONFIG"
```

## 5. 发布后验证

```bash
sudo systemctl status swms-api --no-pager
curl --fail http://127.0.0.1:6174/health
curl --fail "https://$APP_DOMAIN/health"
```

打开实际域名 `/#/login`，使用与本机相同的虚构账号、代办和业务路线，确认真实合同、审批、统计、附件及知识下载。后台真实连接与前端代理同源，不另建数据库或专用验收入口。测试结束需要恢复数据时，停止服务并执行同一个 `db:reset:defense` 后启动即可。既有 `generated/` 配置、部署机登录凭据和真实环境文件不得对外分享。
