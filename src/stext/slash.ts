// 실리태번 확장이 만드는 슬래시 명령 · 매크로를 앱의 STscript 명령 · 매크로로 등록한다
import { COMMANDS, def, isBound, type Val } from '../stscript/run';
import { runQrScript } from '../stscript/host';
import { X } from '../lib/hooks';

type Obj = Record<string, unknown>;
const OWNER = 'st-ext';
export const ARGUMENT_TYPE = { STRING: 'string', NUMBER: 'number', RANGE: 'range', BOOLEAN: 'bool', VARIABLE_NAME: 'varname', CLOSURE: 'closure', SUBCOMMAND: 'subcommand', LIST: 'list', DICTIONARY: 'dictionary' } as const;

/** 닫힌 블록 값은 실리태번처럼 실행할 수 있는 꼴로 넘긴다 (확장이 closure.execute() 를 부를 수 있게) */
const toSt = (v: Val | undefined): unknown => isBound(v) ? { execute: async () => ({ pipe: await runQrScript(v.closure.src ?? '') }), rawText: v.closure.src ?? '' } : v ?? '';
export class SlashCommandArgument { static fromProps(p: Obj) { return { ...p }; } constructor(public description = '', public typeList: unknown = [], public isRequired = false, public acceptsMultiple = false, public defaultValue: unknown = null, public enumList: unknown = []) { } }
export class SlashCommandNamedArgument extends SlashCommandArgument { static fromProps(p: Obj) { return { ...p }; } constructor(public name = '', description = '', typeList: unknown = [], isRequired = false, acceptsMultiple = false, defaultValue: unknown = null, enumList: unknown = []) { super(description, typeList, isRequired, acceptsMultiple, defaultValue, enumList); } }
export class SlashCommandEnumValue { constructor(public value: string, public description: string | null = null, public type = 'enum', public typeIcon = '◊') { } }
export const enumTypes = { enum: 'enum', command: 'command', namedArgument: 'namedArgument', variable: 'variable', qr: 'qr', macro: 'macro', number: 'number', name: 'name' };
export const enumIcons = new Proxy({}, { get: () => '◊' });
export const commonEnumProviders = new Proxy({}, { get: () => () => [] });

export interface StCmd { name: string; callback: (named: Obj, unnamed: unknown) => unknown; aliases?: string[]; helpString?: string; splitUnnamedArgument?: boolean; [k: string]: unknown }
export class SlashCommand {
  name = ''; callback: StCmd['callback'] = () => ''; aliases: string[] = []; helpString = ''; namedArgumentList: Obj[] = []; unnamedArgumentList: Obj[] = []; returns = ''; splitUnnamedArgument = false; [k: string]: unknown;
  static fromProps(p: Partial<StCmd> & Obj) { return Object.assign(new SlashCommand(), p); }
}
const registry = new Map<string, StCmd>();
function addCommandObject(cmd: StCmd) {
  if (!cmd?.name || typeof cmd.callback !== 'function') return;
  const names = [cmd.name, ...(cmd.aliases || [])].map(n => String(n).toLowerCase());
  for (const n of names) registry.set(n, cmd);
  def(names, {
    help: String(cmd.helpString || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300),
    run: async a => {
      const named: Obj = { _scope: null, _abortController: null, _parserFlags: {} };
      for (const [k, v] of Object.entries(a.named)) named[k] = toSt(v);
      const un = toSt(a.unnamed), unnamed = cmd.splitUnnamedArgument && typeof un === 'string' ? un.split(/\s+/).filter(Boolean) : un;
      const r = await cmd.callback(named, unnamed);
      return r == null ? '' : typeof r === 'string' ? r : JSON.stringify(r);
    },
  });
}
export const SlashCommandParser = {
  addCommandObject,
  addCommand: (name: string, callback: StCmd['callback'], aliases: string[] = [], helpString = '') => addCommandObject({ name, callback, aliases, helpString }),
  get commands() { const o: Obj = {}; for (const k of COMMANDS.keys()) o[k] = registry.get(k) || { name: k }; return o; },
};
/** 옛 등록 꼴: registerSlashCommand(name, callback, aliases, help) */
export const registerSlashCommand = (name: string, callback: StCmd['callback'], aliases: string[] = [], helpString = '') => addCommandObject({ name, callback, aliases, helpString });
/** 슬래시 명령 글을 돌린다 (실리태번의 executeSlashCommandsWithOptions 와 같은 꼴의 결과) */
export async function executeSlashCommandsWithOptions(text: string) {
  try { const pipe = await runQrScript(String(text || '')); return { pipe, isError: false, isAborted: false, isBreak: false, interrupt: false, errorMessage: '' }; }
  catch (e) { return { pipe: '', isError: true, isAborted: false, isBreak: false, interrupt: false, errorMessage: (e as Error).message || String(e) }; }
}

// ── 매크로: {{이름}} ──
export function registerMacro(key: string, value: unknown) {
  const k = String(key || '').toLowerCase(); if (!k) return;
  X.macros.set(k, { owner: OWNER, fn: () => { try { const v = typeof value === 'function' ? (value as (n?: string) => unknown)('') : value; return v == null ? '' : String(v); } catch (e) { console.warn('[실리 확장 매크로]', key, e); return ''; } } });
}
export const unregisterMacro = (key: string) => { const k = String(key || '').toLowerCase(); if (X.macros.get(k)?.owner === OWNER) X.macros.delete(k); };
export const MacrosParser = { registerMacro, unregisterMacro, populateEnv() { }, [Symbol.iterator]: function* () { for (const [k] of X.macros) yield { key: k }; } };
/** 새 매크로 체계(macros.register)도 같은 곳으로 */
export const macros = { register: (name: string, d: { handler?: unknown } | unknown) => registerMacro(name, (d as { handler?: unknown })?.handler ?? d), unregister: unregisterMacro, registry: { get: (n: string) => X.macros.get(String(n).toLowerCase()) } };
