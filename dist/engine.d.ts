/**
 * 开源日报生成器 - 核心引擎
 * 轻量版：仅个人模式、Markdown输出、Git自动采集
 */
import type { DailyReportInput, DailyReportOutput, WeeklyReportInput, WeeklyReportOutput, ReportRecord, HistoryQuery } from './types.js';
export declare function generateDaily(input: DailyReportInput): Promise<DailyReportOutput>;
export declare function generateWeekly(input: WeeklyReportInput): Promise<WeeklyReportOutput>;
declare function queryRecords(q: HistoryQuery): ReportRecord[];
export { queryRecords };
//# sourceMappingURL=engine.d.ts.map