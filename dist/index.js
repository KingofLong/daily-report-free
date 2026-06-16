/**
 * 开源日报生成器 — OpenClaw 插件入口
 * 3个工具：日报生成、周报生成、历史查询
 * 仅个人模式 · Markdown输出 · 支持Git自动采集
 */
import { Type } from "typebox";
import { defineToolPlugin } from "openclaw/plugin-sdk/tool-plugin";
import { generateDaily, generateWeekly, queryRecords } from "./engine.js";
export default defineToolPlugin({
    id: "daily-report-free",
    name: "开源日报生成器",
    description: "轻量级工作日报工具，支持Git提交记录自动采集、Markdown格式输出、历史记录管理。适合个人开发者日常使用。",
    configSchema: Type.Object({
        defaultRepoPaths: Type.Optional(Type.Array(Type.String(), { description: "默认 Git 仓库路径" })),
    }),
    tools: (tool) => [
        // 工具1: 日报
        tool({
            name: "generate_daily_report",
            label: "生成日报",
            description: "生成工作日报。支持三种方式：手动输入工作项、自动从Git仓库采集提交记录、或两者结合。输出为简洁的Markdown格式。",
            parameters: Type.Object({
                name: Type.String({ description: "姓名" }),
                date: Type.Optional(Type.String({ description: "日期 YYYY-MM-DD" })),
                workItems: Type.Optional(Type.Array(Type.Object({
                    description: Type.String({ description: "工作内容" }),
                    project: Type.Optional(Type.String({ description: "项目" })),
                    hours: Type.Optional(Type.Number({ description: "耗时(h)" })),
                    status: Type.Optional(Type.Union([Type.Literal("已完成"), Type.Literal("进行中"), Type.Literal("暂停"), Type.Literal("待开始")])),
                    priority: Type.Optional(Type.Union([Type.Literal("P0"), Type.Literal("P1"), Type.Literal("P2"), Type.Literal("P3")])),
                    notes: Type.Optional(Type.String()),
                }))),
                gitRepoPaths: Type.Optional(Type.Array(Type.String(), { description: "Git仓库路径（自动采集提交记录）" })),
                autoGenerate: Type.Optional(Type.Boolean({ description: "是否自动从Git采集" })),
                summary: Type.Optional(Type.String({ description: "今日总结" })),
                tomorrowPlan: Type.Optional(Type.Array(Type.String(), { description: "明日计划" })),
                issues: Type.Optional(Type.Array(Type.String(), { description: "遇到的问题" })),
            }),
            execute: async (params, config, context) => {
                context.signal?.throwIfAborted();
                return generateDaily({
                    name: params.name,
                    date: params.date,
                    workItems: params.workItems,
                    gitRepoPaths: params.gitRepoPaths || config.defaultRepoPaths,
                    autoGenerate: params.autoGenerate,
                    summary: params.summary,
                    tomorrowPlan: params.tomorrowPlan,
                    issues: params.issues,
                });
            },
        }),
        // 工具2: 周报
        tool({
            name: "generate_weekly_report",
            label: "生成周报",
            description: "生成工作周报。支持从历史日报自动汇总(autoCollect=true)或手动指定项目内容。",
            parameters: Type.Object({
                name: Type.String({ description: "姓名" }),
                weekStart: Type.Optional(Type.String({ description: "周开始 YYYY-MM-DD" })),
                weekEnd: Type.Optional(Type.String({ description: "周结束 YYYY-MM-DD" })),
                autoCollect: Type.Optional(Type.Boolean({ description: "是否从历史日报自动汇总" })),
                projects: Type.Optional(Type.Record(Type.String(), Type.Array(Type.Object({
                    description: Type.String(), category: Type.Optional(Type.String()),
                    hours: Type.Optional(Type.Number()), status: Type.Optional(Type.String()),
                })))),
                summary: Type.Optional(Type.String()),
                nextWeekPlan: Type.Optional(Type.Array(Type.String())),
                risks: Type.Optional(Type.Array(Type.String())),
            }),
            execute: async (params) => {
                return generateWeekly({
                    name: params.name,
                    weekStart: params.weekStart,
                    weekEnd: params.weekEnd,
                    autoCollect: params.autoCollect,
                    projects: params.projects,
                    summary: params.summary,
                    nextWeekPlan: params.nextWeekPlan,
                    risks: params.risks,
                });
            },
        }),
        // 工具3: 历史查询
        tool({
            name: "query_report_history",
            label: "查询历史记录",
            description: "查询日报/周报历史记录。支持按用户名、日期范围、报告类型筛选。",
            parameters: Type.Object({
                userName: Type.Optional(Type.String({ description: "用户名" })),
                type: Type.Optional(Type.Union([Type.Literal("daily"), Type.Literal("weekly")])),
                dateFrom: Type.Optional(Type.String({ description: "开始日期" })),
                dateTo: Type.Optional(Type.String({ description: "结束日期" })),
                limit: Type.Optional(Type.Number({ description: "返回条数" })),
            }),
            execute: async (params) => {
                const records = queryRecords({
                    userName: params.userName,
                    type: params.type,
                    dateFrom: params.dateFrom,
                    dateTo: params.dateTo,
                    limit: params.limit,
                });
                return {
                    total: records.length,
                    records: records.map(r => ({
                        id: r.id, type: r.type, user: r.user, date: r.date,
                        itemCount: r.itemCount, totalHours: r.totalHours, commitCount: r.commitCount,
                    })),
                };
            },
        }),
    ],
});
//# sourceMappingURL=index.js.map