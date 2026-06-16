/**
 * 开源日报生成器 - 核心引擎
 * 轻量版：仅个人模式、Markdown输出、Git自动采集
 */
import * as fs from 'fs';
import * as path from 'path';
// ════════════════════════════════════════
// 工具函数
// ════════════════════════════════════════
function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function weekRange() {
    const now = new Date();
    const dow = now.getDay();
    const monOff = dow === 0 ? -6 : 1 - dow;
    const mon = new Date(now);
    mon.setDate(now.getDate() + monOff);
    const sun = new Date(mon);
    sun.setDate(mon.getDate() + 6);
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { start: fmt(mon), end: fmt(sun) };
}
function id() {
    return `rpt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
const STATUS_ICON = {
    '已完成': '✅', '进行中': '🔄', '暂停': '⏸', '待开始': '📋',
};
// ════════════════════════════════════════
// Git 数据采集
// ════════════════════════════════════════
function parseGitCommit(msg) {
    const m = msg.match(/^(feat|fix|docs|refactor|test|chore|style|perf|ci)(\((.+)\))?[:\s]/);
    if (m)
        return { type: m[1], scope: m[3] };
    if (/fix|bug/i.test(msg))
        return { type: 'fix' };
    if (/doc|readme/i.test(msg))
        return { type: 'docs' };
    if (/test|测试/i.test(msg))
        return { type: 'test' };
    if (/feat|add|新增|实现/i.test(msg))
        return { type: 'feat' };
    return { type: 'chore' };
}
async function fetchGitData(repoPaths, since) {
    const results = [];
    const { execFileSync } = await import('child_process');
    for (const repo of repoPaths) {
        try {
            let branch = 'unknown';
            try {
                branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repo, encoding: 'utf-8', timeout: 5000 }).trim();
            }
            catch { }
            const output = execFileSync('git', [
                'log', `--since=${since}T00:00:00`,
                '--format=HASH|%H%nAUTHOR|%an%nDATE|%ai%nMSG|%s',
                '--stat',
            ], { cwd: repo, encoding: 'utf-8', timeout: 10000, maxBuffer: 10 * 1024 * 1024 });
            if (!output.trim())
                continue;
            const commits = [];
            let totalIns = 0, totalDel = 0;
            const blocks = output.split(/\n(?=HASH\|)/);
            for (const block of blocks) {
                const h = block.match(/^HASH\|(.+)$/m);
                const a = block.match(/^AUTHOR\|(.+)$/m);
                const d = block.match(/^DATE\|(.+)$/m);
                const m = block.match(/^MSG\|(.+)$/m);
                if (!h)
                    continue;
                const ins = parseInt(block.match(/(\d+) insertion/)?.at(1) || '0');
                const del = parseInt(block.match(/(\d+) deletion/)?.at(1) || '0');
                const { type, scope } = parseGitCommit(m?.[1] || '');
                commits.push({
                    hash: h[1].slice(0, 8), message: m?.[1] || '', author: a?.[1] || '',
                    date: d?.[1] || '', insertions: ins, deletions: del, commitType: type, scope,
                });
                totalIns += ins;
                totalDel += del;
            }
            if (commits.length > 0) {
                results.push({ repoPath: repo, branch, commits, totalInsertions: totalIns, totalDeletions: totalDel });
            }
        }
        catch { }
    }
    return results;
}
function gitToWorkItems(commits) {
    const groups = new Map();
    for (const c of commits) {
        const key = c.scope || '其他';
        if (!groups.has(key))
            groups.set(key, []);
        groups.get(key).push(c);
    }
    return Array.from(groups.entries()).map(([scope, cs]) => ({
        description: cs.length === 1 ? cs[0].message : `${cs[0].message} 等${cs.length}项`,
        project: scope,
        hours: 0,
        status: '已完成',
    }));
}
// ════════════════════════════════════════
// 模板渲染
// ════════════════════════════════════════
function renderItems(items) {
    return items.map((item, i) => {
        const icon = STATUS_ICON[item.status || ''] || '';
        const tags = [item.project ? `#${item.project}` : '', item.hours ? `${item.hours}h` : '', icon, item.priority || ''].filter(Boolean).join(' · ');
        const lines = [`${i + 1}. ${item.description}`];
        if (tags)
            lines.push(`   ${tags}`);
        if (item.notes)
            lines.push(`   > ${item.notes}`);
        return lines.join('\n');
    }).join('\n\n');
}
function renderTrend(trend) {
    if (trend.length === 0)
        return '';
    return '\n\n### 近7日趋势\n' + trend.map(t => `- ${t.date}: ${'▇'.repeat(Math.min(20, Math.round(t.hours || 0)))} ${t.hours.toFixed(1)}h (${t.commits}c)`).join('\n');
}
// ════════════════════════════════════════
// 日报生成
// ════════════════════════════════════════
export async function generateDaily(input) {
    const date = input.date || today();
    let gitStats = [];
    let items = input.workItems || [];
    if (input.autoGenerate && input.gitRepoPaths?.length) {
        gitStats = await fetchGitData(input.gitRepoPaths, date);
        const gitItems = gitStats.flatMap(r => gitToWorkItems(r.commits));
        items = items.length === 0 ? gitItems : [...items, ...gitItems];
    }
    const projDist = new Map();
    let totalHours = 0;
    for (const item of items) {
        const p = item.project || '未分类';
        projDist.set(p, (projDist.get(p) || 0) + 1);
        totalHours += item.hours || 0;
    }
    const totalCommits = gitStats.reduce((s, r) => s + r.commits.length, 0);
    // 渲染
    const lines = [];
    lines.push(`# 工作日报 · ${input.name}`);
    lines.push(`**日期：** ${date}`);
    if (gitStats.length > 0) {
        lines.push(`> 数据来源：${gitStats.length} 仓库 · ${totalCommits} commits · +${gitStats.reduce((s, r) => s + r.totalInsertions, 0)}/-${gitStats.reduce((s, r) => s + r.totalDeletions, 0)} 行`);
    }
    lines.push('');
    if (items.length > 0) {
        lines.push('## 今日工作');
        lines.push('');
        lines.push(renderItems(items));
        lines.push('');
    }
    if (input.summary) {
        lines.push('## 今日总结');
        lines.push(`> ${input.summary}`);
        lines.push('');
    }
    if (input.tomorrowPlan?.length) {
        lines.push('## 明日计划');
        input.tomorrowPlan.forEach((p, i) => lines.push(`${i + 1}. ${p}`));
        lines.push('');
    }
    if (input.issues?.length) {
        lines.push('## 遇到的问题');
        input.issues.forEach((p, i) => lines.push(`${i + 1}. ${p}`));
        lines.push('');
    }
    // 数据统计
    lines.push('## 数据统计');
    lines.push(`- 工作项：${items.length} 项`);
    lines.push(`- 工时：${totalHours.toFixed(1)}h`);
    if (totalCommits > 0)
        lines.push(`- Git提交：${totalCommits} 次`);
    if (projDist.size > 0) {
        lines.push('- 项目：' + Array.from(projDist.entries()).map(([n, c]) => `${n}(${c})`).join('、'));
    }
    const trend = [{ date, hours: totalHours, commits: totalCommits }];
    lines.push(renderTrend(trend));
    // 持久化
    saveRecord({ id: id(), type: 'daily', user: input.name, date, content: lines.join('\n'), itemCount: items.length, totalHours, commitCount: totalCommits, createdAt: new Date().toISOString() });
    return {
        report: lines.join('\n'),
        format: 'markdown',
        meta: { date, itemCount: items.length, totalHours, commitCount: totalCommits, hasAutoGenerated: !!input.autoGenerate },
        stats: {
            totalItems: items.length, totalHours, totalCommits,
            projectDistribution: Array.from(projDist.entries()).map(([name, count]) => ({ name, count })),
        },
    };
}
// ════════════════════════════════════════
// 周报生成
// ════════════════════════════════════════
export async function generateWeekly(input) {
    const range = weekRange();
    const ws = input.weekStart || range.start;
    const we = input.weekEnd || range.end;
    let dailySummary = [];
    let totalItems = 0, totalHours = 0;
    if (input.autoCollect) {
        const records = queryRecords({ userName: input.name, type: 'daily', dateFrom: ws, dateTo: we });
        dailySummary = records.map(r => ({ date: r.date, itemCount: r.itemCount, hours: r.totalHours }));
        totalItems = records.reduce((s, r) => s + r.itemCount, 0);
        totalHours = records.reduce((s, r) => s + r.totalHours, 0);
    }
    if (input.projects) {
        for (const items of Object.values(input.projects)) {
            totalItems += items.length;
            totalHours += items.reduce((s, w) => s + (w.hours || 0), 0);
        }
    }
    const lines = [];
    lines.push(`# 工作周报 · ${input.name}`);
    lines.push(`**日期范围：** ${ws} ~ ${we}`);
    lines.push('');
    if (dailySummary.length > 0) {
        lines.push('## 每日概览');
        for (const d of dailySummary)
            lines.push(`- ${d.date}: ${d.itemCount}项 / ${d.hours.toFixed(1)}h`);
        lines.push('');
    }
    if (input.projects) {
        lines.push('## 本周工作');
        for (const [proj, items] of Object.entries(input.projects)) {
            lines.push(`### ${proj}`);
            lines.push(renderItems(items));
            lines.push('');
        }
    }
    if (input.summary) {
        lines.push('## 总结');
        lines.push(`> ${input.summary}`);
        lines.push('');
    }
    if (input.nextWeekPlan?.length) {
        lines.push('## 下周计划');
        input.nextWeekPlan.forEach((p, i) => lines.push(`${i + 1}. ${p}`));
        lines.push('');
    }
    if (input.risks?.length) {
        lines.push('## 风险');
        input.risks.forEach((p, i) => lines.push(`${i + 1}. ${p}`));
        lines.push('');
    }
    lines.push('## 数据统计');
    lines.push(`- 总工作项：${totalItems}`);
    lines.push(`- 总工时：${totalHours.toFixed(1)}h`);
    saveRecord({ id: id(), type: 'weekly', user: input.name, date: ws, content: lines.join('\n'), itemCount: totalItems, totalHours, commitCount: 0, createdAt: new Date().toISOString() });
    return {
        report: lines.join('\n'),
        meta: { weekStart: ws, weekEnd: we, totalItems, totalHours },
        dailySummary,
    };
}
// ════════════════════════════════════════
// 历史记录（本地JSON文件存储）
// ════════════════════════════════════════
const STORAGE = process.env.OPENCLAW_DATA_DIR || path.join(process.cwd(), '.daily-reports');
function userDir(name) {
    const dir = path.join(STORAGE, name.replace(/[<>:"/\\|?*]/g, '_'));
    if (!fs.existsSync(dir))
        fs.mkdirSync(dir, { recursive: true });
    return dir;
}
function saveRecord(r) {
    fs.writeFileSync(path.join(userDir(r.user), `${r.id}.json`), JSON.stringify(r), 'utf-8');
}
function queryRecords(q) {
    const results = [];
    if (!fs.existsSync(STORAGE))
        return [];
    const dirs = q.userName ? [userDir(q.userName)] : fs.readdirSync(STORAGE).map(d => path.join(STORAGE, d)).filter(p => fs.statSync(p).isDirectory());
    for (const dir of dirs) {
        for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
            try {
                const r = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8'));
                if (q.type && r.type !== q.type)
                    continue;
                if (q.dateFrom && r.date < q.dateFrom)
                    continue;
                if (q.dateTo && r.date > q.dateTo)
                    continue;
                results.push(r);
            }
            catch { }
        }
    }
    results.sort((a, b) => b.date.localeCompare(a.date));
    return results.slice(0, q.limit || 50);
}
export { queryRecords };
//# sourceMappingURL=engine.js.map