# SPDX-License-Identifier: GPL-2.0-only
#
# XxEasyMesh 2.0.3 —— 预编译 armv5 静态二进制（Go），无法在本树内编译，
# 因此以 files/ 下的成品文件打包安装。

include $(TOPDIR)/rules.mk

PKG_NAME:=xxeasymesh
PKG_VERSION:=2.0.3
PKG_RELEASE:=1

PKG_LICENSE:=Proprietary
PKG_MAINTAINER:=H3C

include $(INCLUDE_DIR)/package.mk

define Package/xxeasymesh
  SECTION:=net
  CATEGORY:=Network
  TITLE:=XxEasyMesh (EasyMesh R2 controller/agent daemon)
  DEPENDS:=+luci-base +nftables +rpcd
endef

define Package/xxeasymesh/description
  XxEasyMesh 2.0.3 daemon (armv5 statically linked Go binary) with LuCI
  front end, rpcd backend, HL202-DU vendor profile and nft guard support.
  Ships disabled-by-default in /etc/config/xxeasymesh (enabled '1' as in the
  vendor bundle); a uci-defaults script enables the procd service once.
endef

define Package/xxeasymesh/conffiles
/etc/config/xxeasymesh
endef

define Build/Compile
endef

define Package/xxeasymesh/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) $(CURDIR)/files/xxeasymeshd $(1)/usr/bin/xxeasymeshd

	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) $(CURDIR)/files/xxeasymesh.init $(1)/etc/init.d/xxeasymesh

	$(INSTALL_DIR) $(1)/etc/config
	$(INSTALL_CONF) $(CURDIR)/files/xxeasymesh.config $(1)/etc/config/xxeasymesh

	$(INSTALL_DIR) $(1)/etc/xxeasymesh/vendors
	$(INSTALL_DATA) $(CURDIR)/files/vendors/*.json $(1)/etc/xxeasymesh/vendors/

	$(INSTALL_DIR) $(1)/usr/libexec
	$(INSTALL_BIN) $(CURDIR)/files/xxeasymesh-join-ap.sh $(1)/usr/libexec/xxeasymesh-join-ap.sh

	$(INSTALL_DIR) $(1)/usr/libexec/rpcd
	$(INSTALL_BIN) $(CURDIR)/files/rpcd-xxeasymesh $(1)/usr/libexec/rpcd/xxeasymesh

	$(INSTALL_DIR) $(1)/usr/share/luci/menu.d
	$(INSTALL_DATA) $(CURDIR)/files/menu.json $(1)/usr/share/luci/menu.d/luci-app-xxeasymesh.json

	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(INSTALL_DATA) $(CURDIR)/files/acl.json $(1)/usr/share/rpcd/acl.d/luci-app-xxeasymesh.json

	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/xxeasymesh
	$(INSTALL_DATA) $(CURDIR)/htdocs/luci-static/resources/view/xxeasymesh/overview.js \
		$(1)/www/luci-static/resources/view/xxeasymesh/overview.js

	$(INSTALL_DIR) $(1)/www/cgi-bin
	$(INSTALL_BIN) $(CURDIR)/files/xxeasymesh-proxy $(1)/www/cgi-bin/xxeasymesh-proxy

	$(INSTALL_DIR) $(1)/etc/uci-defaults
	$(INSTALL_BIN) $(CURDIR)/files/etc/uci-defaults/95-xxeasymesh $(1)/etc/uci-defaults/95-xxeasymesh
endef

$(eval $(call BuildPackage,xxeasymesh))
