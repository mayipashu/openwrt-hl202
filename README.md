# H3C HL202-DU-C 固件（OpenWrt / Airoha EN7523）

本仓库是 [`LazuliKao/openwrt`](https://github.com/LazuliKao/openwrt/tree/feat/h3c-hl202-du)
（基于 Sirherobrine23 的 OpenWrt 分支，Airoha EN7523 + xPON 软件栈）的 fork，
为 **H3C HL202-DU-C**（EN7523 / ARM Cortex-A7）设备提供定制固件，
在官方支持之上集成了常用的组网、内网穿透与文件共享软件，并默认中文界面。

## 固件特性

| 类别 | 内容 |
| --- | --- |
| 目标设备 | H3C HL202-DU-C（原厂双槽版 + OSS U-Boot UBI 版） |
| 架构 | Airoha EN7523，ARMv7 Cortex-A7，`arm_cortex-a7_musl_eabi` |
| 内核 | Linux 6.18（含 xPON/OMCI/FTTR 诊断邮箱补丁） |
| PON | xpon-agent + luci-app-xpon（Sirherobrine23 xPON 栈） |
| Wi-Fi | MT7916 DBDC，PPE 二层桥接卸载（bridger） |
| 界面 | LuCI，**默认简体中文**（`CONFIG_LUCI_LANG_zh_Hans=y` + 各应用中文语言包） |

### 集成的用户软件

| 软件 | 说明 | 来源 |
| --- | --- | --- |
| **tinc** 组网 | tinc 1.1pre18 fork（单文件 config.toml、共享密钥、默认 TCPOnly） | `mayipashu/tinc`，源码编译 |
| **Lucky 大吉** | ipv4/ipv6 端口转发、DDNS、IoT 唤醒、反向代理等 | 官方 3.5.0 armv7 二进制（哈希锁定） |
| **frp** | frpc 客户端 + LuCI 前端 | 官方 packages feed 0.71.x |
| **FileBrowser** | 网页文件管理器 | 官方 2.43.0 armv7 二进制（哈希锁定） |
| **EasyTier** | 去中心化 mesh VPN（WireGuard 兼容） | 官方 2.7.0 armv7hf 二进制 |
| **Samba4 网络共享** | samba4-server + luci-app-samba4 | 官方 packages feed |

以上软件的 LuCI 前端均带简体中文翻译。
`tinc` / `lucky` / `filebrowser` / `easytier` 来自
[`mayipashu/rtl9617c-user-feed`](https://github.com/mayipashu/rtl9617c-user-feed)
（该 feed 同时支持 aarch64 与 armv7）。

## 下载固件

固件由 GitHub Actions 自动构建：

1. **Releases**：构建成功后自动发布到
   [Releases](https://github.com/mayipashu/openwrt-hl202/releases)，
   附 `sysupgrade.itb`（UBI 版日常/升级用）、`recovery.itb`（TFTP 救砖用）与 SHA256SUMS。
2. **Artifacts**：每次运行的产物页也可下载（需登录 GitHub）。

### 手动触发构建

Actions → *Build HL202-DU-C firmware* → *Run workflow*：

| 输入 | 说明 |
| --- | --- |
| `no_us_fec` | 关闭 ONU 上行 FEC（对接 HM2004 微型 OLT 时需要），默认开启 |

构建带两级缓存（工具链 + 源码包），首次冷构建约 2~2.5 小时，缓存命中后约 30~60 分钟。

## 刷机说明

- **UBI 版**（`h3c_hl202-du-c-ubi`）：仅适用于已迁移到开源 U-Boot UBI 布局、
  且具备 `HL2-512K` factory 卷的设备。使用 `sysupgrade.itb` 升级，
  `recovery.itb` 用于 `tftp + bootm` 内存引导救砖。
- **原厂双槽版**（`h3c_hl202-du-c`）：生成 `slotB.bin`，需手动写入 B 槽，
  暂不支持 sysupgrade 自动升级。
- 首次启动会自动：配置 LAN/AP 网络、开启 2.4G/5G 双频无线、LuCI 切换为中文。

> ⚠️ 刷机有风险，请先确认自己的设备变体（看 Bootloader/分区布局），
> 并保留 TFTP 救砖手段。UBI 版专属，请勿刷入原厂双槽版镜像，反之亦然。

## 本地编译

```sh
# 1. 安装依赖（Debian/Ubuntu）
sudo apt install build-essential clang flex bison g++ gawk gcc-multilib g++-multilib \
  gettext git libncurses-dev libssl-dev rsync unzip zlib1g-dev file wget ccache \
  libelf-dev python3 python3-setuptools python3-pyelftools bc mold device-tree-compiler cpio kmod

# 2. 拉取源码与 feeds
git clone -b feat/h3c-hl202-du https://github.com/mayipashu/openwrt-hl202.git
cd openwrt-hl202
./scripts/feeds update -a
./scripts/feeds install -a
# 用 user feed 的 tinc fork 覆盖官方同名包
./scripts/feeds uninstall tinc
./scripts/feeds install -f -p user tinc

# 3. 配置（HL202-DU-C UBI 版 + 用户软件 + 中文）
cp .github/hl202.config .config
make defconfig

# 4. 编译
make download -j8
make -j$(nproc) V=s
# 产物在 bin/targets/airoha/en7523/
```

### 关键目录

| 路径 | 内容 |
| --- | --- |
| `.github/hl202.config` | 固件 defconfig（目标设备 + 用户软件 + 中文语言包） |
| `feeds.conf.default` | feeds 定义（含 `user` 自定义 feed） |
| `.github/workflows/build-hl202.yml` | CI 构建流水线（含缓存 + 自动发布） |
| `target/linux/airoha/en7523/` | HL202 设备树、uci-defaults、升级脚本 |
| `target/linux/airoha/patches-6.18/` | EN7523 内核补丁（xPON/OMCI/FTTR 等） |

## 上游与致谢

- 上游：[`LazuliKao/openwrt`](https://github.com/LazuliKao/openwrt) →
  [`Sirherobrine23/openwrt`](https://github.com/Sirherobrine23/openwrt) → OpenWrt
- xPON 软件栈：Sirherobrine23
- MT76 Wi-Fi 驱动：[`Sirherobrine23/mt76`](https://github.com/Sirherobrine23/mt76) fork
- 用户软件 feed：[`mayipashu/rtl9617c-user-feed`](https://github.com/mayipashu/rtl9617c-user-feed)
- 参考构建文档：《TYFZA1-ImmortalWrt-构建踩坑记录》

## License

各目录沿用上游 License（主要为 GPL-2.0 / GPL-3.0，详见对应目录）。
