'use strict';
'require view';
'require form';
'require uci';
'require xpon.rpc as xpon';

/*
 * 简化版 PON 设置页：只处理 GPON。
 *
 * 背景：EN7523 的 GPON/EPON 模式由设备树属性 airoha,pon-mode 在驱动
 * probe 时决定，运行期不可切换；本固件已在 DTS 中固定为 "gpon"。
 * 因此这里不再提供 EPON / XGS-PON / 10G-EPON 选项，只保留 GPON 注册
 * 与 OMCI 必需的参数，其余冷门开关收进「高级」。
 */

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('xpon'),
			xpon.ponStatus().catch(function() { return null; })
		]);
	},

	render: function(data) {
		var state = data[1];
		var m, s, o;

		m = new form.Map('xpon', 'PON 设置',
			'本页只配置 GPON 线路。线路模式由设备树固定为 GPON，' +
			'本固件不启用 EPON。ONU 的 SN / 密码由设备 factory 分区提供，' +
			'留空即沿用硬件值；填写则覆盖。');

		/* 线路概况直接写进页面说明，避免用 DummyValue 往 UCI 里写只读字段。 */
		var regNames = [ '下线', '发现中', '注册中', '运行中' ];
		var info;
		if (state) {
			info = '当前线路：' + (state.netdev || '未知') + ' · GPON · 注册状态：' +
				(regNames[state.registration] || '未知');
		}
		else {
			info = '未检测到运行中的 xPON 设备';
		}
		m.description = info + '<br />' + m.description;

		/* ---------------- 主要配置（分页） ---------------- */
		s = m.section(form.NamedSection, 'main', 'agent', 'GPON 参数');
		s.anonymous = true;
		s.addremove = false;
		s.tab('auth', '注册认证');
		s.tab('identity', 'ONU 身份');
		s.tab('omci', 'OMCI');
		s.tab('advanced', '高级');

		/* --- 注册认证 --- */
		o = s.taboption('auth', form.Value, 'serial', 'GPON 序列号 (SN)');
		o.datatype = 'maxlength(32)';
		o.placeholder = 'H3CT12345678';
		o.description = '通常为 4 位厂商 ID + 8 位十六进制；留空使用 factory 分区值。';

		o = s.taboption('auth', form.Value, 'password', 'SLID / GPON 密码');
		o.password = true;
		o.datatype = 'maxlength(32)';
		o.description = '运营商下发的 LOID/SLID 或 GPON 认证密码，留空使用 factory 分区值。';

		o = s.taboption('auth', form.Value, 'equipment_id', '设备 ID (Equipment ID)');
		o.datatype = 'maxlength(20)';
		o.placeholder = 'H3C-HL202';

		/* --- ONU 身份 --- */
		o = s.taboption('identity', form.Value, 'vendor_id', '厂商 ID');
		o.datatype = 'maxlength(16)';
		o.placeholder = 'H3CT';

		o = s.taboption('identity', form.Value, 'hardware_version', '硬件版本');
		o.datatype = 'maxlength(14)';

		o = s.taboption('identity', form.Value, 'software_version_0', '软件版本 0');
		o.datatype = 'maxlength(14)';

		o = s.taboption('identity', form.Value, 'software_version_1', '软件版本 1');
		o.datatype = 'maxlength(14)';

		/* --- OMCI --- */
		o = s.taboption('omci', form.Value, 'omcc_version', 'OMCC 版本');
		o.datatype = 'maxlength(10)';
		o.placeholder = '0xA1';
		o.description = '十进制或十六进制字节值，部分 OLT 会校验；留空沿用内核当前值。';

		o = s.taboption('omci', form.Flag, 'permissive', '兼容模式');
		o.default = o.enabled;
		o.rmempty = false;
		o.description = '对不符合标准的 OLT 行为做兼容兜底，建议保持开启。';

		o = s.taboption('omci', form.Flag, 'fake_omci', '伪造不支持的 OMCI 应答');
		o.default = o.disabled;
		o.rmempty = false;

		o = s.taboption('omci', form.Flag, 'dying_gasp', '掉电告警 (Dying Gasp)');
		o.default = o.enabled;
		o.rmempty = false;

		o = s.taboption('omci', form.Flag, 'reboot', '允许 OLT 下发重启');
		o.default = o.enabled;
		o.rmempty = false;

		/* --- 高级 --- */
		o = s.taboption('advanced', form.Flag, 'enabled', '启用 OMCI 代理');
		o.default = o.enabled;
		o.rmempty = false;

		o = s.taboption('advanced', form.Value, 'netdev', 'PON 网口');
		o.placeholder = '自动选择唯一的 xPON 设备';
		o.description = '仅在存在多个 xPON 设备时填写。';

		o = s.taboption('advanced', form.Value, 'device', 'OMCI 设备号');
		o.datatype = 'uinteger';
		o.default = '0';

		o = s.taboption('advanced', form.ListValue, 'olt_profile', 'OLT 厂商配置');
		[ [ 'auto', '自动识别' ], [ 'generic', '通用' ], [ 'nokia-alcl', '诺基亚 / 阿尔卡特' ],
		  [ 'dasan', 'DASAN' ], [ 'huawei', '华为' ], [ 'fiberhome', '烽火' ], [ 'zte', '中兴' ],
		  [ 'unspecified', '不指定' ] ].forEach(function(v) { o.value(v[0], v[1]); });
		o.default = 'auto';

		o = s.taboption('advanced', form.ListValue, 'olt_profile_force', '强制 OLT 厂商配置');
		[ [ 'unspecified', '不强制' ], [ 'generic', '通用' ], [ 'nokia-alcl', '诺基亚 / 阿尔卡特' ],
		  [ 'dasan', 'DASAN' ], [ 'huawei', '华为' ], [ 'fiberhome', '烽火' ], [ 'zte', '中兴' ] ].forEach(function(v) { o.value(v[0], v[1]); });
		o.default = 'unspecified';

		o = s.taboption('advanced', form.Value, 'traffic_management_option', '流量管理选项');
		o.datatype = 'range(0,255)';

		o = s.taboption('advanced', form.ListValue, 'onu_type', 'ONU 类型');
		o.value('', '沿用内核值');
		[ 'Other', 'SFU', 'HGU', 'MDU', 'SBU', 'MTU', 'CBU' ].forEach(function(name, value) {
			o.value(String(value), name);
		});

		o = s.taboption('advanced', form.Value, 'uni_count', 'UNI 数量');
		o.datatype = 'range(0,255)';

		return m.render();
	}
});
