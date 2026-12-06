'use strict';
'require view';
'require poll';
'require dom';
'require fs';
'require ui';
'require xpon.rpc as xpon';

/*
 * PON 网络诊断页。
 *
 * 只依赖 xpon.agent 已暴露的只读状态与 /usr/libexec/xpon-diag，
 * 不引入额外守护进程：诊断包落在 /tmp，重启线路等价于 ifdown/ifup
 * 后再 xponctl apply，恢复 UCI 里的身份配置。
 */

var HELPER = '/usr/libexec/xpon-diag';
var BUNDLE = '/tmp/xpon-diag.tar.gz';

function text(value) {
	return value == null ? '-' : String(value);
}

function flag(value) {
	return value == null ? _('不可用') : value ? _('是') : _('否');
}

function modeLabel(mode) {
	switch (mode) {
	case 'gpon': return 'GPON';
	case 'epon': return 'EPON';
	default: return mode || _('未激活');
	}
}

function regLabel(name) {
	switch (name) {
	case 'down': return _('下线');
	case 'discovery': return _('发现中');
	case 'registering': return _('注册中');
	case 'operational': return _('运行中');
	default: return text(name);
	}
}

function row(label, value) {
	return E('tr', {}, [ E('th', {}, label), E('td', {}, value) ]);
}

function snapshot() {
	return xpon.ponStatus().then(function(state) {
		return { state: state };
	}).catch(function(error) {
		return { error: error.message };
	});
}

function render(data) {
	if (data.error)
		return E('div', { 'class': 'alert-message warning' }, data.error);

	var s = data.state;

	return E('div', {}, [
		E('table', { 'class': 'table' }, [
			row(_('PON 网口'), text(s.netdev)),
			row(_('线路模式'), modeLabel(s.mode_name)),
			row(_('注册状态'), regLabel(s.registration_name)),
			row(_('物理层载波'), flag(s.carrier)),
			row(_('检测到光信号'), flag(s.signal_detect)),
			row(_('信号丢失 (LOS)'), flag(s.los)),
			row(_('ONU 类型'), text(s.onu_type_name)),
			row(_('以太网 UNI 数量'), text(s.uni_count))
		])
	]);
}

return view.extend({
	load: snapshot,

	handleDownload: function() {
		var button = document.getElementById('xpon-diag-download');

		button.disabled = true;
		button.classList.add('spinning');

		return fs.exec_direct(HELPER, [ 'collect' ]).then(function(path) {
			return fs.read_direct(String(path).trim() || BUNDLE, 'blob');
		}).then(function(blob) {
			var url = window.URL.createObjectURL(blob);
			var link = document.createElement('a');
			var now = new Date();

			link.style.display = 'none';
			link.href = url;
			link.download = 'xpon-diag-' +
				now.toISOString().replace(/[:.]/g, '-') + '.tar.gz';
			document.body.appendChild(link);
			link.click();
			link.remove();
			window.URL.revokeObjectURL(url);
		}).catch(function(error) {
			ui.addNotification(null, E('p', {},
				_('生成诊断包失败：%s').format(error.message)));
		}).finally(function() {
			button.disabled = false;
			button.classList.remove('spinning');
		});
	},

	handleRestart: function() {
		var button = document.getElementById('xpon-diag-restart');

		if (!window.confirm(_('将把 PON 线路下线再上线，并重新下发身份配置。注册会短暂中断，确认继续？')))
			return;

		button.disabled = true;
		button.classList.add('spinning');

		return fs.exec_direct(HELPER, [ 'restart' ]).then(function(output) {
			var result = JSON.parse(output);

			if (!result.ok)
				throw new Error(_('线路重启未返回成功。'));

			ui.addNotification(null, E('p', {},
				_('PON 线路已重启（%s）。').format(result.netdev || '-')));
		}).catch(function(error) {
			ui.addNotification(null, E('p', {},
				_('重启 PON 线路失败：%s').format(error.message)));
		}).finally(function() {
			button.disabled = false;
			button.classList.remove('spinning');
		});
	},

	render: function(data) {
		poll.add(function() {
			return snapshot().then(function(next) {
				var node = document.getElementById('xpon-diag-runtime');
				if (node)
					dom.content(node, render(next));
			});
		}, 5);

		return E('div', {}, [
			E('h2', {}, _('PON 网络诊断')),
			E('p', {}, _('用于确认线路是否建立、光信号与注册状态是否正常，' +
				'并在排障时导出运行现场。本固件支持 GPON 与 EPON 两种线路模式，' +
				'实际模式由固件设备树在启动时固定。')),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('线路状态')),
				E('div', { id: 'xpon-diag-runtime' }, render(data))
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('诊断操作')),
				E('p', {}, _('诊断包包含 PON 状态、计数器、内核日志与网络配置，' +
					'可能带有注册身份信息；文件只写入 /tmp，重启后自动消失。')),
				E('div', { 'class': 'cbi-page-actions' }, [
					E('button', {
						'class': 'cbi-button cbi-button-action',
						'id': 'xpon-diag-download',
						'click': ui.createHandlerFn(this, 'handleDownload')
					}, _('导出诊断包')),
					E('button', {
						'class': 'cbi-button cbi-button-negative',
						'id': 'xpon-diag-restart',
						'click': ui.createHandlerFn(this, 'handleRestart')
					}, _('重启 PON 线路'))
				])
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
