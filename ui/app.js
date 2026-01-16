// Tauri API - 兼容 Tauri 2.x
const invoke = window.__TAURI_INTERNALS__
    ? window.__TAURI_INTERNALS__.invoke
    : window.__TAURI__.core.invoke;

// 状态 - 端口转发
let currentDistro = '';
let currentIp = '';

// 状态 - HTTP代理
let proxyDistro = '';
let proxyConfig = {
    http_proxy: '',
    https_proxy: ''
};

// 初始化
document.addEventListener('DOMContentLoaded', async () => {
    console.log('应用初始化...');
    console.log('Tauri API 可用:', typeof invoke);

    // 初始化标签页
    initTabs();

    // 检查管理员权限
    await checkAdmin();

    // 初始化端口转发
    await loadDistros();
    await loadRules();

    // 初始化HTTP代理
    await initHttpProxy();

    // 加载保存的代理地址
    loadSavedProxySettings();
});

// ==================== 标签页管理 ====================

function initTabs() {
    const tabButtons = document.querySelectorAll('.tab-btn');

    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.dataset.tab;
            switchTab(tabId);
        });
    });
}

function switchTab(tabId) {
    console.log('切换到标签页:', tabId);

    // 隐藏所有tab内容
    document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.remove('active');
    });
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });

    // 显示选中的tab
    const tabContent = document.getElementById(tabId + '-tab');
    const tabButton = document.querySelector(`[data-tab="${tabId}"]`);

    if (tabContent) {
        tabContent.classList.add('active');
    }
    if (tabButton) {
        tabButton.classList.add('active');
    }

    // 切换时刷新数据
    if (tabId === 'http-proxy') {
        if (proxyDistro) {
            loadProxyConfig();
        }
    } else {
        loadRules();
    }
}

// ==================== 端口转发功能 ====================

// 检查管理员权限
async function checkAdmin() {
    try {
        console.log('检查管理员权限...');
        const isAdmin = await invoke('is_admin');
        console.log('是否管理员:', isAdmin);
        if (!isAdmin) {
            document.getElementById('adminWarning').style.display = 'flex';
        }
    } catch (error) {
        console.error('检查管理员权限失败:', error);
        updateStatus('检查管理员权限失败: ' + error, 'error');
    }
}

// 加载 WSL 发行版列表
async function loadDistros() {
    try {
        console.log('开始加载 WSL 发行版...');
        updateStatus('正在加载 WSL 发行版...');

        const distros = await invoke('get_wsl_distros');
        console.log('获取到的发行版:', distros);

        // 更新端口转发的发行版选择
        const select = document.getElementById('distroSelect');
        select.innerHTML = '';

        if (!distros || distros.length === 0) {
            select.innerHTML = '<option value="">未找到 WSL 发行版</option>';
            updateStatus('未找到 WSL 发行版', 'error');
            console.warn('未找到 WSL 发行版');
            return;
        }

        distros.forEach(distro => {
            console.log('添加发行版:', distro);
            const option = document.createElement('option');
            option.value = distro;
            option.textContent = distro;
            select.appendChild(option);
        });

        // 自动选择第一个并加载 IP
        if (distros.length > 0) {
            currentDistro = distros[0];
            select.value = currentDistro;
            console.log('选中的发行版:', currentDistro);
            await loadWslIp(currentDistro);
        }

        updateStatus('WSL 发行版加载成功');
    } catch (error) {
        console.error('加载发行版失败:', error);
        const select = document.getElementById('distroSelect');
        select.innerHTML = '<option value="">加载失败</option>';
        updateStatus('加载发行版失败: ' + error, 'error');
    }
}

// 发行版选择变化
async function onDistroChange(e) {
    currentDistro = e.target.value;
    console.log('切换发行版:', currentDistro);
    if (currentDistro) {
        await loadWslIp(currentDistro);
    }
}

// 加载 WSL IP
async function loadWslIp(distro) {
    try {
        console.log('获取 IP，发行版:', distro);
        updateStatus(`正在获取 ${distro} 的 IP 地址...`);

        const ip = await invoke('get_wsl_ip', { distro: distro });
        console.log('获取到的 IP:', ip);

        currentIp = ip;
        document.getElementById('wslIp').textContent = ip;
        updateStatus('IP 地址获取成功');
    } catch (error) {
        console.error('获取 IP 失败:', error);
        document.getElementById('wslIp').textContent = '获取失败';
        currentIp = '';
        updateStatus('获取 IP 失败: ' + error, 'error');
    }
}

// 加载端口转发规则
async function loadRules() {
    try {
        console.log('加载端口转发规则...');
        updateStatus('正在加载端口转发规则...');

        const rules = await invoke('get_port_rules');
        console.log('获取到的规则:', rules);

        const tbody = document.getElementById('rulesTableBody');
        tbody.innerHTML = '';

        if (!rules || rules.length === 0) {
            tbody.innerHTML = `
                <tr class="empty-state">
                    <td colspan="4">暂无端口转发规则</td>
                </tr>
            `;
            updateStatus('当前无端口转发规则');
            return;
        }

        rules.forEach(rule => {
            const row = createRuleRow(rule);
            tbody.appendChild(row);
        });

        updateStatus(`加载了 ${rules.length} 条端口转发规则`);
    } catch (error) {
        console.error('加载规则失败:', error);
        updateStatus('加载规则失败: ' + error, 'error');
    }
}

// 创建规则行
function createRuleRow(rule) {
    const row = document.createElement('tr');

    row.innerHTML = `
        <td><strong>${rule.listen_port}</strong></td>
        <td><code>${rule.connect_address}</code></td>
        <td><strong>${rule.connect_port}</strong></td>
        <td>
            <button class="btn btn-danger btn-small" onclick="deleteRule('${rule.listen_port}')">
                删除
            </button>
        </td>
    `;

    return row;
}

// 添加规则
async function addRule() {
    const listenPort = document.getElementById('listenPort').value;
    const connectPort = document.getElementById('connectPort').value;

    // 验证输入
    if (!listenPort || !connectPort) {
        updateStatus('请填写完整的端口信息', 'error');
        return;
    }

    if (!currentIp) {
        updateStatus('请先选择 WSL 发行版并获取 IP 地址', 'error');
        return;
    }

    try {
        console.log('添加规则:', { listenPort, connectPort, currentIp });
        updateStatus('正在添加端口转发规则...');

        await invoke('add_port_rule', {
            listenPort: listenPort,
            connectAddress: currentIp,
            connectPort: connectPort
        });

        console.log('规则添加成功');
        updateStatus(`成功添加规则: ${listenPort} -> ${currentIp}:${connectPort}`, 'success');

        // 清空输入框
        document.getElementById('listenPort').value = '';
        document.getElementById('connectPort').value = '';

        // 刷新列表
        await loadRules();
    } catch (error) {
        console.error('添加规则失败:', error);
        updateStatus('添加规则失败: ' + error, 'error');
    }
}

// 删除规则
async function deleteRule(listenPort) {
    if (!confirm(`确定要删除端口 ${listenPort} 的转发规则吗？`)) {
        return;
    }

    try {
        console.log('删除规则:', listenPort);
        updateStatus(`正在删除端口 ${listenPort} 的规则...`);

        await invoke('delete_port_rule', { listenPort: listenPort });

        console.log('规则删除成功');
        updateStatus(`成功删除端口 ${listenPort} 的规则`, 'success');

        // 刷新列表
        await loadRules();
    } catch (error) {
        console.error('删除规则失败:', error);
        updateStatus('删除规则失败: ' + error, 'error');
    }
}

// 清除所有规则
async function clearAllRules() {
    if (!confirm('确定要清除所有端口转发规则吗？此操作不可恢复！')) {
        return;
    }

    try {
        console.log('清除所有规则...');
        updateStatus('正在清除所有规则...');

        await invoke('clear_all_rules');

        console.log('所有规则已清除');
        updateStatus('已清除所有端口转发规则', 'success');

        // 刷新列表
        await loadRules();
    } catch (error) {
        console.error('清除规则失败:', error);
        updateStatus('清除规则失败: ' + error, 'error');
    }
}

// ==================== HTTP代理功能 ====================

// 初始化HTTP代理TAB
async function initHttpProxy() {
    console.log('初始化HTTP代理功能...');

    // 加载WSL发行版列表到代理TAB
    await loadProxyDistros();

    // 绑定事件
    document.getElementById('proxyDistroSelect').addEventListener('change', onProxyDistroChange);
    document.getElementById('applyProxy').addEventListener('click', applyProxy);
    document.getElementById('removeProxy').addEventListener('click', removeProxy);
    document.getElementById('refreshProxy').addEventListener('click', loadProxyConfig);
    document.getElementById('httpsProxy').addEventListener('focus', onHttpsProxyFocus);
    document.getElementById('shellFile').addEventListener('change', loadProxyConfig);
}

// 加载代理发行版列表
async function loadProxyDistros() {
    try {
        const distros = await invoke('get_wsl_distros');
        const select = document.getElementById('proxyDistroSelect');
        select.innerHTML = '';

        if (!distros || distros.length === 0) {
            select.innerHTML = '<option value="">未找到 WSL 发行版</option>';
            return;
        }

        distros.forEach(distro => {
            const option = document.createElement('option');
            option.value = distro;
            option.textContent = distro;
            select.appendChild(option);
        });

        // 自动选择第一个
        if (distros.length > 0) {
            proxyDistro = distros[0];
            select.value = proxyDistro;
            console.log('代理TAB选中的发行版:', proxyDistro);
            await loadProxyConfig();
        }
    } catch (error) {
        console.error('加载发行版失败:', error);
        updateStatus('加载发行版失败: ' + error, 'error');
    }
}

// 发行版切换
async function onProxyDistroChange(e) {
    proxyDistro = e.target.value;
    console.log('代理TAB切换发行版:', proxyDistro);
    if (proxyDistro) {
        await loadProxyConfig();
    }
}

// 加载当前代理配置
async function loadProxyConfig() {
    if (!proxyDistro) {
        return;
    }

    try {
        const shellFile = document.getElementById('shellFile').value;
        updateStatus('正在读取代理配置...');

        const config = await invoke('get_proxy_config', {
            distro: proxyDistro,
            shellFile: shellFile
        });

        console.log('获取到的代理配置:', config);

        // 显示当前配置
        const httpProxyElement = document.getElementById('currentHttpProxy');
        const httpsProxyElement = document.getElementById('currentHttpsProxy');

        if (config.http_proxy) {
            httpProxyElement.textContent = config.http_proxy;
            httpProxyElement.classList.remove('empty');
        } else {
            httpProxyElement.textContent = '未配置';
            httpProxyElement.classList.add('empty');
        }

        if (config.https_proxy) {
            httpsProxyElement.textContent = config.https_proxy;
            httpsProxyElement.classList.remove('empty');
        } else {
            httpsProxyElement.textContent = '未配置';
            httpsProxyElement.classList.add('empty');
        }

        // 填充表单（如果有配置）
        if (config.http_proxy) {
            document.getElementById('httpProxy').value = config.http_proxy;
        }
        if (config.https_proxy) {
            document.getElementById('httpsProxy').value = config.https_proxy;
        }

        updateStatus('代理配置已加载');
    } catch (error) {
        console.error('读取代理配置失败:', error);
        updateStatus('读取代理配置失败: ' + error, 'error');
    }
}

// HTTPS代理聚焦时，如果为空则复制HTTP代理
function onHttpsProxyFocus() {
    const httpProxy = document.getElementById('httpProxy').value.trim();
    const httpsProxy = document.getElementById('httpsProxy').value.trim();

    if (!httpsProxy && httpProxy) {
        document.getElementById('httpsProxy').value = httpProxy;
    }
}

// 应用代理配置
async function applyProxy() {
    const httpProxy = document.getElementById('httpProxy').value.trim();
    const httpsProxy = document.getElementById('httpsProxy').value.trim();
    const shellFile = document.getElementById('shellFile').value;

    // 验证输入
    if (!httpProxy) {
        updateStatus('请输入HTTP代理地址', 'error');
        return;
    }

    if (!validateProxyUrl(httpProxy)) {
        updateStatus('HTTP代理地址格式无效，应为: http://host:port', 'error');
        return;
    }

    if (httpsProxy && !validateProxyUrl(httpsProxy)) {
        updateStatus('HTTPS代理地址格式无效，应为: http://host:port', 'error');
        return;
    }

    if (!proxyDistro) {
        updateStatus('请先选择WSL发行版', 'error');
        return;
    }

    // 确认对话框
    const message = `将为 ${proxyDistro} 配置以下代理：\n` +
        `HTTP代理: ${httpProxy}\n` +
        `HTTPS代理: ${httpsProxy || httpProxy}\n` +
        `配置文件: ~/${shellFile}\n\n` +
        `是否继续？`;

    if (!confirm(message)) {
        return;
    }

    try {
        updateStatus('正在应用代理配置...');

        await invoke('set_proxy_config', {
            distro: proxyDistro,
            shellFile: shellFile,
            httpProxy: httpProxy,
            httpsProxy: httpsProxy || httpProxy
        });

        updateStatus('代理配置已应用，请重启终端使配置生效', 'success');

        // 保存到localStorage
        localStorage.setItem('lastHttpProxy', httpProxy);
        localStorage.setItem('lastHttpsProxy', httpsProxy || httpProxy);

        // 刷新显示
        await loadProxyConfig();
    } catch (error) {
        console.error('应用代理配置失败:', error);
        updateStatus('应用代理配置失败: ' + error, 'error');
    }
}

// 移除代理配置
async function removeProxy() {
    if (!proxyDistro) {
        updateStatus('请先选择WSL发行版', 'error');
        return;
    }

    const shellFile = document.getElementById('shellFile').value;

    if (!confirm(`确定要移除 ${proxyDistro} 的代理配置吗？\n配置文件: ~/${shellFile}`)) {
        return;
    }

    try {
        updateStatus('正在移除代理配置...');

        await invoke('remove_proxy_config', {
            distro: proxyDistro,
            shellFile: shellFile
        });

        updateStatus('代理配置已移除', 'success');

        // 清空表单
        document.getElementById('httpProxy').value = '';
        document.getElementById('httpsProxy').value = '';

        // 刷新显示
        await loadProxyConfig();
    } catch (error) {
        console.error('移除代理配置失败:', error);
        updateStatus('移除代理配置失败: ' + error, 'error');
    }
}

// 验证代理URL格式
function validateProxyUrl(url) {
    const pattern = /^https?:\/\/[\w\.-]+:\d{1,5}$/;
    return pattern.test(url);
}

// 加载保存的代理设置
function loadSavedProxySettings() {
    const lastHttpProxy = localStorage.getItem('lastHttpProxy');
    const lastHttpsProxy = localStorage.getItem('lastHttpsProxy');

    if (lastHttpProxy) {
        document.getElementById('httpProxy').value = lastHttpProxy;
    }
    if (lastHttpsProxy) {
        document.getElementById('httpsProxy').value = lastHttpsProxy;
    }
}

// ==================== 通用功能 ====================

// 更新状态栏
function updateStatus(message, type = 'info') {
    console.log('状态更新:', message, type);
    const statusText = document.getElementById('statusText');
    statusText.textContent = message;

    // 可以根据类型添加不同颜色
    statusText.style.color = type === 'error' ? 'var(--danger-color)' :
                             type === 'success' ? 'var(--success-color)' :
                             'var(--secondary-color)';
}

// ===== Tab切换功能 =====
let apiConfigInitialized = false;

function setupTabSwitching() {
    const tabButtons = document.querySelectorAll('.tab-btn');

    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabName = btn.getAttribute('data-tab');

            // 切换tab按钮状态
            tabButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // 切换tab内容
            document.querySelectorAll('.tab-content').forEach(content => {
                content.classList.remove('active');
            });

            const targetTab = document.getElementById(`${tabName}-tab`);
            if (targetTab) {
                targetTab.classList.add('active');

                // 如果切换到API配置tab，初始化数据
                if (tabName === 'api-config' && !apiConfigInitialized) {
                    console.log('初始化API配置tab');
                    if (typeof initApiConfigTab === 'function') {
                        initApiConfigTab();
                        apiConfigInitialized = true;
                    }
                }
            }
        });
    });
}

// 在DOM加载完成后设置tab切换
document.addEventListener('DOMContentLoaded', () => {
    setupTabSwitching();
});
