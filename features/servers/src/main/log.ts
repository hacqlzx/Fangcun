/**
 * 服务器日志读取：每类来源一条固定命令模板，行数只接受固定档位，不拼接任意输入。
 * 优先 systemd journal，缺失时回退到各发行版常见的日志文件路径。
 */

import type { ServersLogLineLimit, ServersLogResult, ServersLogSource } from '@fangcun/contracts'

/** 1000 行日志可能超过 512 KiB，放宽到 1 MiB；仍然是一次性读取的上限。 */
export const LOG_MAX_BYTES = 1024 * 1024
export const LOG_TIMEOUT_MS = 10_000
export const LOG_LINE_LIMITS: readonly ServersLogLineLimit[] = [100, 300, 500, 1000]

/** 固定命令模板：`{lines}` 只会被替换成白名单里的档位数字。 */
const LOG_COMMAND_TEMPLATES: Record<ServersLogSource, string> = {
  system:
    'journalctl -n {lines} --no-pager -o short-iso 2>/dev/null || tail -n {lines} /var/log/syslog 2>/dev/null || tail -n {lines} /var/log/messages 2>/dev/null',
  kernel:
    'journalctl -k -n {lines} --no-pager -o short-iso 2>/dev/null || tail -n {lines} /var/log/kern.log 2>/dev/null',
  auth: 'journalctl -u ssh -u sshd -n {lines} --no-pager -o short-iso 2>/dev/null || tail -n {lines} /var/log/auth.log 2>/dev/null || tail -n {lines} /var/log/secure 2>/dev/null',
}

/** 按来源与行数生成命令；行数来自契约枚举，不会带入用户自由文本。 */
export function logCommand(source: ServersLogSource, lines: ServersLogLineLimit): string {
  return LOG_COMMAND_TEMPLATES[source].replaceAll('{lines}', String(lines))
}

/** 按行拆分远端输出：去掉行尾 `\r` 与空行，超过条数上限只保留末尾。 */
export function parseLogOutput(
  source: ServersLogSource,
  output: string,
  limit: ServersLogLineLimit,
  fetchedAt = Date.now(),
): ServersLogResult {
  const lines = output
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .filter((line) => line.trim() !== '')
  const kept = lines.length > limit ? lines.slice(-limit) : lines
  return { source, lines: kept, truncated: kept.length < lines.length, fetchedAt }
}
