let projects = [];
let chart = null;
let currentProjectId = null;

const $ = (id) => document.getElementById(id);

function openModal(id) { $(id).classList.add('active'); }
function closeModal(id) { $(id).classList.remove('active'); }

document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.target.closest('.modal').classList.remove('active');
    });
});

document.querySelectorAll('.modal').forEach(modal => {
    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.remove('active');
    });
});

async function loadProjects() {
    const res = await fetch('/api/projects');
    projects = await res.json();
    renderProjects();
    renderSummary();
    renderChart();
}

function renderSummary() {
    const totalBudget = projects.reduce((s, p) => s + p.budget, 0);
    const totalSpent = projects.reduce((s, p) => s + p.spent, 0);
    const totalRemaining = totalBudget - totalSpent;

    $('summaryCards').innerHTML = `
        <div class="summary-card">
            <div class="label">Всего проектов</div>
            <div class="value">${projects.length}</div>
        </div>
        <div class="summary-card">
            <div class="label">Общий бюджет</div>
            <div class="value">${totalBudget.toLocaleString('ru-RU')} ₽</div>
        </div>
        <div class="summary-card spent">
            <div class="label">Потрачено</div>
            <div class="value">${totalSpent.toLocaleString('ru-RU')} ₽</div>
        </div>
        <div class="summary-card remaining">
            <div class="label">Остаток</div>
            <div class="value">${totalRemaining.toLocaleString('ru-RU')} ₽</div>
        </div>
    `;
}

function renderProjects() {
    const tbody = $('projectsBody');
    tbody.innerHTML = projects.map(p => {
        const remainingClass = p.remaining >= 0 ? 'remaining-positive' : 'remaining-negative';
        return `
            <tr>
                <td>${p.id}</td>
                <td>${escapeHtml(p.name)}</td>
                <td>${p.budget.toLocaleString('ru-RU')} ₽</td>
                <td>${p.spent.toLocaleString('ru-RU')} ₽</td>
                <td class="${remainingClass}">${p.remaining.toLocaleString('ru-RU')} ₽</td>
                <td>
                    <button class="btn btn-primary btn-sm" onclick="openExpenseModal(${p.id})">+ Расход</button>
                    <button class="btn btn-secondary btn-sm" onclick="openExpensesList(${p.id})">Список</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteProject(${p.id})">Удалить</button>
                </td>
            </tr>
        `;
    }).join('');
}

function renderChart() {
    const ctx = $('expensesChart').getContext('2d');
    if (chart) chart.destroy();

    chart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: projects.map(p => p.name),
            datasets: [{
                data: projects.map(p => p.spent),
                backgroundColor: [
                    '#2563eb', '#16a34a', '#f59e0b', '#dc2626',
                    '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'
                ]
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom' }
            }
        }
    });
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// ===== ПРОЕКТЫ =====

$('addProjectBtn').addEventListener('click', () => {
    $('projectModalTitle').textContent = 'Новый проект';
    $('projectForm').reset();
    $('projectForm').dataset.projectId = '';
    openModal('projectModal');
});

$('projectForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('projectForm').dataset.projectId;
    const name = $('projectName').value.trim();
    const budget = parseFloat($('projectBudget').value);

    if (id) {
        await fetch(`/api/projects/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, budget })
        });
    } else {
        await fetch('/api/projects', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, budget })
        });
    }

    closeModal('projectModal');
    loadProjects();
});

async function deleteProject(id) {
    if (!confirm('Удалить проект и все его расходы?')) return;
    await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    loadProjects();
}

// ===== РАСХОДЫ =====

function openExpenseModal(projectId) {
    currentProjectId = projectId;
    const project = projects.find(p => p.id === projectId);
    $('expenseProjectName').textContent = `Проект: ${project.name} (остаток: ${project.remaining.toLocaleString('ru-RU')} ₽)`;
    $('expenseForm').reset();
    $('expenseDate').value = new Date().toISOString().split('T')[0];
    openModal('expenseModal');
}

$('expenseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseFloat($('expenseAmount').value);
    const description = $('expenseDescription').value.trim();
    const date = $('expenseDate').value;

    const res = await fetch(`/api/projects/${currentProjectId}/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, description, date })
    });

    if (!res.ok) {
        const data = await res.json();
        alert(data.error);
        return;
    }

    closeModal('expenseModal');
    loadProjects();
});

async function openExpensesList(projectId) {
    currentProjectId = projectId;
    const project = projects.find(p => p.id === projectId);
    $('expensesListProjectName').textContent = `Проект: ${project.name}`;

    const res = await fetch(`/api/projects/${projectId}/expenses`);
    const expenses = await res.json();

    $('expensesListBody').innerHTML = expenses.length === 0
        ? '<tr><td colspan="4" style="text-align:center;color:var(--text-muted)">Нет расходов</td></tr>'
        : expenses.map(e => `
            <tr>
                <td>${e.date}</td>
                <td>${escapeHtml(e.description || '—')}</td>
                <td>${e.amount.toLocaleString('ru-RU')} ₽</td>
                <td><button class="btn btn-danger btn-sm" onclick="deleteExpense(${e.id})">Удалить</button></td>
            </tr>
        `).join('');

    openModal('expensesListModal');
}

async function deleteExpense(id) {
    if (!confirm('Удалить расход?')) return;
    await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
    openExpensesList(currentProjectId);
    loadProjects();
}

// Инициализация
loadProjects();