// API配置管理状态
const apiConfigState = {
    profiles: [],
    activeProfileId: null,
    selectedDistro: '',
    editingProfileId: null,
    currentTokenVisible: false
};

// 初始化
function initApiConfigTab() {
    console.log('Initializing API Config tab...');
    loadProfiles();
    setupEventListeners();
}

// 设置事件监听
function setupEventListeners() {
    // 添加配置按钮
    const addBtn = document.getElementById('add-profile-btn');
    if (addBtn) {
        addBtn.removeEventListener('click', showProfileDialog);
        addBtn.addEventListener('click', showProfileDialog);
    }

    // 对话框关闭
    const closeBtn = document.getElementById('modal-close-btn');
    const cancelBtn = document.getElementById('modal-cancel-btn');
    if (closeBtn) closeBtn.addEventListener('click', hideProfileDialog);
    if (cancelBtn) cancelBtn.addEventListener('click', hideProfileDialog);

    // 表单提交
    const form = document.getElementById('profile-form');
    if (form) {
        form.removeEventListener('submit', handleProfileSubmit);
        form.addEventListener('submit', handleProfileSubmit);
    }

    // Token显示切换
    const toggleBtn = document.getElementById('toggle-token-btn');
    if (toggleBtn) {
        toggleBtn.removeEventListener('click', toggleTokenVisibility);
        toggleBtn.addEventListener('click', toggleTokenVisibility);
    }

    // Base URL预设选择
    const presetSelect = document.getElementById('profile-base-url-preset');
    if (presetSelect) {
        presetSelect.removeEventListener('change', handleBaseUrlPreset);
        presetSelect.addEventListener('change', handleBaseUrlPreset);
    }

    // WSL发行版选择
    const distroSelect = document.getElementById('api-distro-select');
    if (distroSelect) {
        distroSelect.removeEventListener('change', handleDistroChange);
        distroSelect.addEventListener('change', handleDistroChange);
    }

    // 刷新WSL发行版
    const refreshBtn = document.getElementById('refresh-api-distro-btn');
    if (refreshBtn) {
        refreshBtn.removeEventListener('click', loadDistroList);
        refreshBtn.addEventListener('click', loadDistroList);
    }

}

function handleDistroChange(e) {
    apiConfigState.selectedDistro = e.target.value;
}

// 加载配置列表
async function loadProfiles() {
    try {
        const config = await invoke('get_api_profiles');
        apiConfigState.profiles = config.profiles || [];
        apiConfigState.activeProfileId = config.active_profile_id;
        apiConfigState.selectedDistro = config.wsl_distro || '';

        renderProfilesList();
        renderCurrentProfile();
        loadDistroList();
    } catch (error) {
        console.error('加载配置失败:', error);
        showStatus('加载配置失败: ' + error, 'error');
    }
}

// 加载WSL发行版列表
async function loadDistroList() {
    try {
        const distros = await invoke('get_wsl_distros');
        const select = document.getElementById('api-distro-select');

        if (select) {
            const currentValue = select.value;
            select.innerHTML = '<option value="">选择WSL发行版...</option>';
            distros.forEach(distro => {
                const option = document.createElement('option');
                option.value = distro;
                option.textContent = distro;
                select.appendChild(option);
            });

            // 自动选择第一个发行版，或者保持当前选择
            if (currentValue && distros.includes(currentValue)) {
                select.value = currentValue;
                apiConfigState.selectedDistro = currentValue;
            } else if (distros.length > 0) {
                select.value = distros[0];
                apiConfigState.selectedDistro = distros[0];
            }
        }
    } catch (error) {
        console.error('加载WSL发行版失败:', error);
    }
}

// 渲染配置列表
function renderProfilesList() {
    const tbody = document.getElementById('profiles-tbody');
    const emptyState = document.getElementById('profiles-empty-state');

    if (!tbody) return;

    if (apiConfigState.profiles.length === 0) {
        tbody.innerHTML = '';
        if (emptyState) emptyState.style.display = 'block';
        return;
    }

    if (emptyState) emptyState.style.display = 'none';

    tbody.innerHTML = apiConfigState.profiles.map(profile => {
        const isActive = profile.id === apiConfigState.activeProfileId;
        const maskedToken = maskToken(profile.auth_token);
        const lastUsed = profile.last_used ? formatTime(profile.last_used) : '从未使用';

        return `
            <tr class="${isActive ? 'active-profile' : ''}" data-profile-id="${profile.id}">
                <td>${escapeHtml(profile.name)}</td>
                <td><code style="font-size: 12px;">${escapeHtml(profile.base_url)}</code></td>
                <td><code class="token-masked">${escapeHtml(maskedToken)}</code></td>
                <td>${lastUsed}</td>
                <td>${isActive ? '<span style="color: var(--success-color);">✓ 已激活</span>' : '未激活'}</td>
                <td class="action-buttons">
                    ${!isActive ? `<button class="btn-action btn-activate" onclick="activateProfile('${profile.id}')">激活</button>` : ''}
                    <button class="btn-action" onclick="editProfile('${profile.id}')">编辑</button>
                    <button class="btn-action btn-delete" onclick="deleteProfile('${profile.id}')">删除</button>
                </td>
            </tr>
        `;
    }).join('');
}

// 渲染当前激活配置
function renderCurrentProfile() {
    const card = document.getElementById('current-profile-card');
    if (!card) return;

    const activeProfile = apiConfigState.profiles.find(p => p.id === apiConfigState.activeProfileId);

    if (!activeProfile) {
        card.innerHTML = `
            <div class="empty-profile-state">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                </svg>
                <p>未激活任何配置</p>
            </div>
        `;
        return;
    }

    apiConfigState.currentTokenVisible = false;

    // 构建 default_model 显示部分（如果有值）
    const defaultModelSection = activeProfile.default_model ? `
        <div class="profile-detail">
            <div class="profile-detail-label">默认模型</div>
            <div class="profile-detail-value"><code>${escapeHtml(activeProfile.default_model)}</code></div>
        </div>
    ` : '';

    card.innerHTML = `
        <h4 style="margin-top: 0; color: var(--success-color);">${escapeHtml(activeProfile.name)}</h4>

        <div class="profile-detail">
            <div class="profile-detail-label">Base URL</div>
            <div class="profile-detail-value">${escapeHtml(activeProfile.base_url)}</div>
        </div>

        <div class="profile-detail">
            <div class="profile-detail-label">Auth Token</div>
            <div class="profile-detail-value">
                <span id="current-token">${maskToken(activeProfile.auth_token)}</span>
                <button class="btn-action" onclick="toggleCurrentToken()" style="margin-left: 10px;">显示</button>
            </div>
        </div>

        ${defaultModelSection}

        <div style="margin-top: 20px; display: flex; gap: 10px;">
            <button class="btn btn-primary" onclick="copyConfig()">复制配置</button>
            <button class="btn btn-secondary" onclick="verifyCurrentConfig()">验证配置</button>
        </div>
    `;
}

// 显示配置对话框
function showProfileDialog(profile = null) {
    const modal = document.getElementById('profile-modal');
    const title = document.getElementById('modal-title');
    const form = document.getElementById('profile-form');

    if (!modal || !form) return;

    if (profile) {
        title.textContent = '编辑配置方案';
        document.getElementById('profile-name').value = profile.name || '';
        document.getElementById('profile-base-url').value = profile.base_url || '';
        document.getElementById('profile-token').value = profile.auth_token || '';
        document.getElementById('profile-default-model').value = profile.default_model || '';

        // 尝试匹配预设值，如果匹配则设置为对应的预设，否则设置为"自定义"
        const presetSelect = document.getElementById('profile-base-url-preset');
        const presetOptions = Array.from(presetSelect.options).map(opt => opt.value);
        if (presetOptions.includes(profile.base_url)) {
            presetSelect.value = profile.base_url;
        } else {
            presetSelect.value = '';
        }

        apiConfigState.editingProfileId = profile.id;
    } else {
        title.textContent = '添加配置方案';
        form.reset();
        document.getElementById('profile-base-url-preset').value = '';
        apiConfigState.editingProfileId = crypto.randomUUID();
    }

    modal.classList.add('show');
}

// 隐藏配置对话框
function hideProfileDialog() {
    const modal = document.getElementById('profile-modal');
    if (modal) {
        modal.classList.remove('show');
    }
    apiConfigState.editingProfileId = null;
}

// 处理表单提交
async function handleProfileSubmit(e) {
    e.preventDefault();

    const name = document.getElementById('profile-name').value.trim();
    const base_url = document.getElementById('profile-base-url').value.trim();
    const auth_token = document.getElementById('profile-token').value.trim();
    const default_model = document.getElementById('profile-default-model').value.trim();

    if (!name || !base_url || !auth_token) {
        showStatus('请填写所有必填字段', 'error');
        return;
    }

    try {
        const profile = {
            id: apiConfigState.editingProfileId || crypto.randomUUID(),
            name,
            base_url,
            auth_token,
            default_model: default_model || null,
            created_at: new Date().toISOString(),
            last_used: null
        };

        const savedId = await invoke('save_api_profile', { profile });
        showStatus('配置已保存', 'success');
        hideProfileDialog();
        await loadProfiles();
    } catch (error) {
        showStatus('保存配置失败: ' + error, 'error');
    }
}

// 激活配置
async function activateProfile(id) {
    if (!apiConfigState.selectedDistro) {
        showStatus('请先选择WSL发行版', 'error');
        return;
    }

    try {
        const message = await invoke('activate_api_profile', {
            id,
            distro: apiConfigState.selectedDistro
        });
        showStatus(message, 'success');
        await loadProfiles();
    } catch (error) {
        showStatus('激活配置失败: ' + error, 'error');
    }
}

// 编辑配置
function editProfile(id) {
    const profile = apiConfigState.profiles.find(p => p.id === id);
    if (profile) {
        showProfileDialog(profile);
    }
}

// 删除配置
async function deleteProfile(id) {
    if (!confirm('确定要删除这个配置吗？')) {
        return;
    }

    try {
        await invoke('delete_api_profile', { id });
        showStatus('配置已删除', 'success');
        await loadProfiles();
    } catch (error) {
        showStatus('删除配置失败: ' + error, 'error');
    }
}

// 验证当前配置
async function verifyCurrentConfig() {
    const activeProfile = apiConfigState.profiles.find(p => p.id === apiConfigState.activeProfileId);
    if (!activeProfile) {
        showStatus('没有激活的配置', 'error');
        return;
    }

    if (!apiConfigState.selectedDistro) {
        showStatus('请先选择WSL发行版', 'error');
        return;
    }

    try {
        const result = await invoke('verify_api_config', {
            distro: apiConfigState.selectedDistro,
            profile: activeProfile
        });

        if (result.is_active) {
            showStatus('✅ 配置已生效', 'success');
        } else {
            const currentUrl = result.current_base_url || '未设置';
            showStatus('❌ 配置未生效，当前值: ' + currentUrl, 'error');
        }
    } catch (error) {
        showStatus('验证配置失败: ' + error, 'error');
    }
}

// 复制配置
function copyConfig() {
    const activeProfile = apiConfigState.profiles.find(p => p.id === apiConfigState.activeProfileId);
    if (!activeProfile) {
        showStatus('没有激活的配置', 'error');
        return;
    }

    let config = `export ANTHROPIC_BASE_URL="${activeProfile.base_url}"\nexport ANTHROPIC_AUTH_TOKEN="${activeProfile.auth_token}"`;

    // 如果有 default_model，添加到配置中
    if (activeProfile.default_model) {
        config += `\nexport ANTHROPIC_MODEL="${activeProfile.default_model}"`;
    }

    navigator.clipboard.writeText(config).then(() => {
        showStatus('配置已复制到剪贴板', 'success');
    }).catch(() => {
        showStatus('复制失败', 'error');
    });
}

// Token显示/隐藏切换
function toggleTokenVisibility() {
    const input = document.getElementById('profile-token');
    if (input) {
        input.type = input.type === 'password' ? 'text' : 'password';
    }
}

function toggleCurrentToken() {
    const activeProfile = apiConfigState.profiles.find(p => p.id === apiConfigState.activeProfileId);
    if (!activeProfile) return;

    const span = document.getElementById('current-token');
    const btn = span?.nextElementSibling;

    if (apiConfigState.currentTokenVisible) {
        span.textContent = maskToken(activeProfile.auth_token);
        if (btn) btn.textContent = '显示';
    } else {
        span.textContent = activeProfile.auth_token;
        if (btn) btn.textContent = '隐藏';
    }
    apiConfigState.currentTokenVisible = !apiConfigState.currentTokenVisible;
}

// Base URL预设选择
function handleBaseUrlPreset(e) {
    const input = document.getElementById('profile-base-url');
    if (e.target.value && input) {
        input.value = e.target.value;
    }
}

// 工具函数
function maskToken(token) {
    if (token.length <= 10) return token;
    return `${token.slice(0, 6)}...${token.slice(-4)}`;
}

function formatTime(isoString) {
    const date = new Date(isoString);
    const now = new Date();
    const diff = now - date;

    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
    return `${Math.floor(diff / 86400000)}天前`;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function showStatus(message, type = 'info') {
    const statusText = document.getElementById('statusText');
    if (statusText) {
        statusText.textContent = message;
        statusText.style.color = type === 'error' ? 'var(--danger-color)' :
                                type === 'success' ? 'var(--success-color)' :
                                'var(--secondary-color)';
    }

    // 3秒后恢复默认状态
    setTimeout(() => {
        if (statusText) {
            statusText.textContent = '就绪';
            statusText.style.color = 'var(--secondary-color)';
        }
    }, 3000);
}

// 全局暴露函数（用于HTML onclick）
window.showProfileDialog = showProfileDialog;
window.activateProfile = activateProfile;
window.editProfile = editProfile;
window.deleteProfile = deleteProfile;
window.verifyCurrentConfig = verifyCurrentConfig;
window.copyConfig = copyConfig;
window.toggleCurrentToken = toggleCurrentToken;

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
    console.log('API Config module loaded');
    // Tab切换时会调用initApiConfigTab
});
