export interface Link { provider: string; key: string; model: string }
export interface Result { columns: string[]; rows: unknown[][]; truncated: boolean }
export interface Answer { question: string; status: string; answer: string; sql: string | null; columns: string[]; rows: unknown[][] }
export interface Prompts { write_sql: string; word_answer: string; max_question: number; max_answer: number }
export const PROVIDERS: Record<string, { name: string; keys: string }>;
export class Problem extends Error {}
export function connect(provider: string, key: string): Promise<{ models: string[]; model: string }>;
export function readPlan(text: string): { answerable: boolean; sql?: string } | null;
export function numbers(text: string): string[];
export function grounded(answer: string, question: string, rows: unknown[][]): boolean;
export function plainAnswer(columns: string[], rows: unknown[][]): string;
export function ask(question: string, link: Link, prompts: Prompts, run: (sql: string) => Promise<Result>, tell?: (step: string) => void): Promise<Answer>;
