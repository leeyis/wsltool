// Tauri API - 兼容 Tauri 2.x
const invoke = window.__TAURI_INTERNALS__
    ? window.__TAURI_INTERNALS__.invoke
    : window.__TAURI__.core.invoke;

// 状态
let currentDistro = '';
let currentIp = '';

// 初始化
document.addEventListener('DOMContentLoaded', async () => {
    console.log('应用初始化...');
    console.log('Tauri API 可用:', typeof invoke);

    await checkAdmin();
    await loadDistros();
    await loadRules();

    // 绑定事件
    document.getElementById('refreshDistro').addEventListener('click', loadDistros);
    document.getElementById('distroSelect').addEventListener('change', onDistroChange);
    document.getElementById('addRule').addEventListener('click', addRule);
    document.getElementById('refreshRules').addEventListener('click', loadRules);
    document.getElementById('clearAll').addEventListener('click', clearAllRules);
});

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
