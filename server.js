const express = require('express');
const path = require('path');
const Database = require('better-sqlite3');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new Database(path.join(__dirname, 'database.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        budget REAL NOT NULL CHECK(budget >= 0)
    );

    CREATE TABLE IF NOT EXISTS project_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        amount REAL NOT NULL CHECK(amount >= 0),
        description TEXT,
        date TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )
`);

// ===== ПРОЕКТЫ =====

app.get('/api/projects', (req, res) => {
    const projects = db.prepare(`
        SELECT p.id, p.name, p.budget,
               COALESCE(SUM(e.amount), 0) as spent,
               p.budget - COALESCE(SUM(e.amount), 0) as remaining
        FROM projects p
        LEFT JOIN project_expenses e ON p.id = e.project_id
        GROUP BY p.id
        ORDER BY p.id
    `).all();
    res.json(projects);
});

app.post('/api/projects', (req, res) => {
    const { name, budget } = req.body;
    if (!name || budget === undefined || budget < 0) {
        return res.status(400).json({ error: 'Некорректные данные проекта' });
    }
    const result = db.prepare('INSERT INTO projects (name, budget) VALUES (?, ?)').run(name, budget);
    res.status(201).json({ id: result.lastInsertRowid, name, budget });
});

app.put('/api/projects/:id', (req, res) => {
    const id = parseInt(req.params.id);
    const { name, budget } = req.body;
    if (budget < 0) {
        return res.status(400).json({ error: 'Бюджет не может быть отрицательным' });
    }
    const result = db.prepare('UPDATE projects SET name = ?, budget = ? WHERE id = ?').run(name, budget, id);
    if (result.changes === 0) return res.status(404).json({ error: 'Проект не найден' });
    res.json({ id, name, budget });
});

app.delete('/api/projects/:id', (req, res) => {
    const id = parseInt(req.params.id);
    const result = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    if (result.changes === 0) return res.status(404).json({ error: 'Проект не найден' });
    res.json({ message: 'Проект удалён' });
});

// ===== РАСХОДЫ =====

app.get('/api/projects/:id/expenses', (req, res) => {
    const id = parseInt(req.params.id);
    const expenses = db.prepare(`
        SELECT * FROM project_expenses WHERE project_id = ? ORDER BY date DESC
    `).all(id);
    res.json(expenses);
});

app.post('/api/projects/:id/expenses', (req, res) => {
    const projectId = parseInt(req.params.id);
    const { amount, description, date } = req.body;

    if (!amount || amount <= 0 || !date) {
        return res.status(400).json({ error: 'Некорректные данные расхода' });
    }

    const project = db.prepare('SELECT budget FROM projects WHERE id = ?').get(projectId);
    if (!project) return res.status(404).json({ error: 'Проект не найден' });

    const spent = db.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM project_expenses WHERE project_id = ?').get(projectId).total;
    if (spent + amount > project.budget) {
        return res.status(400).json({ error: `Превышение бюджета. Доступно: ${project.budget - spent}` });
    }

    const result = db.prepare('INSERT INTO project_expenses (project_id, amount, description, date) VALUES (?, ?, ?, ?)').run(projectId, amount, description, date);
    res.status(201).json({ id: result.lastInsertRowid, project_id: projectId, amount, description, date });
});

app.delete('/api/expenses/:id', (req, res) => {
    const id = parseInt(req.params.id);
    const result = db.prepare('DELETE FROM project_expenses WHERE id = ?').run(id);
    if (result.changes === 0) return res.status(404).json({ error: 'Расход не найден' });
    res.json({ message: 'Расход удалён' });
});

// ===== СВОДНЫЙ ОТЧЁТ =====

app.get('/api/report', (req, res) => {
    const projects = db.prepare(`
        SELECT p.name, p.budget,
               COALESCE(SUM(e.amount), 0) as spent,
               p.budget - COALESCE(SUM(e.amount), 0) as remaining,
               COUNT(e.id) as expenses_count
        FROM projects p
        LEFT JOIN project_expenses e ON p.id = e.project_id
        GROUP BY p.id
    `).all();

    const totalBudget = projects.reduce((s, p) => s + p.budget, 0);
    const totalSpent = projects.reduce((s, p) => s + p.spent, 0);

    res.json({
        projects,
        summary: {
            totalBudget,
            totalSpent,
            totalRemaining: totalBudget - totalSpent,
            projectsCount: projects.length
        }
    });
});

app.listen(PORT, () => {
    console.log('Сервер запущен: http://localhost:' + PORT);
});