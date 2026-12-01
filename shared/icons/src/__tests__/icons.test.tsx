/** 图标母版回归：覆盖目录完整性、统一 SVG 属性、填充和属性透传。 */

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { iconCategories, iconLabels } from '../catalog'
import { Icon } from '../Icon'
import { iconNames, iconPaths } from '../icon-paths'

describe('共享图标', () => {
  it('覆盖所有工具入口，且名称唯一', () => {
    expect(new Set(iconNames).size).toBe(iconNames.length)
    expect(iconNames).toEqual(
      expect.arrayContaining([
        'server',
        'phone',
        'transfer',
        'disc',
        'note',
        'imagegen',
        'workflow',
        'activity',
        'network',
        'code',
        'book',
        'lock',
      ]),
    )
  })

  it('中文名称与分类完整覆盖图标母版', () => {
    expect(Object.keys(iconLabels).sort()).toEqual([...iconNames].sort())
    const categorized = iconCategories.flatMap((category) => category.names)
    expect([...new Set(categorized)].sort()).toEqual([...iconNames].sort())
  })

  it.each(iconNames)('%s 使用有效静态路径和统一 SVG 规格', (name) => {
    const markup = renderToStaticMarkup(<Icon name={name} />)
    expect(iconPaths[name]).toMatch(/^<(path|rect|circle|g|ellipse)/)
    expect(markup).toContain('viewBox="0 0 24 24"')
    expect(markup).toContain('stroke-width="1.7"')
    expect(markup).toContain('aria-hidden="true"')
    expect(markup).toContain('width="16"')
    expect(markup).toContain(`data-icon="${name}"`)
    expect(markup).not.toMatch(/undefined|NaN|<script/)
  })

  it('保留收藏填充和 SVG 尺寸、颜色、可访问属性', () => {
    const markup = renderToStaticMarkup(
      <Icon
        name="star"
        size={20}
        filled
        className="favorite"
        width={24}
        aria-label="收藏"
        aria-hidden={false}
        role="img"
        style={{ color: '#245742' }}
      />,
    )
    expect(markup).toContain('fill="currentColor"')
    expect(markup).toContain('class="fc-icon favorite"')
    expect(markup).toContain('width="24"')
    expect(markup).toContain('height="20"')
    expect(markup).toContain('aria-hidden="false"')
    expect(markup).toContain('aria-label="收藏"')
    expect(markup).toContain('color:#245742')
  })
})
