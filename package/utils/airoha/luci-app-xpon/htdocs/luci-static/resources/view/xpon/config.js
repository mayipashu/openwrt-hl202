'use strict';
'require view';
'require form';
'require uci';
'require xpon.rpc as xpon';

/*
 * PON 设置页：只覆盖 GPON 与 EPON 两种线路模式。
 *
 * 背景：EN7523 的线路模式由设备树属性 airoha,pon-mode 在驱动 probe 时
 * 决定（驱动同时提供 gpon 与 epon 两套 match data），运行期不可切换，
 * 因此本页把模式作为只读信息呈现，只配置该模式真正需要的参数。
 *
 * 两种模式的管理通道不同：
 *   GPON -> OMCI（本页「OMCI」分页）
 *   EPON -> OAM/MPCP，由内核处理，没有 OMCI 实体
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

		var modeNames = { 'gpon': 'GPON', 'epon': 'EPON' };
		var currentMode = state && state.mode_name ? state.mode_name : null;
		var modeText = modeNames[currentMode] || null;

		m = new form.Map('xpon', 'PON 设置',
			'本固件支持 GPON 与 EPON 两种线路模式，不包含 XGS-PON / 10G-EPON 等其它模式。' +
			'线路模式由固件设备树在启动时固定，运行期不可切换。' +
			'ONU 的 SN / 密码由设备 factory 分区提供，留空即沿用硬件值；填写则覆盖。');

		/* 线路概况直接写进页面说明，避免用 DummyValue 往 UCI 里写只读字段。 */
		var regNames = [ '下线', '发现中', '注册中', '运行中' ];
		var info;
		if (state) {
			info = '当前线路：' + (state.netdev || '未知') +
				' · 模式：' + (modeText || '未知') +
				' · 注册状态：' + (regNames[state.registration] || '未知');
		}
		else {
			info = '未检测到运行中的 xPON 设备';
		}
		m.description = info + '<br />' + m.description;

		/* ---------------- 主要配置（分页） ---------------- */
		s = m.section(form.NamedSection, 'main', 'agent', '线路参数');
		s.anonymous = true;
		s.addremove = false;
		s.tab('mode', '线路模式');
		s.tab('auth', '注册认证');
		s.tab('identity', 'ONU 身份');
		s.tab('omci', 'OMCI');
		s.tab('advanced', '高级');

		/* --- 线路模式（只读：模式由设备树固定） --- */
		o = s.taboption('mode', form.DummyValue, '_line_mode', '当前线路模式');
		o.rawhtml = true;
		o.cfgvalue = function() {
			if (!state)
				return _('未检测到运行中的 xPON 设备');
			return '<strong>' + (modeText || _('未知')) + '</strong>';
		};

		o = s.taboption('mode', form.DummyValue, '_line_modes', '本固件支持的线路模式');
		o.rawhtml = true;
		o.cfgvalue = function() {
			return [
				'<strong>GPON</strong>：管理通道为 OMCI，使用本页「OMCI」分页的参数。',
				'<strong>EPON</strong>：管理通道为 OAM/MPCP，由内核处理，没有 OMCI 实体。'
			].join('<br />');
		};

		o = s.taboption('mode', form.DummyValue, '_line_mode_note', '切换线路模式');
		o.rawhtml = true;
		o.cfgvalue = function() {
			return '线路模式由设备树属性 <code>airoha,pon-mode</code> 在驱动 probe 时决定，' +
				'运行期无法切换：切换需要按目标模式重新构建设备树并重启。' +
				'因此这里只做展示，不提供会被忽略的写入项。';
		};

		/* --- 注册认证 --- */
		o = s.taboption('auth', form.Value, 'serial', 'GPON 序列号 (SN)');
		o.datatype = 'maxlength(32)';
		o.placeholder = 'H3CT12345678';
		o.description = '通常为 4 位厂商 ID + 8 位十六进制；留空使用 factory 分区值。' +
			'EPON 模式下不使用该字段（EPON 以 LLID/MAC 注册）。';

		o = s.taboption('auth', form.Value, 'password', 'GPON 认证密码');
		o.password = true;
		o.datatype = 'maxlength(32)';
		o.description = '标准 GPON 密码（PLOAM Password），由驱动在注册时发送 3 次。' +
			'填 10 个 ASCII 字符（如 8 位数字 + 2 位字母，移动常见格式）；' +
			'也可填 20 位十六进制或加 <code>hex:</code> 前缀按字节写入。' +
			'不足 10 字节会补零；留空使用 factory 分区值。<br />' +
			'注意：本固件只实现标准 PLOAM 密码认证，<strong>不支持 LOID</strong>。' +
			'若运营商用 LOID 注册，需要 OMCI 厂商私有 ME，当前驱动没有该通道。';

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
