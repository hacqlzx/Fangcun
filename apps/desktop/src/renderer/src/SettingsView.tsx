/** 设置页外壳：左侧分类导航，右侧按分类切换面板；标题与导航固定，只让当前面板滚动。 */

import type { ProductInfo } from '@fangcun/contracts'
import { Panel, Segmented } from '@fangcun/ui'
import { useState } from 'react'
import { AiPanel } from './ai-panel'
import { Icon, type IconName } from './icons'
import { KernelPanel } from './kernel-panel'
import { StartupPanel } from './startup-panel'
import { type Density, densities } from './storage'
import type { ThemePreference } from './theme'

export interface SettingsViewProps {
  readonly preference: ThemePreference
  readonly onPreferenceChange: (value: ThemePreference) => void
  readonly density: Density
  readonly onDensityChange: (value: Density) => void
  readonly product: ProductInfo | null
}

const themes: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]

interface SettingsSection {
  readonly id: string
  readonly label: string
  readonly icon: IconName
  readonly tone: string
}

const sections: readonly SettingsSection[] = [
  { id: 'settings-appearance', label: '外观', icon: 'sun', tone: 'sand' },
  { id: 'settings-startup', label: '启动', icon: 'play', tone: 'blue' },
  { id: 'settings-workbench', label: '工作台', icon: 'desktop', tone: 'blue' },
  { id: 'settings-ai', label: 'AI 服务', icon: 'sparkle', tone: 'sage' },
  { id: 'settings-packages', label: '功能包', icon: 'workflow', tone: 'plum' },
  { id: 'settings-about', label: '关于', icon: 'logo', tone: 'slate' },
]

/** 设置页：左侧分类切换右侧面板；标题与导航固定，只让当前面板滚动。 */
export function SettingsView({
  preference,
  onPreferenceChange,
  density,
  onDensityChange,
  product,
}: SettingsViewProps) {
  const [active, setActive] = useState(sections[0]?.id ?? 'settings-appearance')

  return (
    <div className="settings-page">
      <div className="detail-head settings-head">
        <span className="tool-icon tone-slate">
          <Icon name="settings" />
        </span>
        <div>
          <h1>设置</h1>
        </div>
      </div>

      <div className="settings-layout">
        <nav className="settings-nav" aria-label="设置分类">
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              className="settings-nav-row"
              aria-current={active === section.id ? 'page' : undefined}
              onClick={() => setActive(section.id)}
            >
              <span className={`settings-nav-ico tone-${section.tone}`}>
                <Icon name={section.icon} />
              </span>
              <span className="settings-nav-text">{section.label}</span>
            </button>
          ))}
        </nav>

        <div className="settings-stack">
          <section
            id="settings-appearance"
            className="settings-section"
            hidden={active !== 'settings-appearance'}
          >
            <Panel padded={false} title="外观">
              <div className="settings-row">
                <div>
                  <strong>主题</strong>
                </div>
                <Segmented
                  ariaLabel="主题"
                  options={themes}
                  value={preference}
                  onChange={onPreferenceChange}
                />
              </div>
            </Panel>
          </section>

          <section
            id="settings-startup"
            className="settings-section"
            hidden={active !== 'settings-startup'}
          >
            <StartupPanel />
          </section>

          <section
            id="settings-workbench"
            className="settings-section"
            hidden={active !== 'settings-workbench'}
          >
            <Panel padded={false} title="工作台">
              <div className="settings-row">
                <div>
                  <strong>工具排列</strong>
                  <small>选择工具卡片的大小与间距。</small>
                </div>
                <Segmented
                  ariaLabel="工具排列"
                  options={densities}
                  value={density}
                  onChange={onDensityChange}
                />
              </div>
            </Panel>
          </section>

          <section id="settings-ai" className="settings-section" hidden={active !== 'settings-ai'}>
            <AiPanel />
          </section>

          <section
            id="settings-packages"
            className="settings-section"
            hidden={active !== 'settings-packages'}
          >
            <KernelPanel />
          </section>

          <section
            id="settings-about"
            className="settings-section"
            hidden={active !== 'settings-about'}
          >
            <Panel padded={false} title="关于">
              <div className="settings-row">
                <div>
                  <strong>方寸</strong>
                  {product ? <small>版本 {product.version}</small> : null}
                </div>
              </div>
            </Panel>
          </section>
        </div>
      </div>
    </div>
  )
}
