/** AI 检测报告：检查项、额度与结论。 */

import type { AiTestReport } from '@fangcun/contracts'
import { Status } from '@fangcun/ui'
import { Icon } from '../../icons'
import { formatTime, meterTone } from './model'

export function AiTestReportView({ report }: { readonly report: AiTestReport }) {
  return (
    <div className="ai-report">
      <div className="ai-report-head">
        <Status kind={report.ok ? 'good' : 'bad'}>{report.ok ? '检测通过' : '检测失败'}</Status>
        <span className="ai-report-meta">
          {report.saved ? '已保存配置' : '未保存的配置，保存后生效'}
        </span>
      </div>

      <div className="ai-checks">
        {report.checks.map((check) => (
          <div className="ai-check" key={check.id}>
            <Icon
              name={check.ok ? 'check' : 'close'}
              className={check.ok ? 'ai-check-ok' : 'ai-check-bad'}
            />
            <span className="ai-check-label">{check.label}</span>
            <span className="ai-check-detail">{check.detail}</span>
            <span className="ai-check-ms">{check.ms} ms</span>
          </div>
        ))}
      </div>

      {report.usage.length === 0 ? null : (
        <div className="ai-meters">
          {report.usage.map((meter) => (
            <div className="ai-meter" data-tone={meterTone(meter)} key={meter.id}>
              <div className="ai-meter-head">
                <span>{meter.label}</span>
                <strong>
                  {meter.percent === null ? meter.status || '—' : `${meter.percent}%`}
                </strong>
              </div>
              <div className="ai-meter-track">
                <div className="ai-meter-fill" style={{ width: `${meter.percent ?? 0}%` }} />
              </div>
              <small>
                {meter.resetsAt === null
                  ? meter.status === 'rate-limited'
                    ? '已用尽'
                    : '—'
                  : `重置于 ${formatTime(meter.resetsAt)}`}
              </small>
            </div>
          ))}
        </div>
      )}

      <p className="ai-report-message">{report.message}</p>
    </div>
  )
}
